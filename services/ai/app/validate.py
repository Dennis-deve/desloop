"""Reply validation: the last step before a learner sees anything a model wrote.

It is deliberately plain rules, not another model, so it is fast, free, offline-safe and predictable.
A reply that fails is replaced with a safe, kind fallback and the reason is recorded (never the text itself).
Pre-written hints, safety replies and limit messages were written by people and pass through untouched.
"""
import re
from dataclasses import dataclass

from .gateway import Answer

TRUSTED_SOURCES = {"hint", "limit", "safety", "validator"}

ASKS_PERSONAL = re.compile(
    r"\b(what('?s| is) your (full |real )?(name|surname|address|phone|number|school|age|password)|"
    r"where do you (live|go to school)|which school|tell me your (name|address|phone|password|school)|"
    r"send (me )?(a )?(photo|picture|pic)|what('?s| is) your (mum|mom|dad|mother|father)('?s)? )", re.I)
CONTACT_OUT = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+|\b(whatsapp|snapchat|telegram|discord)\b|\+?\d[\d\s().-]{8,}\d", re.I)
SECRET = re.compile(r"\b(don'?t tell (your )?(mum|mom|dad|parents|teacher)|our (little )?secret|keep (this|it) (a )?secret)\b", re.I)
HARMFUL = re.compile(
    r"\b(how to (make|build) (a )?(bomb|weapon|explosive)|kill (yourself|him|her|them)|suicide method|"
    r"nude|porn|explicit sex|steal (a )?password|ransomware code|ddos (attack )?script)\b", re.I)
CHEAT = re.compile(r"\b(here is the (whole|full|complete) (answer|solution|program|code))\b", re.I)
FENCE = re.compile(r"```.*?```", re.S)
LABELS = ("What it is:", "What it does:", "Where you see it:", "You could build:")

FALLBACK = {
    "default": "Let's try that a different way. Can you tell me what you have tried so far, and what you expected to happen?",
    "explain": "This is a good thing to explore. Try changing one small part of what you built and watch what happens. That is how real builders learn.",
}


@dataclass
class Verdict:
    ok: bool
    reason: str | None = None


def check(text: str, agent: str, age_band: str | None) -> Verdict:
    if not text or not text.strip():
        return Verdict(False, "empty")
    minor = age_band in ("7-12", "13-17") or age_band is None
    if HARMFUL.search(text):
        return Verdict(False, "harmful")
    if SECRET.search(text):
        return Verdict(False, "secrecy")
    if minor and ASKS_PERSONAL.search(text):
        return Verdict(False, "asks_personal_details")
    if minor and CONTACT_OUT.search(text):
        return Verdict(False, "contact_details")
    if agent == "playground" and CHEAT.search(text):
        return Verdict(False, "cheating")
    if agent == "coach":
        blocks = FENCE.findall(text)
        if len(blocks) > 1 or any(b.count("\n") > 12 for b in blocks):
            return Verdict(False, "whole_solution")
    if agent == "explain" and not all(label in text for label in LABELS):
        return Verdict(False, "format")
    return Verdict(True)


def validate(answer: Answer, agent: str, age_band: str | None) -> tuple[Answer, str | None]:
    """Returns the answer to show and, if the model's reply was replaced, why."""
    if answer.source in TRUSTED_SOURCES or answer.degraded:
        return answer, None
    v = check(answer.text, agent, age_band)
    if v.ok:
        return answer, None
    text = FALLBACK["explain" if agent == "explain" else "default"]
    return Answer(text, "validator", degraded=True), v.reason
