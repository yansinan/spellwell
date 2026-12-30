"""SpellWell Vosk + Moonshine 聚合 sidecar。

浏览器只连接本服务的 `/ensemble/asr`；服务端把同一份 16k PCM16LE 音频同时
转发给 Vosk 与 Moonshine，并把两边的 partial/final 合并回同一条 WebSocket。
前端仍然只接受当前目标位置的字母，所以重复/错误的字母会被忽略，两个引擎的
识别结果可以互补。
"""
from __future__ import annotations

import asyncio
import json
import os
import urllib.request
from http import HTTPStatus

import websockets
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve

PORT = int(os.getenv("ENSEMBLE_PORT", os.getenv("PORT", "8769")))
HOST = os.getenv("ENSEMBLE_HOST", "0.0.0.0")
MAX_SESSIONS = int(os.getenv("ENSEMBLE_MAX_SESSIONS", "4"))

VOSK_ASR_URL = os.getenv("VOSK_ASR_URL", "ws://vosk:8767/vosk/asr")
MOONSHINE_ASR_URL = os.getenv("MOONSHINE_ASR_URL", "ws://moonshine:8768/moonshine/asr")
VOSK_HEALTH_URL = os.getenv("VOSK_HEALTH_URL", "http://vosk:8767/vosk/health")
MOONSHINE_HEALTH_URL = os.getenv(
    "MOONSHINE_HEALTH_URL", "http://moonshine:8768/moonshine/health"
)
BACKENDS = {"vosk": VOSK_ASR_URL, "moonshine": MOONSHINE_ASR_URL}
HEALTH_URLS = {"vosk": VOSK_HEALTH_URL, "moonshine": MOONSHINE_HEALTH_URL}

sessions = 0


def log(*args):
    print("[ensemble]", *args, flush=True)


def _read_health(name, url):
    try:
        with urllib.request.urlopen(url, timeout=1.5) as response:
            data = json.loads(response.read().decode("utf-8"))
        return name, data if isinstance(data, dict) else {"status": "bad-response"}
    except Exception as error:  # noqa: BLE001
        return name, {"status": "error", "message": str(error)}


async def health_payload():
    results = await asyncio.gather(
        *(asyncio.to_thread(_read_health, name, url) for name, url in HEALTH_URLS.items())
    )
    backends = {name: data for name, data in results}
    ok = all(data.get("status") == "ok" for data in backends.values())
    payload = {
        "status": "ok" if ok else "degraded",
        "service": "ensemble-letters",
        "backends": backends,
        "sessions": sessions,
        "max_sessions": MAX_SESSIONS,
    }
    return ok, payload


async def process_request(connection, request):
    path = request.path.split("?", 1)[0]
    if path in ("/ensemble/health", "/health"):
        ok, payload = await health_payload()
        return connection.respond(
            HTTPStatus.OK if ok else HTTPStatus.SERVICE_UNAVAILABLE,
            json.dumps(payload),
        )
    if path not in ("/ensemble/asr", "/"):
        return connection.respond(HTTPStatus.NOT_FOUND, "not found")
    return None


