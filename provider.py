import base64
import hashlib
import hmac
import io
import os
import re
import time
import wave



def configuration():
    host = os.getenv("ACRCLOUD_HOST", "").strip()
    key = os.getenv("ACRCLOUD_ACCESS_KEY", "")
    secret = os.getenv("ACRCLOUD_ACCESS_SECRET", "")
    if key and secret and re.fullmatch(r"[a-zA-Z0-9.-]+\.acrcloud\.com", host):
        return host, key, secret
    return None


def identify(pcm, config, client):
    host, key, secret = config
    path = "/v1/identify"
    stamp = str(int(time.time()))
    message = "\n".join(["POST", path, key, "audio", "1", stamp]).encode()
    signature = base64.b64encode(hmac.digest(secret.encode(), message, hashlib.sha1)).decode()
    stream = io.BytesIO()
    with wave.open(stream, "wb") as wav:
        wav.setparams((1, 2, 16000, 0, "NONE", ""))
        wav.writeframes(pcm)
    sample = stream.getvalue()
    response = client.post(f"https://{host}{path}",
                           files={"sample": ("sample.wav", sample, "audio/wav")},
                           data={"access_key": key, "data_type": "audio", "sample_bytes": len(sample),
                                 "signature_version": "1", "signature": signature, "timestamp": stamp})
    response.raise_for_status()
    payload = response.json()
    code = payload["status"]["code"]
    if code == 1001:
        return []
    if code != 0:
        raise ValueError("O provedor recusou a consulta.")
    return [{"title": song["title"], "artist": ", ".join(a["name"] for a in song.get("artists", [])),
             "signals": ["Melodia · ACRCloud"]} for song in payload["metadata"].get("humming", [])[:5]]
