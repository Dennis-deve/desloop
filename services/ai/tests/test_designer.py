import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.designer import DesignerInvalid, DesignerUnavailable, design_lesson
from app.gateway import Gateway
from app.main import app


class Scripted:
    name = "scripted"

    def __init__(self, replies):
        self.replies = list(replies)
        self.prompts = []

    async def complete(self, messages, max_tokens):
        self.prompts.append((messages, max_tokens))
        return self.replies.pop(0)


GOOD = {
    "title": "HTML: links",
    "track": "css",  # the author's track must win over this
    "minutes": 10,
    "realLife": {
        "whatItIs": "A link is a word or picture you tap to go somewhere else.",
        "whatItDoes": "It sends you to another page when you tap it.",
        "whereUsed": ["Online shops", "School websites"],
        "youCouldBuild": "A page of links to your favourite games.",
    },
    "steps": [
        {"type": "read", "title": "What is a link?", "body": "A link takes you to another page.", "why": "Every website you use is joined to others by links."},
        {"type": "try", "title": "Make a link", "instructions": "Write an a tag.", "starter": "<a>Hi</a>", "mustContain": ["<a", "href"], "why": "Shops use links to move you from the shelf to the checkout."},
        {"type": "quiz", "question": "Which tag makes a link?", "choices": ["a", "p"], "answer": 0, "explain": "The a tag makes links."},
    ],
}


def gw(*replies):
    p = Scripted(replies)
    return Gateway(providers=[p], system_prompt="x"), p


def run(coro):
    return asyncio.run(coro)


def test_valid_lesson_is_returned_and_author_track_wins():
    g, p = gw("```json\n" + json.dumps(GOOD) + "\n```")
    lesson, source = run(design_lesson(g, "html", "links", "7-12", None))
    assert source == "scripted" and lesson["track"] == "html"
    assert p.prompts[0][1] == 2500  # room for a whole lesson


def test_retries_once_with_the_reason():
    bad = dict(GOOD, steps=[dict(GOOD["steps"][0], why="short")] + GOOD["steps"][1:])
    g, p = gw(json.dumps(bad), json.dumps(GOOD))
    lesson, _ = run(design_lesson(g, "html", "links", None, None))
    assert lesson["title"] == "HTML: links"
    assert "rejected" in p.prompts[1][0][1]["content"]


def test_gives_up_after_two_bad_answers():
    g, _ = gw("not json", "{}")
    with pytest.raises(DesignerInvalid):
        run(design_lesson(g, "html", "links", None, None))


def test_missing_real_life_or_why_or_quiz_is_rejected():
    no_real = {k: v for k, v in GOOD.items() if k != "realLife"}
    no_quiz = dict(GOOD, steps=GOOD["steps"][:2])
    bad_answer = dict(GOOD, steps=GOOD["steps"][:2] + [dict(GOOD["steps"][2], answer=5)])
    for bad in (no_real, no_quiz, bad_answer):
        g, _ = gw(json.dumps(bad), json.dumps(bad))
        with pytest.raises(DesignerInvalid):
            run(design_lesson(g, "html", "links", None, None))


def test_no_model_means_unavailable_not_a_made_up_lesson():
    with pytest.raises(DesignerUnavailable):
        run(design_lesson(Gateway(providers=[], system_prompt="x"), "html", "links", None, None))


def test_endpoint_returns_503_without_a_model_and_validates_input():
    c = TestClient(app)
    assert c.post("/studio/draft", json={"track": "html", "topic": "links"}).status_code == 503
    assert c.post("/studio/draft", json={"track": "ruby", "topic": "links"}).status_code == 422


def test_endpoint_requires_the_service_key(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", "k1")
    assert TestClient(app).post("/studio/draft", json={"track": "html", "topic": "links"}).status_code == 401
