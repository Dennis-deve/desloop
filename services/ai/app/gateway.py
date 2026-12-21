import re
from dataclasses import dataclass, field
from datetime import date
from typing import Callable

from .circuit import CircuitBreaker
from .hints import pick_hint
from .providers import Provider, ProviderError

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"\+?\d[\d\s().-]{7,}\d")


def scrub(text: str) -> str:
    """Remove contact details a learner might paste into a question. Names are handled by never sending any."""
    return _PHONE.sub("[number]", _EMAIL.sub("[email]", text))


@dataclass
class Answer:
    text: str
    source: str  # provider name, "hint", or "limit"
    degraded: bool = False  # True when a pre-written hint replaced a model answer
    queued: bool = False  # True when the question is saved for a proper answer later


@dataclass
class Gateway:
    """One door to every model. Tries providers in order, skips ones that keep failing, and never goes silent."""

    providers: list[Provider]
    system_prompt: str
    daily_cap: int = 60
    max_tokens: int = 400
    routing: str = "strong-first"  # or "cheap-first": easy questions try the local/secondary model before the primary
    today: Callable[[], date] = date.today
    breakers: dict[str, CircuitBreaker] = field(default_factory=dict)
    queue: list[dict] = field(default_factory=list)
    _usage: dict[tuple[str, date], int] = field(default_factory=dict)

    def __post_init__(self):
        for p in self.providers:
            self.breakers.setdefault(p.name, CircuitBreaker())

    def _order(self, easy: bool) -> list[Provider]:
        """Strong model first by default. With cheap-first, easy questions go to the cheaper models first and fall back to the strong one."""
        if not (easy and self.routing == "cheap-first"):
            return self.providers
        cheap = [p for p in self.providers if p.name in ("local", "secondary")]
        return cheap + [p for p in self.providers if p not in cheap]

    async def ask(self, student_ref: str, question: str, topic: str | None = None,
                  system_prompt: str | None = None, context: str | None = None,
                  max_tokens: int | None = None, easy: bool = False) -> Answer:
        key = (student_ref, self.today())
        if self._usage.get(key, 0) >= self.daily_cap:
            return Answer("You have asked a lot of questions today. Try the lesson hints, and come back tomorrow.", "limit")
        self._usage[key] = self._usage.get(key, 0) + 1

        # Only the scrubbed question and the system prompt are sent. student_ref never leaves this function.
        messages = [
            {"role": "system", "content": system_prompt or self.system_prompt},
            {"role": "user", "content": scrub(question) + (f"\n\n{scrub(context)}" if context else "")},
        ]
        for provider in self._order(easy):
            breaker = self.breakers[provider.name]
            if not breaker.allow():
                continue
            try:
                text = await provider.complete(messages, max_tokens or self.max_tokens)
            except ProviderError:
                breaker.record_failure()
                continue
            breaker.record_success()
            return Answer(text, provider.name)

        self.queue.append({"student_ref": student_ref, "question": scrub(question), "topic": topic})
        return Answer(pick_hint(topic, len(self.queue)), "hint", degraded=True, queued=True)
