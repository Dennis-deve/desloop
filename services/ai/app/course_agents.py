"""The course-building agents (LangGraph): planner, lesson author, practical designer and reviewer.

planner  : course brief -> parts (weeks) -> lessons, each part ending in a practical in a real tool.
author   : writes one lesson from the integrated prompt (reads, tries, a practical, a quiz, real-life text).
reviewer : plain rules first (schema, tools exist, reading level, safety, a kid-usable practical option),
           then a model critique. Problems go back to the author for up to two repairs.
Everything is a DRAFT. A human reads and approves it before any learner sees it."""
import json
import re
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field, ValidationError

from .designer import DesignerInvalid, DesignerUnavailable, LessonDraft, _extract_json
from .gateway import Gateway
from .integrator import Brief, integrate
from .validate import ASKS_PERSONAL, CONTACT_OUT, HARMFUL, SECRET

MAX_REPAIRS = 2


# ---------- planner ----------
class PlanLesson(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    track: str
    objective: str = Field(min_length=10, max_length=300)
    practical: bool = False
    tools: list[str] = Field(default_factory=list, max_length=4)


class PlanPart(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    goal: str = Field(min_length=5, max_length=300)
    lessons: list[PlanLesson] = Field(min_length=2, max_length=8)


class CoursePlan(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    summary: str = Field(min_length=10, max_length=500)
    parts: list[PlanPart] = Field(min_length=1, max_length=12)


def plan_problems(plan: CoursePlan, allowed: set[str], weeks: int) -> list[str]:
    out: list[str] = []
    if len(plan.parts) != weeks:
        out.append(f"the plan must have exactly {weeks} parts, one per week; it has {len(plan.parts)}")
    seen: set[str] = set()
    for i, part in enumerate(plan.parts, 1):
        if not any(l.practical for l in part.lessons):
            out.append(f"part {i} has no practical lesson")
        for l in part.lessons:
            if l.track not in ("html", "css", "javascript", "python"):
                out.append(f"lesson '{l.title}' has an unknown track '{l.track}'")
            for t in l.tools:
                if t != "inapp" and t not in allowed:
                    out.append(f"lesson '{l.title}' names a tool that is not in the list: {t}")
            if l.practical and not l.tools:
                out.append(f"practical lesson '{l.title}' names no tools")
            if l.title.lower() in seen:
                out.append(f"lesson title repeated: {l.title}")
            seen.add(l.title.lower())
    return out


async def plan_course(gateway: Gateway, brief: Brief, tools: list[dict]) -> tuple[dict, str]:
    allowed = {t["key"] for t in tools}
    prompt = integrate("course_plan", brief, tools)
    error = ""
    for _ in range(3):
        user = prompt.user if not error else f"{prompt.user}\n\nYour last plan was rejected: {error}\nReturn the corrected JSON object only."
        a = await gateway.ask("studio", user, topic="course-plan", system_prompt=prompt.system, max_tokens=3500)
        if a.degraded:
            raise DesignerUnavailable("No AI model is available right now")
        try:
            plan = CoursePlan.model_validate(_extract_json(a.text))
        except (ValueError, ValidationError) as err:
            error = str(err)[:500]
            continue
        problems = plan_problems(plan, allowed, brief.weeks)
        if problems:
            error = "; ".join(problems)[:700]
            continue
        return plan.model_dump(), a.source
    raise DesignerInvalid(error)


# ---------- reviewer rules ----------
def _texts(lesson: dict) -> list[str]:
    out = [lesson["title"], *lesson["realLife"]["whereUsed"], lesson["realLife"]["whatItIs"], lesson["realLife"]["whatItDoes"], lesson["realLife"]["youCouldBuild"]]
    for s in lesson["steps"]:
        for k in ("title", "body", "instructions", "question", "explain", "why", "brief", "deliverable"):
            if isinstance(s.get(k), str):
                out.append(s[k])
        out += [c for c in s.get("choices", []) if isinstance(c, str)]
        for o in s.get("options", []):
            out += o["steps"] + [o["deliverable"]]
    return out


def avg_sentence_words(text: str) -> float:
    sentences = [x for x in re.split(r"[.!?]+\s", text) if x.strip()]
    return sum(len(x.split()) for x in sentences) / max(len(sentences), 1)


def lesson_problems(lesson: dict, brief: Brief, allowed: set[str], kid_ok: set[str]) -> list[str]:
    out: list[str] = []
    steps = lesson["steps"]
    kinds = [s["type"] for s in steps]
    if kinds[-1] != "quiz":
        out.append("the lesson must end with a quiz step")
    if kinds[0] != "read":
        out.append("the lesson must start with a read step")
    if brief.practical and "practical" not in kinds:
        out.append("the plan asks for a practical step and there is none")
    if not brief.practical and "practical" in kinds:
        out.append("this lesson should not have a practical step")
    for s in steps:
        if s["type"] != "practical":
            continue
        tools = [o["tool"] for o in s["options"]]
        bad = [t for t in tools if t != "inapp" and t not in allowed]
        if bad:
            out.append(f"practical uses tools that are not in the list: {', '.join(bad)}")
        if not any(t == "inapp" or t in kid_ok for t in tools):
            out.append("the practical needs one option a 7-year-old can use: 'inapp' or a tool marked ages 7-12")
        for o in s["options"]:
            if o["tool"] == "inapp" and not (o.get("mustContain") and o.get("starter") is not None):
                out.append("the 'inapp' option needs mustContain and a starter")
        if len(set(tools)) != len(tools):
            out.append("the practical lists the same tool twice")
    joined = "\n".join(_texts(lesson))
    if HARMFUL.search(joined) or ASKS_PERSONAL.search(joined) or SECRET.search(joined):
        out.append("the lesson contains something unsafe for children or asks for personal details")
    if CONTACT_OUT.search(joined):
        out.append("the lesson contains an email address, phone number or chat app name; remove it")
    if re.search(r"https?://", joined) and not brief.practical:
        out.append("remove web links; learners are not sent to outside sites except through a practical")
    if brief.band == "7-12":
        reads = [s["body"] for s in steps if s["type"] == "read"]
        if reads and max(avg_sentence_words(b) for b in reads) > 14:
            out.append("sentences are too long for ages 7 to 12; keep them under 12 words")
    qs = [s for s in steps if s["type"] == "quiz"]
    if qs and any(len({c.strip().lower() for c in q["choices"]}) != len(q["choices"]) for q in qs):
        out.append("a quiz has two identical choices")
    return out


CRITIC_PROMPT = (
    "You are a strict reviewer of children's learning content. Read the lesson JSON and the brief. "
    "Reply with ONE JSON object: {\"issues\":[str]} listing only real problems: factual mistakes, steps that cannot be done in the tool named, "
    "a try step whose mustContain cannot be satisfied by following its instructions, a quiz with a wrong or ambiguous answer, content too hard or too easy for the audience, "
    "or anything unsafe. Return {\"issues\":[]} when the lesson is good. Do not comment on style."
)


class LessonState(TypedDict, total=False):
    brief: Brief
    tools: list[dict]
    lesson: dict
    source: str
    issues: list[str]
    attempts: int
    history: list[dict]
    unavailable: bool


def build_lesson_graph(gateway: Gateway):
    async def author(state: LessonState) -> LessonState:
        brief, tools = state["brief"], state["tools"]
        prompt = integrate("lesson", brief, tools)
        user = prompt.user
        if state.get("issues"):
            user += "\n\nYour last answer was rejected for these reasons. Fix them all and return the corrected JSON object only:\n- " + "\n- ".join(state["issues"])
            if state.get("lesson"):
                user += "\n\nYour last answer was:\n" + json.dumps(state["lesson"])[:6000]
        a = await gateway.ask("studio", user, topic=brief.track, system_prompt=prompt.system, max_tokens=4000)
        attempts = state.get("attempts", 0) + 1
        if a.degraded:
            return {"unavailable": True, "attempts": attempts}
        try:
            lesson = LessonDraft.model_validate(_extract_json(a.text)).model_dump()
        except (ValueError, ValidationError) as err:
            return {"issues": [f"not a valid lesson: {str(err)[:400]}"], "attempts": attempts, "source": a.source}
        lesson["track"] = brief.track or lesson["track"]
        return {"lesson": lesson, "source": a.source, "attempts": attempts, "issues": []}

    async def review(state: LessonState) -> LessonState:
        if state.get("unavailable"):
            return {}
        hist = list(state.get("history", []))
        issues = list(state.get("issues", []))
        lesson = state.get("lesson")
        if lesson and not issues:
            allowed = {t["key"] for t in state["tools"]}
            kid_ok = {t["key"] for t in state["tools"] if "7-12" in t.get("bands", [])}
            issues = lesson_problems(lesson, state["brief"], allowed, kid_ok)
            if not issues:  # rules pass: ask a second model-read for deeper problems
                a = await gateway.ask("studio", f"Brief:\n{integrate('lesson', state['brief'], state['tools']).user}\n\nLesson:\n{json.dumps(lesson)[:9000]}", topic="review", system_prompt=CRITIC_PROMPT, max_tokens=700)
                if not a.degraded:
                    try:
                        issues = [str(x)[:300] for x in _extract_json(a.text).get("issues", [])][:6]
                    except (ValueError, AttributeError):
                        issues = []
        hist.append({"attempt": state.get("attempts", 1), "issues": issues})
        return {"issues": issues, "history": hist}

    def route(state: LessonState) -> str:
        if state.get("unavailable") or not state.get("issues") or state.get("attempts", 0) > MAX_REPAIRS:
            return "done"
        return "repair"

    g = StateGraph(LessonState)
    g.add_node("author", author)
    g.add_node("review", review)
    g.add_edge(START, "author")
    g.add_edge("author", "review")
    g.add_conditional_edges("review", route, {"repair": "author", "done": END})
    return g.compile()


async def write_lesson(gateway: Gateway, brief: Brief, tools: list[dict]) -> tuple[dict, str, dict]:
    """Returns (lesson, provider, review report). Raises if no model answered or the lesson is still invalid after repairs."""
    graph = build_lesson_graph(gateway)
    st: Any = await graph.ainvoke({"brief": brief, "tools": tools, "attempts": 0, "issues": [], "history": []})
    if st.get("unavailable"):
        raise DesignerUnavailable("No AI model is available right now")
    if not st.get("lesson") or (st.get("issues") and any(i.startswith("not a valid lesson") for i in st["issues"])):
        raise DesignerInvalid("; ".join(st.get("issues", []))[:600])
    report = {"attempts": st["attempts"], "passed": not st.get("issues"), "openIssues": st.get("issues", []), "history": st.get("history", [])}
    return st["lesson"], st.get("source", ""), report
