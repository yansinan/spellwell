import json
import unittest

from fastapi.testclient import TestClient

from server import create_app
from vosk_service import clean_vosk_text, normalize_grammar


class FakeRecognizer:
    def __init__(self, grammar):
        self.grammar = grammar
        self.accept_count = 0

    def AcceptWaveform(self, data):
        self.accept_count += 1
        return self.accept_count > 1

    def PartialResult(self):
        return json.dumps({"partial": "p e"})

    def Result(self):
        return json.dumps({"text": "pencil"})

    def FinalResult(self):
        return json.dumps({"text": "pencil"})


class FakeVoskEngine:
    loaded = True
    error = None

    def __init__(self):
        self.grammars = []

    def create_recognizer(self, grammar):
        self.grammars.append(list(grammar))
        return FakeRecognizer(grammar)


class VoskServiceTests(unittest.TestCase):
    def make_app(self, vosk_engine=None):
        return TestClient(create_app(vosk_engine=vosk_engine or FakeVoskEngine()))

    def test_grammar_normalization_and_clean_text(self):
        grammar = normalize_grammar(["pencil", "bad word", "[unk]", "Pencil", "pencil"])
        self.assertEqual(
            grammar,
            [*list("abcdefghijklmnopqrstuvwxyz"), "pencil", "[unk]"],
        )
        self.assertNotIn("bad word", grammar)
        self.assertEqual(grammar.count("pencil"), 1)
        self.assertEqual(clean_vosk_text("[unk] p [unk] e n c i l"), "p e n c i l")

    def test_health_and_streaming_events(self):
        vosk_engine = FakeVoskEngine()
        with self.make_app(vosk_engine) as client:
            response = client.get("/vosk/health")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["status"], "ok")
            self.assertEqual(response.json()["service"], "vosk-letters")

            with client.websocket_connect("/vosk/asr") as websocket:
                ready = websocket.receive_json()
                self.assertEqual(ready["type"], "ready")
                websocket.send_json(
                    {"type": "start", "stream_id": "s1", "grammar": ["pencil"]}
                )
                started = websocket.receive_json()
                self.assertEqual(started["type"], "started")
                self.assertIn("pencil", vosk_engine.grammars[0])
                self.assertEqual(vosk_engine.grammars[0][-1], "[unk]")
                websocket.send_bytes(b"\x00\x00" * 4)
                partial = websocket.receive_json()
                self.assertEqual(partial["type"], "partial")
                self.assertEqual(partial["text"], "p e")
                websocket.send_bytes(b"\x00\x00" * 4)
                final = websocket.receive_json()
                self.assertEqual(final["type"], "final")
                self.assertEqual(final["text"], "pencil")
                websocket.send_json({"type": "stop", "stream_id": "s1"})
                stop_final = websocket.receive_json()
                self.assertEqual(stop_final["type"], "final")
                stopped = websocket.receive_json()
                self.assertEqual(stopped["type"], "stopped")

    def test_unavailable_vosk_reports_health_and_websocket_error(self):
        class MissingEngine:
            loaded = False
            error = "Vosk model directory is missing"

        with self.make_app(MissingEngine()) as client:
            response = client.get("/vosk/health")
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.json()["status"], "unavailable")
            with client.websocket_connect("/vosk/asr") as websocket:
                error = websocket.receive_json()
                self.assertEqual(error["type"], "error")
                self.assertIn("Vosk model", error["message"])


if __name__ == "__main__":
    unittest.main()
