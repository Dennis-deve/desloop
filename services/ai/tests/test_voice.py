import httpx
import pytest

from app import voice


def mock(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_off_until_configured(monkeypatch):
    monkeypatch.delenv("WHISPER_URL", raising=False)
    monkeypatch.delenv("COQUI_URL", raising=False)
    assert voice.status() == {"transcribe": False, "speak": False}
    with pytest.raises(voice.VoiceUnavailable):
        await voice.transcribe(b"x", "audio/webm", "en")
    with pytest.raises(voice.VoiceUnavailable):
        await voice.speak("hello", "en")


async def test_transcript_has_contact_details_removed(monkeypatch):
    monkeypatch.setenv("WHISPER_URL", "http://whisper.test")
    seen = {}

    def handler(req: httpx.Request):
        seen["url"] = str(req.url)
        seen["body"] = req.content
        return httpx.Response(200, json={"text": "call me on 0201234567 or mail ama@example.com"})

    text = await voice.transcribe(b"RIFFdata", "audio/webm", "fr", client=mock(handler))
    assert "0201234567" not in text and "ama@example.com" not in text
    assert seen["url"].endswith("/v1/audio/transcriptions") and b'name="language"' in seen["body"]


async def test_audio_limits_and_provider_errors(monkeypatch):
    monkeypatch.setenv("WHISPER_URL", "http://whisper.test")
    with pytest.raises(ValueError):
        await voice.transcribe(b"", "audio/webm", None)
    with pytest.raises(ValueError):
        await voice.transcribe(b"x" * (voice.MAX_AUDIO_BYTES + 1), "audio/webm", None)
    with pytest.raises(voice.VoiceUnavailable):
        await voice.transcribe(b"x", "audio/webm", None, client=mock(lambda r: httpx.Response(500)))


async def test_speak_returns_audio_and_trims_long_text(monkeypatch):
    monkeypatch.setenv("COQUI_URL", "http://coqui.test")
    seen = {}

    def handler(req: httpx.Request):
        seen["q"] = dict(req.url.params)
        return httpx.Response(200, content=b"WAVDATA", headers={"content-type": "audio/wav"})

    audio, ctype = await voice.speak("hello " * 400, "tw", client=mock(handler))
    assert audio == b"WAVDATA" and ctype == "audio/wav"
    assert len(seen["q"]["text"]) <= voice.MAX_TTS_CHARS and seen["q"]["language_id"] == "tw"


def test_http_endpoints_report_off(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app

    monkeypatch.delenv("WHISPER_URL", raising=False)
    monkeypatch.delenv("COQUI_URL", raising=False)
    monkeypatch.delenv("AI_SERVICE_KEY", raising=False)
    c = TestClient(app)
    assert c.post("/voice/transcribe", content=b"abc", headers={"content-type": "audio/webm"}).status_code == 503
    assert c.post("/voice/speak", json={"text": "hi"}).status_code == 503
    assert c.get("/voice/status").json() == {"transcribe": False, "speak": False}
