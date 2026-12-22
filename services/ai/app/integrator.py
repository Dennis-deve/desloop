"""Prompt integrator: builds the full, layered prompt for every part of a course.

A prompt is never one string typed by hand. It is assembled from layers, in a fixed order, so every course,
lesson, step and practical gets the same house rules, the right age voice, the course context, the exact output
contract and (for practicals) the real tools the learner may use. The result is returned in parts so a human can
read exactly what the model will be told, and add their own instructions, before anything is generated.
"""
from dataclasses import dataclass, field
from typing import Literal

Component = Literal["course_plan", "lesson", "read", "try", "quiz", "practical", "real_life"]
COMPONENTS: tuple[str, ...] = ("course_plan", "lesson", "read", "try", "quiz", "practical", "real_life")

HOUSE = (
    "You write learning content for desloop Academy: an offline-first technology school for children aged 7 to 17 and for adults, "
    "built first for Africa. Rules that never change:\n"
    "- Be accurate. Never invent facts, brands, prices, statistics or quotes. If you are not sure, leave it out.\n"
    "- Plain words and short sentences. Explain every new word the first time you use it.\n"
    "- Use everyday examples from Ghana and Africa where they fit (mobile money, a market stall, school, football, a phone game).\n"
    "- Everything must be safe for children: no personal data, no links to unknown sites, no violence, nothing sexual, no hacking of real systems.\n"
    "- Teach by doing: explain a little, let the learner try, then check understanding.\n"
    "- Every idea says how it is used in real life.\n"
    "- Never include a learner's name, school, location or contact details."
)

BAND = {
    "7-12": "AUDIENCE: ages 7 to 12. Very simple words, sentences under 12 words, playful pictures in words, one idea at a time, small steps, praise effort.",
    "13-17": "AUDIENCE: ages 13 to 17. Clear and direct, link ideas to apps, games and careers they know, a little more technical, treat them as capable.",
    "adult": "AUDIENCE: adult beginners. Respectful and practical. Link every idea to work, business and daily life. Do not talk down. Be efficient.",
    "all": "AUDIENCE: mixed ages from 7 to adult. Use simple words an adult beginner also finds respectful, and examples anyone can follow.",
}

LEVEL = {"beginner": "LEVEL: complete beginner, no earlier knowledge.", "improver": "LEVEL: has finished a first course and knows the basics.", "builder": "LEVEL: comfortable with basics and ready to build whole projects."}

TRACKS = "html, css, javascript or python"

STEP_CONTRACT = """Steps use exactly these shapes:
{"type":"read","title":str,"body":str,"why":str}
{"type":"try","title":str,"instructions":str,"starter":str,"mustContain":[str],"why":str}   (checked by looking for every string in mustContain, case-insensitive, in the learner's code; JavaScript goes inside <script> tags)
{"type":"quiz","question":str,"choices":[2-5 str],"answer":int index,"explain":str}   (exactly one correct choice)
{"type":"practical","title":str,"brief":str,"options":[{"tool":str,"steps":[2-10 str],"deliverable":str,"mustContain":[str]?,"starter":str?}],"why":str}"""

LESSON_CONTRACT = """Reply with ONE JSON object and nothing else (no markdown, no commentary):
{"title":str,"track":"html"|"css"|"javascript"|"python","minutes":int 3-60,
 "realLife":{"whatItIs":str,"whatItDoes":str,"whereUsed":[2-6 short str],"youCouldBuild":str},
 "steps":[3-12 steps]}
""" + STEP_CONTRACT

COMPONENT_RULES: dict[str, str] = {
    "course_plan": (
        "TASK: plan a whole course. A course is taken over about {weeks} weeks, so it is split into {weeks} parts (one per week). "
        "Each part holds 3 to 6 lessons that build on each other, from simple to harder, and ends with a practical project that uses a real tool. "
        "Reply with ONE JSON object: {\"title\":str,\"summary\":str,\"parts\":[{\"name\":str,\"goal\":str,\"lessons\":[{\"title\":str,\"track\":\"html\"|\"css\"|\"javascript\"|\"python\",\"objective\":str,\"practical\":bool,\"tools\":[tool keys]}]}]}. "
        "Rules: every part has at least one lesson with practical=true; a part's practical lesson names 1 to 3 tools taken ONLY from the tool list; "
        "no lesson repeats another's objective; the first lesson of the course needs no earlier knowledge."
    ),
    "lesson": (
        "TASK: write one complete lesson. Start with a read step, follow with one or more try steps, then (when the plan asks for a practical) a practical step, and end with a quiz. "
        "Include a realLife section: what the thing is, what it does, where people meet it, and what the learner could build. Every read, try and practical step has a 'why' that says how it is used in real life. "
        "Aim for the minutes the plan gives."
    ),
    "read": "COMPONENT (read step): 60 to 200 words. One idea. Start with something familiar, then the new idea, then a tiny example. End with what the learner will do next.",
    "try": "COMPONENT (try step): the learner edits real code. Give a starter that nearly works. mustContain lists 1 to 4 short strings that prove they did the task (for example '<a' and 'href'). The task must be possible in under 5 minutes.",
    "quiz": "COMPONENT (quiz step): one clear question about the idea just taught. The wrong choices are believable but plainly wrong once understood. Explain why the right answer is right in one or two sentences. Never use 'all of the above'.",
    "practical": (
        "COMPONENT (practical step): the learner leaves the lesson, builds a small real project in a real tool, then brings back its share link. "
        "Offer 2 to 4 options, each with a different tool taken ONLY from the tool list (tool = its key). Each option's steps say exactly how to do THIS project in THAT tool, in order, using the tool's own words for buttons and menus. "
        "'deliverable' names what the learner brings back (for example 'The Scratch project link'). At least one option must be 'inapp' (the built-in editor, which needs mustContain and a starter) or a tool marked for ages 7-12. "
        "Never ask the learner to share a password, a flag, a phone number or a photo of themselves."
    ),
    "real_life": "COMPONENT (realLife): say what it is, what it does, where people really meet it (2 to 6 true examples) and what the learner could build. No invented statistics.",
}

