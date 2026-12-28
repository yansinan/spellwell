from __future__ import annotations

import asyncio
import json
import re
import time
from pathlib import Path
from typing import Any

ALPHABET = tuple(chr(code) for code in range(ord("a"), ord("z") + 1))
GRAMMAR_LIMIT = 64
GRAMMAR_WORD = re.compile(r"^[a-z][a-z'\-]{0,31}$")


def normalize_grammar(extra: Any = None) -> list[str]:
    """Always constrain decoding to the 26 letters, [unk], and a few valid extra words."""
    words = list(ALPHABET)
    words.append("[unk]")
    seen = set(words)
    if isinstance(extra, list):
        for raw in extra[: GRAMMAR_LIMIT * 2]:
            if not isinstance(raw, str):
                continue
            word = raw.strip().lower()
            if not word or word == "[unk]" or word in seen:
                continue
            if not GRAMMAR_WORD.fullmatch(word):
                continue
            words.append(word)
            seen.add(word)
            if len(words) >= GRAMMAR_LIMIT:
                break
    return words


def clean_vosk_text(raw: Any) -> str:
    """Drop Vosk's unknown marker and collapse whitespace."""
    return " ".join(
        token for token in str(raw or "").split() if token and token != "[unk]"
    )


def _json_text(raw: Any, field: str = "text") -> str:
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return ""
    if not isinstance(data, dict):
        return ""
    return clean_vosk_text(data.get(field, ""))


class VoskEngine:
    """Lazy Vosk model wrapper; importing/loading failures never break FunASR routes."""

    def __init__(self, model_dir: str, sample_rate: int = 16000):
        self.model_dir = str(model_dir or "")
        self.sample_rate = sample_rate
        self.error: str | None = None
        self._model: Any = None

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        if self._model is not None:
            return
        if not self.model_dir or not Path(self.model_dir).is_dir():
            self.error = "Vosk model directory is missing"
            return
        try:
            from vosk import Model, SetLogLevel

            SetLogLevel(-1)
            self._model = Model(self.model_dir)
            self.error = None
        except Exception as exc:  # noqa: BLE001 - report unavailable, keep gateway alive
            self.error = f"{type(exc).__name__}: {exc}"
            self._model = None

    def create_recognizer(self, grammar: Any = None) -> Any:
        if self._model is None:
            raise RuntimeError(self.error or "Vosk model is not loaded")
        from vosk import KaldiRecognizer

        return KaldiRecognizer(
            self._model,
            self.sample_rate,
            json.dumps(normalize_grammar(grammar)),
        )


class VoskSession:
    """One streaming Vosk session; emits partial/final events like a normal ASR stream."""

    def __init__(
        self,
        session_id: str,
        engine: VoskEngine,
        *,
        sample_rate: int = 16000,
        max_session_seconds: int = 900,
    ):
        self.session_id = session_id
        self.engine = engine
        self.sample_rate = sample_rate
        self.max_session_seconds = max_session_seconds
        self.stream_id: str | None = None
        self.recognizer: Any = None
        self.grammar = normalize_grammar()
        self.last_partial = ""
        self.segment_id = 0
        self.seq = 0
        self.started = False
        self.stopped = False
        self.started_at = time.monotonic()

    def event(self, kind: str, **fields: Any) -> dict[str, Any]:
        self.seq += 1
        return {
            "type": kind,
            "seq": self.seq,
            "session_id": self.session_id,
            **fields,
        }

    @property
    def expired(self) -> bool:
        return time.monotonic() - self.started_at >= self.max_session_seconds

    def start(self, stream_id: str | None = None, grammar: Any = None) -> dict[str, Any]:
        if stream_id:
            self.stream_id = stream_id
        self.grammar = normalize_grammar(grammar if grammar is not None else self.grammar)
        self.recognizer = self.engine.create_recognizer(self.grammar)
        self.last_partial = ""
        self.segment_id = 0
        self.started = True
        self.stopped = False
        self.started_at = time.monotonic()
        return self.event("started", stream_id=self.stream_id)

    def set_grammar(self, grammar: Any = None) -> dict[str, Any]:
        self.grammar = normalize_grammar(grammar)
        if self.started and not self.stopped:
            self.recognizer = self.engine.create_recognizer(self.grammar)
            self.last_partial = ""
        return self.event("grammar", stream_id=self.stream_id)

    async def feed(self, pcm: bytes) -> list[dict[str, Any]]:
        if not self.started or self.stopped or self.recognizer is None:
            return [self.event("error", message="session is not started")]
        if len(pcm) % 2:
            pcm = pcm[:-1]
        if not pcm:
            return []
        accepted = await asyncio.to_thread(self.recognizer.AcceptWaveform, pcm)
        if accepted:
            raw = await asyncio.to_thread(self.recognizer.Result)
            text = _json_text(raw)
            self.last_partial = ""
            if not text:
                return []
            self.segment_id += 1
            return [
                self.event(
                    "final",
                    stream_id=self.stream_id,
                    segment_id=self.segment_id,
                    text=text,
                )
            ]
        raw = await asyncio.to_thread(self.recognizer.PartialResult)
        partial = _json_text(raw, "partial")
        if not partial or partial == self.last_partial:
            return []
        self.last_partial = partial
        return [self.event("partial", stream_id=self.stream_id, text=partial)]

    async def stop(self) -> list[dict[str, Any]]:
        events: list[dict[str, Any]] = []
        if self.started and not self.stopped and self.recognizer is not None:
            raw = await asyncio.to_thread(self.recognizer.FinalResult)
            text = _json_text(raw)
            self.last_partial = ""
            if text:
                self.segment_id += 1
                events.append(
                    self.event(
                        "final",
                        stream_id=self.stream_id,
                        segment_id=self.segment_id,
                        text=text,
                    )
                )
        self.stopped = True
        events.append(self.event("stopped", stream_id=self.stream_id))
        return events
