from app.agents import build_graph
from app.gateway import Gateway
from app.retrieval import KnowledgeBase
from tests.test_agents import Fake

DOCS = [
    {"id": "html", "title": "HTML: your first page", "text": "HTML uses tags like <h1> for headings and <p> for paragraphs. Every tag that opens must close."},
    {"id": "css", "title": "CSS colours", "text": "CSS changes colour with the color property. Use background-color for the page background."},
    {"id": "js", "title": "JavaScript first steps", "text": "A variable stores a value. Use let to make a variable and console.log to show it."},
]


def kb():
    k = KnowledgeBase()
    k.replace(DOCS)
    return k


def test_finds_the_right_lesson():
    hits = kb().search("how do I change the background colour")
    assert hits and hits[0][0].id == "css"
    assert kb().search("what is a variable")[0][0].id == "js"


def test_nothing_found_for_unrelated_or_empty_questions():
    assert kb().search("who won the football match") == []
    assert kb().search("") == []
    assert KnowledgeBase().search("html") == []


def test_replace_swaps_everything_and_caps_size():
    k = kb()
    assert k.replace([{"id": "x", "title": "T", "text": "z" * 9000}]) == 1
    assert len(k.docs[0].text) == 4000 and k.search("html") == []


async def test_mentor_gets_the_notes_and_reports_the_sources():
    f = Fake(reply="Try closing the tag.")
    g = build_graph(Gateway(providers=[f], system_prompt="SYS"), kb())
    out = await g.ainvoke({"student_ref": "r", "question": "why must a tag close in html", "agent": "mentor"})
    sent = f.calls[0]
    assert "Lesson notes" in sent[1]["content"] and "Every tag that opens must close" in sent[1]["content"]
    assert "Prefer them" in sent[0]["content"]
    assert out["sources"] == ["HTML: your first page"]


async def test_no_notes_means_nothing_added():
    f = Fake(reply="ok")
    g = build_graph(Gateway(providers=[f], system_prompt="SYS"), kb())
    out = await g.ainvoke({"student_ref": "r", "question": "who won the football match", "agent": "mentor"})
    assert "Lesson notes" not in f.calls[0][1]["content"] and out["sources"] == []


def test_sync_endpoint(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    monkeypatch.delenv("AI_SERVICE_KEY", raising=False)
    c = TestClient(app)
    assert c.post("/knowledge/sync", json={"docs": DOCS}).json() == {"docs": 3}
    assert c.get("/knowledge/stats").json() == {"docs": 3}
    assert c.post("/knowledge/sync", json={"docs": [{"id": "", "title": "t", "text": "x"}]}).status_code == 422
