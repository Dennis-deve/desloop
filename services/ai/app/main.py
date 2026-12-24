import logging
import json
import re
import hmac
import os
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .agents import MENTOR_PROMPT, build_graph
from .course_agents import plan_course, write_lesson
from .integrator import Brief, integrate
from .assistants import PROMPTS as ASSIST_PROMPTS, parse_ranking
from .designer import DesignerInvalid, DesignerUnavailable, design_lesson
from .gateway import Gateway
from .providers import OpenAICompatibleProvider
from .safeguard import assess
from . import voice
from .retrieval import KnowledgeBase
from .validate import validate as validate_reply


def _providers(prefixes) -> list:
    out = []
    for prefix, name in prefixes:
        base = os.getenv(f"AI_{prefix}_BASE_URL")
        model = os.getenv(f"AI_{prefix}_MODEL")
        if base and model:
            out.append(OpenAICompatibleProvider(name, base, model, os.getenv(f"AI_{prefix}_API_KEY", "")))
    return out


def build_gateway() -> Gateway:
    providers = _providers((("PRIMARY", "primary"), ("SECONDARY", "secondary"), ("LOCAL", "local")))
    return Gateway(providers=providers, system_prompt=MENTOR_PROMPT, daily_cap=int(os.getenv("AI_DAILY_CAP", "60")),
                   routing=os.getenv("AI_ROUTING", "strong-first"))


def build_studio_gateway(learner: Gateway) -> Gateway:
    """The gateway for the course builder. It never sees learner chats, so it may use a different (even training-allowed) free model
    through AI_STUDIO_* and AI_STUDIO2_*. With none set it reuses the learner models. It has its own, much larger daily cap
    because writing a course makes many calls."""
    providers = _providers((("STUDIO", "studio"), ("STUDIO2", "studio2"))) or list(learner.providers)
    return Gateway(providers=providers, system_prompt=MENTOR_PROMPT, daily_cap=int(os.getenv("AI_STUDIO_DAILY_CAP", "2000")), routing="strong-first")


log = logging.getLogger("desloop.ai")
app = FastAPI(title="desloop AI service", version="0.2.0")
gateway = build_gateway()
kb = KnowledgeBase()
studio_gateway = build_studio_gateway(gateway)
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
    return {"status": "ok", "providers": [p.name for p in gateway.providers], "studio_providers": [p.name for p in studio_gateway.providers], "queued": len(gateway.queue)}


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
        lesson, source = await design_lesson(studio_gateway, body.track, body.topic, body.age_band, body.outline)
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


# ---------- course studio: prompt integrator and the course-building agents ----------
class ToolIn(BaseModel):
    key: str
    name: str
    category: str = ""
    summary: str = ""
    bands: list[str] = []
    guide: list[str] = []


class BriefIn(BaseModel):
    course: str = Field(min_length=3, max_length=120)
    goal: str = Field(default="", max_length=600)
    band: Literal["7-12", "13-17", "adult", "all"] = "all"
    level: Literal["beginner", "improver", "builder"] = "beginner"
    weeks: int = Field(default=4, ge=1, le=12)
    track: Literal["html", "css", "javascript", "python"] | None = None
    lesson_title: str | None = Field(default=None, max_length=120)
    objective: str | None = Field(default=None, max_length=300)
    minutes: int | None = Field(default=None, ge=3, le=60)
    practical: bool = False
    prefer_tools: list[str] = []
    earlier: list[str] = []
    extra: str = Field(default="", max_length=2000)
    tools: list[ToolIn] = []

    def brief(self) -> Brief:
        return Brief(course=self.course, goal=self.goal, band=self.band, level=self.level, weeks=self.weeks, track=self.track, lesson_title=self.lesson_title,
                     objective=self.objective, minutes=self.minutes, practical=self.practical, tools=self.prefer_tools, earlier=self.earlier, extra=self.extra)


class PromptIn(BriefIn):
    component: Literal["course_plan", "lesson", "read", "try", "quiz", "practical", "real_life"]


@app.post("/studio/prompt")
async def studio_prompt(body: PromptIn, x_service_key: str | None = Header(default=None)):
    """Shows exactly what a model would be told. Calls no model."""
    _check_key(x_service_key)
    return integrate(body.component, body.brief(), [t.model_dump() for t in body.tools]).as_dict()