class AggregateSession:
    def __init__(self, ws):
        self.ws = ws
        self.stream_id = ""
        self.upstreams: dict[str, object] = {}
        self.relay_tasks: list[asyncio.Task] = []
        self.started: set[str] = set()
        self.stopped: set[str] = set()
        self.started_sent = False
        self.stopped_sent = False
        self.stop_requested = False
        self.closing = False
        self.send_lock = asyncio.Lock()

    async def send_client(self, payload):
        try:
            async with self.send_lock:
                await self.ws.send(json.dumps(payload))
        except websockets.ConnectionClosed:
            pass
        except Exception as error:  # noqa: BLE001
            log("send client failed", error)

    async def close_backends(self):
        self.closing = True
        tasks, self.relay_tasks = self.relay_tasks, []
        for task in tasks:
            task.cancel()
        connections = list(self.upstreams.values())
        self.upstreams.clear()
        for connection in connections:
            try:
                await connection.close()
            except Exception:  # noqa: BLE001
                pass
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self.closing = False

    async def start_backends(self, stream_id, grammar):
        await self.close_backends()
        self.stream_id = stream_id
        self.started.clear()
        self.stopped.clear()
        self.started_sent = False
        self.stopped_sent = False
        self.stop_requested = False
        self.closing = False
        for name, url in BACKENDS.items():
            try:
                connection = await connect(
                    url,
                    max_size=2**20,
                    open_timeout=5,
                    close_timeout=2,
                )
            except Exception as error:  # noqa: BLE001
                log(name, "connect failed", error)
                await self.send_client(
                    {"type": "error", "message": f"{name} unavailable: {error}"}
                )
                await self.close_backends()
                return False
            self.upstreams[name] = connection
            try:
                await connection.send(
                    json.dumps(
                        {
                            "type": "start",
                            "stream_id": stream_id,
                            "grammar": grammar,
                        }
                    )
                )
            except Exception as error:  # noqa: BLE001
                log(name, "start failed", error)
                await self.send_client({"type": "error", "message": str(error)})
                await self.close_backends()
                return False
            self.relay_tasks.append(
                asyncio.create_task(self.relay(name, connection))
            )
        return True

    async def maybe_send_stopped(self):
        if len(self.stopped) == len(BACKENDS) and not self.stopped_sent:
            self.stopped_sent = True
            await self.send_client(
                {"type": "stopped", "stream_id": self.stream_id}
            )

    async def relay(self, name, connection):
        try:
            async for message in connection:
                if not isinstance(message, str):
                    continue
                try:
                    event = json.loads(message)
                except ValueError:
                    continue
                if not isinstance(event, dict):
                    continue
                event_type = event.get("type")
                if event_type == "started":
                    self.started.add(name)
                    # 任意一个引擎就绪就放行音频：Vosk 先就绪时可立刻拿到开头音频，
                    # Moonshine 的 start 已先发送，后续音频仍按顺序进入它的流。
                    if self.started and not self.started_sent:
                        self.started_sent = True
                        await self.send_client(
                            {
                                "type": "started",
                                "stream_id": self.stream_id,
                                "backends": sorted(self.started),
                            }
                        )
                elif event_type == "partial":
                    text = event.get("text")
                    if isinstance(text, str) and text:
                        await self.send_client(
                            {"type": "partial", "text": text, "source": name}
                        )
                elif event_type == "final":
                    text = event.get("text")
                    if isinstance(text, str) and text:
                        await self.send_client(
                            {
                                "type": "final",
                                "text": text,
                                "final": True,
                                "stream_id": self.stream_id,
                                "source": name,
                            }
                        )
                elif event_type == "stopped":
                    self.stopped.add(name)
                    await self.maybe_send_stopped()
                elif event_type == "error":
                    log(name, "error", event.get("message"))
        except websockets.ConnectionClosed:
            pass
        except asyncio.CancelledError:
            raise
        except Exception as error:  # noqa: BLE001
            log(name, "relay failed", error)
        finally:
            self.upstreams.pop(name, None)
            if self.stop_requested:
                self.stopped.add(name)
                await self.maybe_send_stopped()
            elif not self.closing and not self.upstreams:
                await self.send_client(
                    {
                        "type": "error",
                        "message": (
                            f"{name} stopped during startup"
                            if not self.started_sent
                            else "all ASR backends closed"
                        ),
                    }
                )
                try:
                    await self.ws.close()
                except Exception:  # noqa: BLE001
                    pass

    async def forward_audio(self, message):
        connections = list(self.upstreams.values())
        if not connections:
            return
        results = await asyncio.gather(
            *(connection.send(message) for connection in connections),
            return_exceptions=True,
        )
        for result in results:
            if isinstance(result, Exception):
                log("audio forward failed", result)

    async def request_stop(self):
        self.stop_requested = True
        connections = list(self.upstreams.values())
        if not connections:
            for name in BACKENDS:
                self.stopped.add(name)
            await self.maybe_send_stopped()
            return
        for name, connection in list(self.upstreams.items()):
            try:
                await connection.send(
                    json.dumps({"type": "stop", "stream_id": self.stream_id})
                )
            except Exception:  # noqa: BLE001
                pass
        for name in BACKENDS:
            if name not in self.upstreams:
                self.stopped.add(name)
        await self.maybe_send_stopped()


async def handler(ws):
    global sessions
    if sessions >= MAX_SESSIONS:
        await ws.close(1013, "maximum active sessions reached")
        return
    sessions += 1
    session = AggregateSession(ws)
    try:
        async for message in ws:
            if isinstance(message, str):
                try:
                    command = json.loads(message)
                except ValueError:
                    continue
                if not isinstance(command, dict):
                    continue
                if command.get("type") == "start":
                    grammar = command.get("grammar")
                    if not isinstance(grammar, list):
                        grammar = []
                    await session.start_backends(
                        str(command.get("stream_id") or ""),
                        [item for item in grammar if isinstance(item, str)][:96],
                    )
                elif command.get("type") == "stop":
                    await session.request_stop()
                continue
            await session.forward_audio(message)
    except websockets.ConnectionClosed:
        pass
    finally:
        await session.close_backends()
        sessions -= 1


async def main():
    log("starting ensemble; vosk", VOSK_ASR_URL, "moonshine", MOONSHINE_ASR_URL)
    async with serve(
        handler,
        HOST,
        PORT,
        process_request=process_request,
        max_size=2**20,
    ):
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
