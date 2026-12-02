import subprocess
from pathlib import Path
from typing import Annotated

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from provider import configuration, identify
from search import RATE, local_rank

app = FastAPI(title="Memória Musical")
MAX_BYTES = 4 * 1024 * 1024
Clue = Annotated[str, Query(max_length=180)]


@app.get("/api/config")
def config():
    return {"external_available": bool(configuration())}


def decode(data):
    try:
        result = subprocess.run(
            ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
             "-protocol_whitelist", "pipe", "-format_whitelist", "wav,mp3,ogg,flac,matroska,webm,mov",
             "-i", "pipe:0", "-map", "0:a:0", "-t", "15", "-ac", "1", "-ar", str(RATE),
             "-f", "s16le", "pipe:1"], input=data, capture_output=True, timeout=8, check=True)
    except FileNotFoundError:
        raise HTTPException(503, "Instale o FFmpeg no servidor.") from None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise HTTPException(422, "Não foi possível ler este áudio.") from None
    if len(result.stdout) < RATE * 2:
        raise HTTPException(422, "Envie pelo menos um segundo de áudio.")
    return result.stdout


@app.post("/api/search")
async def search(request: Request, words: Clue = "", context: Clue = "", external: bool = False):
    audio = bytearray()
    async for chunk in request.stream():
        if len(audio) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "O arquivo deve ter até 4 MB.")
        audio.extend(chunk)
    if not (audio or words.strip() or context.strip()):
        raise HTTPException(422, "Grave um trecho ou escreva uma pista.")
    pcm = await run_in_threadpool(decode, bytes(audio)) if audio else b""
    local = await run_in_threadpool(local_rank, words, context, pcm)
    remote = []
    if external:
        credentials = configuration()
        if not pcm or not credentials:
            raise HTTPException(422, "A consulta externa exige áudio e um provedor configurado.")
        try:
            with httpx.Client(timeout=12) as client:
                remote = await run_in_threadpool(identify, pcm, credentials, client)
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            return {"local": local, "external": [], "warning": "O ACRCloud está indisponível."}
    return {"local": local, "external": remote, "warning": None}


app.mount("/", StaticFiles(directory=Path(__file__).with_name("web"), html=True), name="web")
