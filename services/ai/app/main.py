import hmac
import os
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .agents import MENTOR_PROMPT, build_graph
from .designer import DesignerInvalid, DesignerUnavailable, design_lesson
from .gateway import Gateway
from .providers import OpenAICompatibleProvider
from .safeguard import assess
from . import voice
from .retrieval import KnowledgeBase


def build_gateway() -> Gateway:
    providers = []
    for prefix, name in (("PRIMARY", "primary"), ("SECONDARY", "secondary"), ("LOCAL", "local")):
        base = os.getenv(f"AI_{prefix}_BASE_URL")
        model = os.getenv(f"AI_{prefix}_MODEL")
        if base and model:
            providers.append(OpenAICompatibleProvider(name, base, model, os.getenv(f"AI_{prefix}_API_KEY", "")))
    return Gateway(providers=providers, system_prompt=MENTOR_PROMPT, daily_cap=int(os.getenv("AI_DAILY_CAP", "60")),
                   routing=os.getenv("AI_ROUTING", "strong-first"))


app = FastAPI(title="desloop AI service", version="0.2.0")
gateway = build_gateway()
kb = KnowledgeBase()
graph = build_graph(gateway, kb)


class AskIn(BaseModel):
    student_ref: str = Field(min_length=1, max_length=128, description="Opaque id. Never forwarded to a model.")
    question: str = Field(min_length=1, max_length=2000)
    topic: str | None = Field(default=None, max_length=32)
    agent: Literal["mentor", "coach", "explain", "playground"] = "mentor"
    persona: str | None = Field(default=None, max_length=600, description="Learner-written instructions for the playground helper")
    age_band: Literal["7-12", "13-17", "adult"] | None = None
    concept: str | None = Field(default=None, max_length=300)
    facts: str | None = Field(default=None, max_length=2000, description="Authored lesson facts the explainer must stick to")
    code: str | None = Field(default=None, max_length=6000)
    lesson_title: str | None = Field(default=None, max_length=120)


def _check_key(key: str | None) -> None:
    expected = os.getenv("AI_SERVICE_KEY")
    if not expected:
        return  # open only for local development; docker-compose.prod.yml requires a key
    if not key or not hmac.compare_digest(key, expected):
        raise HTTPException(status_code=401, detail="Invalid service key")


@app.get("/health")
async def health():
    return {"status": "ok", "providers": [p.name for p in gateway.providers], "queued": len(gateway.queue)}


@app.post("/mentor/ask")
async def ask(body: AskIn, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    state = await graph.ainvoke(body.model_dump())
    a = state["answer"]
    return {"text": a.text, "source": a.source, "degraded": a.degraded, "queued": a.queued, "safety": state.get("safety", False), "validated": state.get("blocked_reason") is None, "blocked_reason": state.get("blocked_reason"), "sources": state.get("sources", [])}


class DraftIn(BaseModel):
    track: Literal["html", "css", "javascript", "python"]
    topic: str = Field(min_length=3, max_length=200)
    age_band: Literal["7-12", "13-17", "adult"] | None = None
    outline: str | None = Field(default=None, max_length=2000)


@app.post("/studio/draft")
async def studio_draft(body: DraftIn, x_service_key: str | None = Header(default=None)):
    """Drafts a lesson for human review. Never publishes anything."""
    _check_key(x_service_key)
    try:
        lesson, source = await design_lesson(gateway, body.track, body.topic, body.age_band, body.outline)
    except DesignerUnavailable as err:
        raise HTTPException(status_code=503, detail=str(err))
    except DesignerInvalid as err:
        raise HTTPException(status_code=502, detail=f"The model did not return a valid lesson: {err}")
    return {"lesson": lesson, "source": source}


class AssessIn(BaseModel):
    kind: Literal["distress", "report", "club", "market", "manual"]
    band: Literal["7-12", "13-17", "adult"] | None = None
    text: str = Field(default="", max_length=2000, description="Only for content already visible on the platform. Never a private message.")
    reasons: list[str] = Field(default_factory=list, max_length=20)
    report_count: int = Field(default=0, ge=0, le=1000)
    adult_to_minor: bool = False


@app.post("/safeguard/assess")
async def safeguard_assess(body: AssessIn, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    a = assess(body.kind, body.band, body.text, [r[:200] for r in body.reasons], body.report_count, body.adult_to_minor)
    return {"risk": a.risk, "reasons": a.reasons, "steps": a.steps, "must_escalate": a.must_escalate,
            "notify_parent": a.notify_parent, "advisor": "rules-v1"}


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    language: str | None = Field(default=None, max_length=5)


@app.get("/voice/status")
async def voice_status(x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    return voice.status()


@app.post("/voice/transcribe")
async def voice_transcribe(request: Request, language: str | None = None, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    audio = await request.body()
    try:
        return {"text": await voice.transcribe(audio, request.headers.get("content-type", ""), language)}
    except ValueError:
        raise HTTPException(status_code=400, detail="Send between 1 byte and 2 MB of audio")
    except voice.VoiceUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/voice/speak")
async def voice_speak(body: SpeakIn, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    try:
        audio, ctype = await voice.speak(body.text, body.language)
        return Response(content=audio, media_type=ctype)
    except ValueError:
        raise HTTPException(status_code=400, detail="Nothing to read")
    except voice.VoiceUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e))


class DocIn(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    title: str = Field(max_length=120)
    text: str = Field(max_length=4000)


class SyncIn(BaseModel):
    docs: list[DocIn] = Field(max_length=500)


@app.post("/knowledge/sync")
async def knowledge_sync(body: SyncIn, x_service_key: str | None = Header(default=None)):
    """The API sends the approved lesson text here. It replaces what was there before."""
    _check_key(x_service_key)
    return {"docs": kb.replace([d.model_dump() for d in body.docs])}


@app.get("/knowledge/stats")
async def knowledge_stats(x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    return {"docs": len(kb.docs)}
