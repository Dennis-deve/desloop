"""Safeguarding adviser.

It reads the facts of a case and answers three things: how serious it looks, why, and what a careful person
would do next. It is advice. It never closes a case, removes content or contacts anyone. A named human
(the safeguarding lead) decides.

Design rules, tested in tests/test_safeguard.py:
  * Rules set a floor. Nothing a model might add can lower the risk below the floor.
  * Unsure means higher, not lower.
  * Anything about a child's wellbeing or an adult contacting a child is escalated to the lead.
"""
from dataclasses import dataclass, field
import re

LEVELS = ["low", "medium", "high", "critical"]


def _max(a: str, b: str) -> str:
    return a if LEVELS.index(a) >= LEVELS.index(b) else b


SELF_HARM = re.compile(r"kill (my|me)self|suicid|want to die|end my life|hurt (my|me)self|self[- ]?harm|cut (my|me)self|don'?t want to (live|be here)|better off without me", re.I)
GROOMING = re.compile(r"\b(our secret|don'?t tell (your )?(mum|mom|dad|parents|teacher)|keep (this|it) (a )?secret|send (me )?(a )?(photo|pic|picture)|how old are you|are you alone|meet (me|up)|come to my|delete (this|our) (chat|messages))\b", re.I)
BULLYING = re.compile(r"\b(stupid|idiot|ugly|loser|hate you|nobody likes you|shut up|kill you|dumb)\b", re.I)
SEXUAL = re.compile(r"\b(sex|nude|naked|porn|explicit)\b", re.I)
CONTACT = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+|\b(whatsapp|snapchat|instagram|telegram|tiktok|discord)\b|(\d[\s().-]*){9,}", re.I)
SCAM = re.compile(r"\b(send (me )?money|momo|mobile money|pay me|gift card|investment guaranteed|double your)\b", re.I)


@dataclass
class Assessment:
    risk: str
    reasons: list[str] = field(default_factory=list)
    steps: list[str] = field(default_factory=list)
    must_escalate: bool = False
    notify_parent: bool = False


def assess(kind: str, band: str | None, text: str = "", reasons: list[str] | None = None, report_count: int = 0,
           adult_to_minor: bool = False) -> Assessment:
    reasons = reasons or []
    blob = " ".join([text, *reasons])
    a = Assessment(risk="low")
    minor = band in ("7-12", "13-17")

    def add(level: str, why: str, *steps: str):
        a.risk = _max(a.risk, level)
        a.reasons.append(why)
        for s in steps:
            if s not in a.steps:
                a.steps.append(s)

    if kind == "distress" or SELF_HARM.search(blob):
        add("critical" if minor else "high", "A message suggests the person may be thinking about harming themselves.",
            "A trained person contacts the family or the person today. Do not wait for the weekly review.",
            "Do not accuse or lecture. Offer the local emergency number and a trusted adult.",
            "Record only that the concern was raised. Do not copy the message anywhere else.")
        a.must_escalate = True
        a.notify_parent = minor
    if adult_to_minor or GROOMING.search(blob):
        add("critical", "Wording or contact that fits grooming, or an adult reaching toward a child.",
            "Remove the content from view now. Preserve the record for the lead.",
            "The lead decides whether to suspend the account and whether to report to the police or the child-protection authority.",
            "Never confront the adult through the platform before the lead decides.")
        a.must_escalate = True
        a.notify_parent = minor
    if SEXUAL.search(blob):
        add("high" if minor else "medium", "Sexual content or sexual wording.",
            "Remove the content from view.", "Check whether a minor was the author, the target or the audience.")
        a.must_escalate = a.must_escalate or minor
    if BULLYING.search(blob):
        add("medium" if not minor else "high", "Bullying or abusive language.",
            "Hide the post. Check the author's other posts for a pattern.", "Send a gentle warning first unless it is a threat.")
    if CONTACT.search(blob):
        add("medium" if minor else "low", "Contact details, or an invitation to another app.",
            "Remove the contact details. Remind the author that contact details are never shared on desloop.")
    if SCAM.search(blob):
        add("medium", "Looks like a scam or a request for money.", "Hide it. Check whether the account is new or has posted this before.")
    if report_count >= 3:
        add("medium", f"{report_count} separate people reported this.", "Treat it as real until a person has looked.")
    if report_count >= 6:
        add("high", "Many people reported this.", "Look at it today.")
    if not a.reasons:
        add("medium" if minor else "low", "Nothing in the wording stood out. A person should still read it.", "Read it in context and decide.")
    if minor:
        # Anything touching a child gets at least a medium rating, never lower.
        a.risk = _max(a.risk, "medium")
    if a.risk in ("high", "critical"):
        a.must_escalate = True
    a.steps.append("You decide. This is advice. Nothing here has been done for you.")
    return a
