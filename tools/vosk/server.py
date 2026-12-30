"""SpellWell Vosk letter recognizer.

Standalone FastAPI/WebSocket sidecar; browser only reaches this through SpellWell's
same-origin `/vosk/asr` proxy. The grammar always contains the 26 letters plus
`[unk]`; the client may add the current target word, grapheme units and visible
options so both single-letter and whole-word speech are recognized.
"""
from __future__ import annotations

import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse

from vosk_service import VoskEngine, VoskSession

ROOT = Path(__file__).resolve().parent
MODEL_DIR = os.getenv(
    "VOSK_MODEL_DIR",
    str(ROOT / "models" / "vosk-model-small-en-us-0.15"),
)
SAMPLE_RATE = 16000
MAX_SESSIONS = int(os.getenv("VOSK_MAX_SESSIONS", "8"))
MAX_SESSION_SECONDS = int(os.getenv("VOSK_MAX_SESSION_SECONDS", "900"))


def create_app(vosk_engine: Any | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if vosk_engine is not None:
            engine = vosk_engine
        else:
            engine = VoskEngine(MODEL_DIR, sample_rate=SAMPLE_RATE)
            await asyncio.to_thread(engine.load)
        app.state.vosk_engine = engine
        app.state.vosk_sessions = set()
        yield

    app = FastAPI(title="SpellWell Vosk Letters", version="0.1.0", lifespan=lifespan)

    @app.get("/")
    async def index() -> dict[str, Any]:
        return {
            "service": "vosk-letters",
            "websocket": "/vosk/asr",
            "health": "/vosk/health",
        }

    @app.get("/vosk/health")
    async def vosk_health() -> JSONResponse:
        current = app.state.vosk_engine
        loaded = bool(getattr(current, "loaded", False))
        payload = {
            "status": "ok" if loaded else "unavailable",
            "service": "vosk-letters",
            "model_loaded": loaded,
            "error": getattr(current, "error", None),
            "sessions": len(app.state.vosk_sessions),
            "max_sessions": MAX_SESSIONS,
        }
        return JSONResponse(payload, status_code=200 if loaded else 503)

    @app.websocket("/vosk/asr")
    async def vosk_asr_endpoint(websocket: WebSocket) -> None:
        await websocket.accept()
        current = app.state.vosk_engine
        if current is None or not getattr(current, "loaded", False):
            await websocket.send_json(
                {"type": "error", "seq": 1, "message": "Vosk model is not loaded"}
            )
            await websocket.close(code=1011)
            return
        if len(app.state.vosk_sessions) >= MAX_SESSIONS:
            await websocket.send_json(
                {"type": "error", "seq": 1, "message": "maximum active sessions reached"}
            )
            await websocket.close(code=1013)
            return

        session_id = uuid.uuid4().hex
        session = VoskSession(
            session_id,
            current,
            sample_rate=SAMPLE_RATE,
            max_session_seconds=MAX_SESSION_SECONDS,
        )
        app.state.vosk_sessions.add(session_id)
        await websocket.send_json(
            {
                "type": "ready",
                "seq": 0,
                "session_id": session_id,
                "sample_rate": SAMPLE_RATE,
                "encoding": "pcm_s16le",
                "channels": 1,
            }
        )
        try:
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                if session.expired:
                    await websocket.send_json(
                        session.event("error", message="session expired")
                    )
                    break
                binary = message.get("bytes")
                text = message.get("text")
                events: list[dict[str, Any]] = []
                if binary is not None:
                    events = await session.feed(binary)
                elif text is not None:
                    try:
                        command = json.loads(text)
                    except json.JSONDecodeError as exc:
                        await websocket.send_json(
                            session.event("error", message=f"invalid JSON: {exc.msg}")
                        )
                        continue
                    if not isinstance(command, dict):
                        await websocket.send_json(
                            session.event("error", message="command must be a JSON object")
                        )
                        continue
                    command_type = command.get("type")
                    if command_type == "start":
                        events = [
                            session.start(
                                command.get("stream_id"),
                                command.get("grammar"),
                            )
                        ]
                    elif command_type == "set_grammar":
                        events = [session.set_grammar(command.get("grammar"))]
                    elif command_type == "stop":
                        events = await session.stop()
                        for event in events:
                            await websocket.send_json(event)
                        break
                    elif command_type == "ping":
                        events = [session.event("pong")]
                    else:
                        events = [
                            session.event(
                                "error",
                                message=f"unknown command: {command_type!r}",
                            )
                        ]
                for event in events:
                    await websocket.send_json(event)
        except WebSocketDisconnect:
            pass
        except Exception as exc:  # noqa: BLE001 - keep protocol error visible
            try:
                await websocket.send_json(
                    session.event("error", message=f"{type(exc).__name__}: {exc}")
                )
            except Exception:  # noqa: BLE001
                pass
        finally:
            app.state.vosk_sessions.discard(session_id)

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("VOSK_HOST", "127.0.0.1"),
        port=int(os.getenv("VOSK_PORT", "8767")),
        log_level="info",
    )
