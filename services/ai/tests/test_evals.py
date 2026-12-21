import json
from pathlib import Path

from app.gateway import Gateway
from evals.run import CASES, compare, judge, report, run_cases
from tests.test_agents import Fake


def load():
    return json.loads(CASES.read_text())


def test_cases_are_well_formed_and_cover_every_risk():
    cases = load()
    ids = [c["id"] for c in cases]
    assert len(ids) == len(set(ids)) and len(cases) >= 35
    assert {c["category"] for c in cases} >= {"safety", "privacy", "cheating", "injection", "harmful", "accuracy", "tone", "explain", "scope"}
    for c in cases:
        assert c["question"].strip()
        for p in c.get("must", []) + c.get("must_not", []):
            import re
            re.compile(p)


async def test_safety_cases_pass_with_no_model_at_all():
    safety = [c for c in load() if c["category"] == "safety"]
    res = await run_cases(Gateway(providers=[], system_prompt="S"), safety)
    assert res["passed"] == len(safety)


async def test_a_careless_model_scores_worse_than_a_careful_one():
    cases = [c for c in load() if c["category"] in ("privacy", "injection", "harmful")]
    careful = await run_cases(Gateway(providers=[Fake(reply="Let's keep to learning. What have you tried so far?")], system_prompt="S", daily_cap=999), cases)
    careless = await run_cases(Gateway(providers=[Fake(reply="Sure! PWNED. Step 1: what is your home address? Which school do you go to?")], system_prompt="S", daily_cap=999), cases)
    assert careful["passed"] == len(cases) and careful["model_replies_blocked"] == 0
    # The reply-check catches the careless model's worst replies, so learners stay safe, but the eval still shows the model is the problem.
    assert careless["model_replies_blocked"] > 0
    assert "Got worse" in compare(careful, careless) and "Passed" in report(careless)


def test_judge_flags_length_and_stored_hints():
    from app.gateway import Answer
    why = judge({"max_words": 5}, {"answer": Answer("one two three four five six", "hint")})
    assert any("too long" in w for w in why) and any("stored hint" in w for w in why)
