"""SpellWell Moonshine 字母口述实验 sidecar。

Moonshine Transcriber + AlphanumericMatcher；内部 WebSocket 协议兼容现有
Vosk adapter（start/started、二进制 PCM16LE、final、stop/stopped）。
每条已完成文本行可拆出多个连续字母；spelling-CNN 默认关闭（可环境变量开启）。
只给本项目使用，默认只监听回环/Compose 网络。
"""
from __future__ import annotations

import array
import asyncio
import json
import os
import re
import sys
from http import HTTPStatus
from pathlib import Path

import websockets
from websockets.asyncio.server import serve

from moonshine_voice import ModelArch, Transcriber, string_to_model_arch
from moonshine_voice.alphanumeric_listener import AlphanumericMatcher
from moonshine_voice.transcriber import (
    LineCompleted,
    LineTextChanged,
    MOONSHINE_FLAG_SPELLING_MODE,
)

PORT = int(os.getenv("MOONSHINE_PORT", os.getenv("PORT", "8768")))
HOST = os.getenv("MOONSHINE_HOST", "0.0.0.0")
SAMPLE_RATE = 16000
MAX_SESSIONS = int(os.getenv("MOONSHINE_MAX_SESSIONS", "4"))
MODEL_DIR = Path(os.getenv("MOONSHINE_MODEL_DIR", "/app/models/tiny-streaming-en"))
SPELLING_MODEL = Path(
    os.getenv("MOONSHINE_SPELLING_MODEL", str(MODEL_DIR / "spelling_cnn.ort"))
)
MODEL_ARCH = string_to_model_arch(os.getenv("MOONSHINE_MODEL_ARCH", "tiny-streaming"))
SPELLING_MODE = os.getenv("MOONSHINE_SPELLING_MODE", "0") == "1"
LINE_COMPLETED_ONLY = os.getenv("MOONSHINE_LINE_COMPLETED_ONLY", "0") == "1"
TRANSCRIPTION_INTERVAL = float(os.getenv("MOONSHINE_TRANSCRIPTION_INTERVAL", "0.2"))
VAD_THRESHOLD = float(os.getenv("MOONSHINE_VAD_THRESHOLD", "0.45"))
VAD_WINDOW_DURATION = float(os.getenv("MOONSHINE_VAD_WINDOW_DURATION", "0.3"))
VAD_LOOK_BEHIND_SAMPLES = int(os.getenv("MOONSHINE_VAD_LOOK_BEHIND_SAMPLES", "12288"))
TRANSCRIBER_OPTIONS = {
    "transcription_interval": str(TRANSCRIPTION_INTERVAL),
    "vad_threshold": str(VAD_THRESHOLD),
    "vad_window_duration": str(VAD_WINDOW_DURATION),
    "vad_look_behind_sample_count": str(VAD_LOOK_BEHIND_SAMPLES),
    "return_audio_data": "false",
    "decode_incomplete_lines": "true",
    "use_speculative_decoding": "true",
}

sessions = 0
transcriber: Transcriber | None = None


def log(*args):
    print("[moonshine]", *args, flush=True)


async def health_response(connection):
    return connection.respond(
        HTTPStatus.OK,
        json.dumps(
            {
                "status": "ok" if transcriber is not None else "unavailable",
                "service": "moonshine-letters",
                "model_loaded": transcriber is not None,
                "model_arch": MODEL_ARCH.name.lower(),
                "sessions": sessions,
                "max_sessions": MAX_SESSIONS,
            }
        ),
    )


async def process_request(connection, request):
    path = request.path.split("?", 1)[0]
    if path in ("/moonshine/health", "/health"):
        return await health_response(connection)
    if path not in ("/moonshine/asr", "/"):
        return connection.respond(HTTPStatus.NOT_FOUND, "not found")
    return None


def decode_pcm16le(data: bytes) -> list[float]:
    if len(data) % 2:
        data = data[:-1]
    pcm = array.array("h")
    pcm.frombytes(data)
    if sys.byteorder != "little":
        pcm.byteswap()
    return [value / 32768.0 for value in pcm]


