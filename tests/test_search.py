import io
import os
import unittest
import wave
from unittest.mock import patch

import httpx
import numpy as np
from fastapi.testclient import TestClient

from app import app
from provider import identify
from search import CATALOG, RATE

client = TestClient(app)


def sample(notes):
    t = np.arange(int(RATE * 0.26)) / RATE
    frames = [np.sin(2 * np.pi * 440 * 2 ** ((note - 69) / 12) * t) for note in notes]
    signal = np.concatenate(frames) if frames else np.zeros(RATE * 2)
    data = io.BytesIO()
    with wave.open(data, "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", ""))
        wav.writeframes((signal * 14000).astype("<i2").tobytes())
    return data.getvalue()


class SearchTests(unittest.TestCase):
    def test_transposed_audio(self):
        for song in CATALOG:
            with self.subTest(song=song["title"]):
                audio = sample([n + 3 for n in song["notes"]])
                response = client.post("/api/search", content=audio)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["local"][0]["title"], song["title"])

    def test_text_and_context(self):
        result = client.post("/api/search", params={"words":"frere jaques", "context":"sinos"}).json()
        self.assertEqual(result["local"][0]["signals"], ["Palavras", "Contexto"])

    def test_silence_and_unknown_text(self):
        response = client.post("/api/search?words=qzxwqzxw", content=sample([]))
        self.assertEqual(response.json()["local"], [])

    def test_invalid_inputs(self):
        self.assertEqual(client.post("/api/search").status_code, 422)
        self.assertEqual(client.post("/api/search", content=b"invalid").status_code, 422)
        self.assertEqual(client.post("/api/search", content=b"x" * 4194305).status_code, 413)

    def test_external_requires_opt_in(self):
        with patch("app.identify") as provider:
            client.post("/api/search", content=sample([]))
            provider.assert_not_called()

    def test_external_requires_config(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertFalse(client.get("/api/config").json()["external_available"])
            self.assertEqual(client.post("/api/search?external=true", content=sample([])).status_code, 422)

    def test_provider_contract(self):
        def respond(request):
            self.assertIn(b"sample.wav", request.content)
            self.assertIn(b"signature", request.content)
            return httpx.Response(200, json={"status":{"code":0}, "metadata":{"humming":[
                {"title":"Teste", "artists":[{"name":"Artista"}]}]}})
        with httpx.Client(transport=httpx.MockTransport(respond)) as adapter:
            result = identify(bytes(40000), ("test.acrcloud.com","key","secret"), adapter)
        self.assertEqual(result[0]["title"], "Teste")


if __name__ == "__main__":
    unittest.main()