@app.post("/studio/plan")
async def studio_plan(body: BriefIn, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    try:
        plan, source = await plan_course(studio_gateway, body.brief(), [t.model_dump() for t in body.tools])
    except DesignerUnavailable as err:
        raise HTTPException(status_code=503, detail=str(err))
    except DesignerInvalid as err:
        raise HTTPException(status_code=502, detail=f"The model did not return a usable plan: {err}")
    except HTTPException:
        raise
    except Exception as err:  # a provider or parsing failure must say what it was, not become a bare 500
        log.exception("course plan failed")
        raise HTTPException(status_code=502, detail=f"The AI call failed ({type(err).__name__}): {str(err)[:200]}")
    return {"plan": plan, "source": source}


@app.post("/studio/lesson")
async def studio_lesson(body: BriefIn, x_service_key: str | None = Header(default=None)):
    """Plan item -> reviewed lesson draft (author, rules, critic, up to two repairs)."""
    _check_key(x_service_key)
    if not body.track or not body.lesson_title:
        raise HTTPException(status_code=422, detail="track and lesson_title are required")
    try:
        lesson, source, report = await write_lesson(studio_gateway, body.brief(), [t.model_dump() for t in body.tools])
    except DesignerUnavailable as err:
        raise HTTPException(status_code=503, detail=str(err))
    except DesignerInvalid as err:
        raise HTTPException(status_code=502, detail=f"The model did not return a valid lesson: {err}")
    return {"lesson": lesson, "source": source, "review": report}


# ---------- practical feedback agent ----------
PRACTICAL_PROMPT = (
    "You are an encouraging reviewer of a learner's first projects. You are shown the project brief, the tool used and what the learner brought back. "
    "In at most {limit} words: say one specific thing they did well, then give ONE small idea to make it better or to try next, and say how that idea is used in real life. "
    "Never rewrite their work, never write code for them, never ask for personal details, and never claim you opened a link (you cannot). {tone}"
)
FB_TONE = {"7-12": "Use very simple words and short sentences, with a warm voice.", "13-17": "Be clear, friendly and a little technical.", "adult": "Be respectful and practical, linked to work and real projects."}


class FeedbackIn(BaseModel):
    student_ref: str = Field(min_length=1, max_length=128)
    age_band: Literal["7-12", "13-17", "adult"] | None = None
    brief: str = Field(min_length=5, max_length=800)
    tool: str = Field(min_length=3, max_length=40)
    deliverable: str = Field(default="", max_length=200)
    title: str = Field(default="", max_length=100)
    code: str | None = Field(default=None, max_length=6000)
    note: str | None = Field(default=None, max_length=2000)
    link_checked: bool = False


@app.post("/practical/feedback")
async def practical_feedback(body: FeedbackIn, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    limit = 70 if body.age_band == "7-12" else 110
    work = body.code or body.note or ("(a link to their project, which was checked and exists)" if body.link_checked else "(a link to their project)")
    q = f"Project brief: {body.brief}\nTool: {body.tool}\nTitle: {body.title}\nThey were asked to bring back: {body.deliverable}\nWhat they brought back:\n{work}"
    system = PRACTICAL_PROMPT.format(limit=limit, tone=FB_TONE.get(body.age_band or "", FB_TONE["13-17"]))
    a = await gateway.ask(body.student_ref, q, topic="practical", system_prompt=system, max_tokens=300, easy=True)
    a, why = validate_reply(a, "mentor", body.age_band)
    return {"text": a.text, "source": a.source, "degraded": a.degraded, "blocked_reason": why}


# ---------- Chief of Staff: a plain-words brief for the founder from dashboard numbers ----------
BRIEF_PROMPT = (
    "You are the chief of staff for the founder of desloop Academy, a tech school for children and adults in Africa. "
    "You are given the platform's numbers as JSON (counts only, no personal data). Write a short brief in plain words with exactly these three headings: "
    "'What the numbers say', 'Needs your attention', 'Three things to do this week'. "
    "Rules: use ONLY numbers that appear in the JSON; never invent a figure, cause or trend; if a number is zero or missing say what that may mean without guessing; "
    "open safeguarding cases always come first under 'Needs your attention'; keep it under 220 words; be direct and kind, no hype."
)
NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _flat_numbers(x) -> set[str]:
    out: set[str] = set()
    if isinstance(x, dict):
        for v in x.values():
            out |= _flat_numbers(v)
    elif isinstance(x, list):
        for v in x:
            out |= _flat_numbers(v)
    elif isinstance(x, (int, float)) and not isinstance(x, bool):
        out |= {str(int(x)) if float(x).is_integer() else str(x)}
    return out


def ungrounded_numbers(text: str, metrics: dict) -> list[str]:
    """Numbers in the brief that are not in the data (1 to 3 are allowed: 'three things', 'week 1')."""
    known = _flat_numbers(metrics)
    bad = []
    for n in NUM.findall(text):
        n = n.replace(",", "")
        if n in known or n in {"1", "2", "3", "7", "30"}:
            continue
        bad.append(n)
    return sorted(set(bad))


class BriefMetrics(BaseModel):
    metrics: dict


@app.post("/studio/brief")
async def studio_brief(body: BriefMetrics, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    a = await studio_gateway.ask("studio", json.dumps(body.metrics)[:6000], topic="brief", system_prompt=BRIEF_PROMPT, max_tokens=600)
    if a.degraded:
        raise HTTPException(status_code=503, detail="No AI model is available right now")
    bad = ungrounded_numbers(a.text, body.metrics)
    return {"text": a.text, "source": a.source, "warnings": [f"The brief mentions {', '.join(bad)}, which is not in the data. Check before relying on it."] if bad else []}


# ---------- Staff assistants: suggestions only, a person always decides ----------
class AssistBody(BaseModel):
    material: str = Field(min_length=1, max_length=6000)
    count: int = Field(default=0, ge=0, le=100)  # talent: number of candidates listed


@app.post("/assist/{kind}")
async def assist(kind: str, body: AssistBody, x_service_key: str | None = Header(default=None)):
    _check_key(x_service_key)
    prompt = ASSIST_PROMPTS.get(kind)
    if not prompt:
        raise HTTPException(status_code=404, detail="Unknown assistant")
    a = await studio_gateway.ask("studio", body.material, topic=f"assist-{kind}", system_prompt=prompt, max_tokens=900)
    if a.degraded:
        raise HTTPException(status_code=503, detail="No AI model is available right now")
    if kind == "talent":
        return {"ranking": parse_ranking(a.text, body.count), "source": a.source}
    return {"text": a.text, "source": a.source}
