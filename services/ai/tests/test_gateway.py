from datetime import date, timedelta

import pytest

from app.circuit import CircuitBreaker
from app.gateway import Gateway, scrub
from app.providers import ProviderError


class Fake:
    def __init__(self, name, reply="ok", fail=False):
        self.name, self.reply, self.fail, self.calls = name, reply, fail, []

    async def complete(self, messages, max_tokens):
        self.calls.append(messages)
        if self.fail:
            raise ProviderError(self.name)
        return self.reply


def gw(*providers, **kw):
    return Gateway(providers=list(providers), system_prompt="SYS", **kw)


async def test_uses_the_first_provider_when_it_works():
    a, b = Fake("a", "from a"), Fake("b")
    out = await gw(a, b).ask("s1", "help")
    assert (out.text, out.source, out.degraded) == ("from a", "a", False)
    assert b.calls == []


async def test_falls_back_down_the_chain():
    a, b, c = Fake("a", fail=True), Fake("b", fail=True), Fake("local", "from local")
    out = await gw(a, b, c).ask("s1", "help")
    assert out.source == "local" and not out.degraded


async def test_uses_a_hint_and_queues_the_question_when_every_model_is_down():
    g = gw(Fake("a", fail=True), Fake("b", fail=True))
    out = await g.ask("s1", "why does my loop never stop?", topic="python")
    assert out.source == "hint" and out.degraded and out.queued and out.text
    assert g.queue == [{"student_ref": "s1", "question": "why does my loop never stop?", "topic": "python"}]


async def test_gives_a_hint_even_with_no_providers_configured():
    out = await gw().ask("s1", "help")
    assert out.degraded and out.text


async def test_student_ref_never_reaches_a_provider():
    a = Fake("a")
    await gw(a).ask("student-secret-123", "hello")
    assert "student-secret-123" not in repr(a.calls)


async def test_contact_details_are_removed_before_sending():
    a = Fake("a")
    await gw(a).ask("s1", "mail me at kid@example.com or call +233 24 123 4567")
    sent = repr(a.calls)
    assert "kid@example.com" not in sent and "123 4567" not in sent


def test_scrub_leaves_normal_text_alone():
    assert scrub("What does <p> do in HTML5?") == "What does <p> do in HTML5?"


async def test_a_failing_provider_is_skipped_after_three_failures():
    a, b = Fake("a", fail=True), Fake("b", "from b")
    g = gw(a, b)
    for _ in range(5):
        await g.ask("s1", "q")
    assert len(a.calls) == 3  # breaker opened, later calls skip it
    assert len(b.calls) == 5


def test_breaker_allows_a_trial_call_after_the_pause():
    t = [0.0]
    cb = CircuitBreaker(failure_threshold=2, reset_seconds=10, clock=lambda: t[0])
    cb.record_failure(); cb.record_failure()
    assert not cb.allow()
    t[0] = 11
    assert cb.allow()
    cb.record_failure()  # trial failed: closed again for another pause
    assert not cb.allow()
    t[0] = 22
    cb.record_success()
    assert cb.allow() and not cb.is_open


async def test_daily_cap_applies_per_student_and_resets_next_day():
    day = [date(2026, 12, 10)]
    a = Fake("a")
    g = gw(a, daily_cap=2, today=lambda: day[0])
    await g.ask("s1", "1"); await g.ask("s1", "2")
    capped = await g.ask("s1", "3")
    assert capped.source == "limit" and len(a.calls) == 2
    assert (await g.ask("s2", "x")).source == "a"  # another learner is unaffected
    day[0] += timedelta(days=1)
    assert (await g.ask("s1", "4")).source == "a"
