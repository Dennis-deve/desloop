"""Lesson Designer: drafts a lesson as JSON. A human always reviews it before any child sees it."""
import json
import re
from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field, ValidationError, model_validator

from .gateway import Gateway

WHY = Field(min_length=15, max_length=300)


class RealLife(BaseModel):
    whatItIs: str = Field(min_length=15, max_length=300)
    whatItDoes: str = Field(min_length=15, max_length=400)
    whereUsed: list[Annotated[str, Field(min_length=3, max_length=120)]] = Field(min_length=2, max_length=6)
    youCouldBuild: str = Field(min_length=10, max_length=300)


class ReadStep(BaseModel):
    type: Literal["read"]
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=1500)
    why: str = WHY


class TryStep(BaseModel):
    type: Literal["try"]
    title: str = Field(min_length=1, max_length=120)
    instructions: str = Field(min_length=1, max_length=800)
    starter: str = Field(max_length=2000)
    mustContain: list[Annotated[str, Field(min_length=1, max_length=80)]] = Field(min_length=1, max_length=6)
    why: str = WHY


class QuizStep(BaseModel):
    type: Literal["quiz"]
    question: str = Field(min_length=1, max_length=300)
    choices: list[Annotated[str, Field(min_length=1, max_length=200)]] = Field(min_length=2, max_length=5)
    answer: int = Field(ge=0)
    explain: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def _answer_in_range(self):
        if self.answer >= len(self.choices):
            raise ValueError("answer must point at one of the choices")
        return self


class PracticalOption(BaseModel):
    tool: str = Field(min_length=3, max_length=30)
    steps: list[Annotated[str, Field(min_length=5, max_length=300)]] = Field(min_length=2, max_length=10)
    deliverable: str = Field(min_length=5, max_length=200)
    mustContain: list[Annotated[str, Field(min_length=1, max_length=80)]] | None = Field(default=None, max_length=10)
    starter: str | None = Field(default=None, max_length=4000)


class PracticalStep(BaseModel):
    type: Literal["practical"]
    title: str = Field(min_length=1, max_length=120)
    brief: str = Field(min_length=20, max_length=800)
    options: list[PracticalOption] = Field(min_length=1, max_length=4)
    why: str = WHY


Step = Annotated[Union[ReadStep, TryStep, QuizStep, PracticalStep], Field(discriminator="type")]


class LessonDraft(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    track: Literal["html", "css", "javascript", "python"]
    minutes: int = Field(ge=3, le=60)
    realLife: RealLife
    steps: list[Step] = Field(min_length=3, max_length=12)

    @model_validator(mode="after")
    def _has_quiz_and_teaching(self):
        kinds = {s.type for s in self.steps}
        if "quiz" not in kinds:
            raise ValueError("include at least one quiz step")
        if kinds == {"quiz"}:
            raise ValueError("include read or try steps, not only quizzes")
        return self


DESIGNER_PROMPT = """You design short coding lessons for desloop Academy, for learners aged 7 to 17 and adults, mostly in Africa.
Reply with ONE JSON object and nothing else. No markdown, no commentary.

Shape:
{"title": str, "track": "html"|"css"|"javascript"|"python", "minutes": int,
 "realLife": {"whatItIs": str, "whatItDoes": str, "whereUsed": [2-6 short strings], "youCouldBuild": str},
 "steps": [3-12 items, each one of:
   {"type":"read","title":str,"body":str,"why":str},
   {"type":"try","title":str,"instructions":str,"starter":str,"mustContain":[str],"why":str},
   {"type":"quiz","question":str,"choices":[2-5 str],"answer":int index,"explain":str}]}

Rules:
- Every read and try step has a "why": one or two sentences on how this idea is used in real life.
- realLife says what the thing is, what it does, where people meet it, and what the learner could build. Use real, true examples. Never invent facts, brands or statistics.
- Use plain words. Short sentences. Examples from Ghana and Africa (mobile money, markets, school, football) are welcome.
- A "try" step is checked by testing that the learner's code contains every string in mustContain (case-insensitive). The code is shown in a web page preview, so JavaScript goes inside <script> tags.
- Start with a read step, then try steps, and end with a quiz. Exactly one choice is correct and "answer" is its index.
- Never include personal data, links, or anything unsafe for children.
"""

TONE = {
    "7-12": "The learner is 7 to 12. Use very simple words and friendly pictures in words.",
    "adult": "The learner is an adult. Be respectful and practical, and link ideas to work, business and daily life.",
    "13-17": "The learner is 13 to 17. Be clear and direct, and link ideas to apps and games they know.",
    None: "Write for mixed ages: simple words that an adult beginner also finds respectful.",
}


class DesignerUnavailable(Exception):
    """No model could answer."""


class DesignerInvalid(Exception):
    """The model answered, but not with a lesson that passes validation."""


def _extract_json(text: str) -> dict:
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    start, end = t.find("{"), t.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object found")
    return json.loads(t[start : end + 1])


async def design_lesson(gateway: Gateway, track: str, topic: str, age_band: str | None, outline: str | None) -> tuple[dict, str]:
    """Returns (lesson dict, provider name). One retry that tells the model what was wrong."""
    brief = f"Track: {track}\nTopic: {topic}\n{TONE.get(age_band, TONE[None])}"
    if outline:
        brief += f"\nTeacher's outline:\n{outline}"
    error = ""
    for attempt in range(2):
        prompt = brief if not error else f"{brief}\n\nYour last answer was rejected: {error}\nReturn the corrected JSON object only."
        answer = await gateway.ask("studio", prompt, topic=track, system_prompt=DESIGNER_PROMPT, max_tokens=2500)
        if answer.degraded:
            raise DesignerUnavailable("No AI model is available right now")
        try:
            lesson = LessonDraft.model_validate(_extract_json(answer.text))
        except (ValueError, ValidationError) as err:
            error = str(err)[:600]
            continue
        data = lesson.model_dump()
        data["track"] = track  # the author chose the track, not the model
        return data, answer.source
    raise DesignerInvalid(error)