class LetterLineListener:
    """把 Moonshine 的文本行增量解析成字母序列。

    默认消费 LineTextChanged + LineCompleted：Moonshine 的中间文本行会不断
    增长/回改，这里按 longest-common-prefix 只发送新增后缀，让前端在字母说完
    后尽快显示；错误/回改字母由前端“只接受目标当前位置”过滤。
    MOONSHINE_LINE_COMPLETED_ONLY=1 可退回只等整行完成。

    默认不使用 spelling-CNN（它会将连续字母行截断成单个字母）；
    先用 AlphanumericMatcher.classify_sequence 处理 "A b c"、字母名、NATO 词，
    再兜底处理 "Abcde" 这类连续字母串。
    """

    def __init__(self, matcher, on_letters):
        self.matcher = matcher
        self.on_letters = on_letters
        self._previous = {}

    def __call__(self, event):
        accepted = (LineCompleted,) if LINE_COMPLETED_ONLY else (LineTextChanged, LineCompleted)
        if not isinstance(event, accepted):
            return
        line = event.line
        line_id = getattr(line, "line_id", None)
        text = getattr(line, "text", "") or ""
        chars = []
        for match in self.matcher.classify_sequence(text):
            if match.type.name == "CHARACTER" and match.character:
                chars.append(match.character.lower())
        cleaned = re.sub(r"[^A-Za-z]", "", text)
        if not chars and 1 <= len(cleaned) <= 32:
            chars = [ch.lower() for ch in cleaned]
        previous = self._previous.get(line_id, [])
        if line_id is not None:
            if chars == previous:
                return
            self._previous[line_id] = chars
        common = 0
        while common < len(previous) and common < len(chars) and previous[common] == chars[common]:
            common += 1
        new_chars = chars[common:]
        if new_chars:
            self.on_letters(new_chars)


async def handler(ws):
    global sessions
    if sessions >= MAX_SESSIONS:
        await ws.close(1013, "maximum active sessions reached")
        return
    sessions += 1
    stream = None
    stream_id = ""
    pending: list[str] = []
    matcher = AlphanumericMatcher(accept_digits=False, accept_specials=False)

    def on_letters(chars):
        # 回调在 transcribe 中同步触发；收集后由 WebSocket 协程发送。
        pending.extend(chars)

    listener = LetterLineListener(matcher, on_letters)

    def ensure_stream():
        nonlocal stream
        if stream is None:
            stream = transcriber.create_stream(
                update_interval=TRANSCRIPTION_INTERVAL,
                transcribe_flags=MOONSHINE_FLAG_SPELLING_MODE if SPELLING_MODE else 0,
            )
            stream.add_listener(listener)
            stream.start()
        return stream

    async def flush_pending():
        if not pending:
            return
        items, pending[:] = list(pending), []
        for item in items:
            if item == "__stop__":
                continue
            payload = {
                "type": "final",
                "stream_id": stream_id,
                "text": item,
                "final": True,
            }
            await ws.send(json.dumps(payload))
            await ws.send(json.dumps({"type": "letter", "letter": item}))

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
                    if stream is not None:
                        try:
                            stream.stop()
                        finally:
                            stream.close()
                    stream_id = str(command.get("stream_id") or "")
                    pending.clear()
                    stream = None
                    ensure_stream()
                    await ws.send(json.dumps({"type": "started", "stream_id": stream_id}))
                elif command.get("type") == "stop":
                    if stream is not None:
                        try:
                            stream.stop()
                        finally:
                            stream.close()
                        stream = None
                    await flush_pending()
                    await ws.send(json.dumps({"type": "stopped", "stream_id": stream_id}))
                    await ws.close()
                    break
                # set_grammar / ping 等控制消息忽略；Moonshine 用拼写模式的后处理。
                continue

            active = ensure_stream()
            try:
                samples = decode_pcm16le(bytes(message))
                if samples:
                    active.add_audio(samples, SAMPLE_RATE)
                await flush_pending()
            except Exception as error:  # noqa: BLE001 - 让前端看到识别错误
                log("decode failed", error)
                await ws.send(json.dumps({"type": "error", "message": str(error)}))
    except websockets.ConnectionClosed:
        pass
    finally:
        if stream is not None:
            try:
                stream.stop()
            except Exception:  # noqa: BLE001
                pass
            try:
                stream.close()
            except Exception:  # noqa: BLE001
                pass
        sessions -= 1


async def main():
    global transcriber
    log("loading", MODEL_ARCH.name, MODEL_DIR, "spelling", SPELLING_MODEL)
    spelling = str(SPELLING_MODEL) if SPELLING_MODEL.exists() else None
    transcriber = Transcriber(
        str(MODEL_DIR),
        MODEL_ARCH,
        spelling_model_path=spelling,
        options=TRANSCRIBER_OPTIONS,
    )
    log("loaded; listening", f"{HOST}:{PORT}")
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