CONTRACT = {"course_plan": "", "lesson": LESSON_CONTRACT, "read": STEP_CONTRACT, "try": STEP_CONTRACT, "quiz": STEP_CONTRACT, "practical": STEP_CONTRACT, "real_life": ""}


@dataclass
class Brief:
    course: str
    goal: str = ""
    band: str = "all"
    level: str = "beginner"
    weeks: int = 4
    track: str | None = None
    lesson_title: str | None = None
    objective: str | None = None
    minutes: int | None = None
    practical: bool = False
    tools: list[str] = field(default_factory=list)  # preferred tool keys for the practical
    earlier: list[str] = field(default_factory=list)  # titles already taught, so nothing is repeated
    extra: str = ""  # human-written additions, always applied last


@dataclass
class Part:
    name: str
    text: str


@dataclass
class Integrated:
    component: str
    parts: list[Part]

    @property
    def system(self) -> str:
        return "\n\n".join(p.text for p in self.parts if p.name != "brief")

    @property
    def user(self) -> str:
        return next((p.text for p in self.parts if p.name == "brief"), "")

    def as_dict(self) -> dict:
        return {"component": self.component, "parts": [{"name": p.name, "text": p.text} for p in self.parts], "system": self.system, "user": self.user}


def tool_block(tools: list[dict]) -> str:
    """The catalogue the model may choose from. Keys are the only valid values for 'tool'."""
    lines = ["TOOLS (use only these keys for 'tool'; 'inapp' is the built-in editor and works offline):", "- inapp: the desloop editor. Write HTML, CSS or JavaScript and see it at once. Ages 7+."]
    for t in tools:
        ages = "/".join(t.get("bands", []))
        how = " ".join(t.get("guide", [])[:2])
        lines.append(f"- {t['key']}: {t['name']} ({t.get('category', '')}; ages {ages}). {t.get('summary', '')} Start: {how}")
    return "\n".join(lines)


def integrate(component: str, brief: Brief, tools: list[dict] | None = None) -> Integrated:
    if component not in COMPONENTS:
        raise ValueError(f"unknown component {component}")
    parts = [Part("house_rules", HOUSE), Part("audience", f"{BAND.get(brief.band, BAND['all'])}\n{LEVEL.get(brief.level, LEVEL['beginner'])}")]
    ctx = [f"COURSE: {brief.course}"]
    if brief.goal:
        ctx.append(f"COURSE GOAL: {brief.goal}")
    ctx.append(f"COURSE LENGTH: about {brief.weeks} weeks of study, so each part is rich enough to keep a learner busy for a week.")
    if brief.earlier:
        ctx.append("ALREADY TAUGHT (do not repeat, build on it): " + "; ".join(brief.earlier[-12:]))
    parts.append(Part("course_context", "\n".join(ctx)))
    parts.append(Part("task", COMPONENT_RULES[component].replace("{weeks}", str(brief.weeks))))
    needs_tools = component in ("course_plan", "practical") or (component == "lesson" and brief.practical)
    if needs_tools:
        parts.append(Part("tools", tool_block(tools or [])))
        if component == "lesson" and brief.practical:
            parts.append(Part("practical_task", COMPONENT_RULES["practical"] + (f" Prefer these tools: {', '.join(brief.tools)}." if brief.tools else "")))
    if CONTRACT[component]:
        parts.append(Part("output_contract", CONTRACT[component]))
    elif component == "course_plan":
        parts.append(Part("output_contract", "Reply with ONE JSON object and nothing else."))
    if brief.extra.strip():
        parts.append(Part("founder_instructions", "ADDITIONAL INSTRUCTIONS FROM THE COURSE OWNER (follow them unless they break the house rules):\n" + brief.extra.strip()[:2000]))
    user = [f"Component: {component}"]
    if component != "course_plan":
        if brief.track:
            user.append(f"Track: {brief.track} (one of {TRACKS})")
        if brief.lesson_title:
            user.append(f"Lesson title: {brief.lesson_title}")
        if brief.objective:
            user.append(f"Learning objective: {brief.objective}")
        if brief.minutes:
            user.append(f"Length: about {brief.minutes} minutes")
        user.append("Practical step required: " + ("yes" if brief.practical else "no"))
    else:
        user.append(f"Course: {brief.course}\nGoal: {brief.goal or 'not given'}\nWeeks: {brief.weeks}")
    parts.append(Part("brief", "\n".join(user)))
    return Integrated(component, parts)
