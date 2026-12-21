"""Voice: speech to text (Whisper) and text to speech (Coqui), both through separate servers you run.

Nothing here keeps audio. Transcripts have contact details removed before they go anywhere.
Both are off until their address is set, and say so plainly instead of failing silently.
"""
import os

import httpx

from .gateway import scrub

MAX_AUDIO_BYTES = 2_000_000
MAX_TTS_CHARS = 600
LANGS = {"en", "fr", "tw", "ee", "ha", "yo", "sw"}


class VoiceUnavailable(Exception):
    pass


def status() -> dict:
    return {"transcribe": bool(os.getenv("WHISPER_URL")), "speak": bool(os.getenv("COQUI_URL"))}


async def transcribe(audio: bytes, content_type: str, language: str | None, client: httpx.AsyncClient | None = None) -> str:
    base = os.getenv("WHISPER_URL")
    if not base:
        raise VoiceUnavailable("Speech to text is not switched on")
    if not audio or len(audio) > MAX_AUDIO_BYTES:
        raise ValueError("audio size")
    data = {"model": os.getenv("WHISPER_MODEL", "Systran/faster-whisper-small"), "response_format": "json"}
    if language in LANGS:
        data["language"] = language
    own = client is None
    client = client or httpx.AsyncClient(timeout=30)
    try:
        r = await client.post(
            base.rstrip("/") + "/v1/audio/transcriptions",
            headers={"authorization": f"Bearer {os.getenv('WHISPER_KEY')}"} if os.getenv("WHISPER_KEY") else {},
            files={"file": ("speech.webm", audio, content_type or "audio/webm")},
            data=data,
        )
        r.raise_for_status()
        return scrub((r.json().get("text") or "").strip())[:2000]
    except httpx.HTTPError as e:
        raise VoiceUnavailable("The speech service did not answer") from e
    finally:
        if own:
            await client.aclose()


async def speak(text: str, language: str | None, client: httpx.AsyncClient | None = None) -> tuple[bytes, str]:
    base = os.getenv("COQUI_URL")
    if not base:
        raise VoiceUnavailable("Reading aloud is not switched on")
    text = text.strip()[:MAX_TTS_CHARS]
    if not text:
        raise ValueError("text")
    params = {"text": text}
    if language in LANGS and os.getenv("COQUI_LANG_PARAM", "1") == "1":
        params["language_id"] = language
    if os.getenv("COQUI_SPEAKER"):
        params["speaker_id"] = os.environ["COQUI_SPEAKER"]
    own = client is None
    client = client or httpx.AsyncClient(timeout=30)
    try:
        r = await client.get(base.rstrip("/") + "/api/tts", params=params)
        r.raise_for_status()
        return r.content, r.headers.get("content-type", "audio/wav")
    except httpx.HTTPError as e:
        raise VoiceUnavailable("The voice service did not answer") from e
    finally:
        if own:
            await client.aclose()
