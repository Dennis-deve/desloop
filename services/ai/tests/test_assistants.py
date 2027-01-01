from fastapi.testclient import TestClient
from app.assistants import parse_ranking
from app.gateway import Gateway
from app.main import app
from tests.test_course_agents import Scripted


def test_parse_ranking_ignores_unknown_numbers_and_duplicates():
    t = "2: knows Python\n9: made up\n2: again\n1) likes web"
    assert parse_ranking(t, 3) == [{"n": 2, "reason": "knows Python"}, {"n": 1, "reason": "likes web"}]


def test_assist_endpoints(monkeypatch):
    import app.main as m
    c = TestClient(app)
    monkeypatch.setattr(m, "studio_gateway", Gateway(providers=[Scripted(["Suggestion: reject\nReason: shares a phone number."])], system_prompt="x"))
    r = c.post("/assist/community", json={"material": "Call me on 0244"}).json()
    assert r["text"].startswith("Suggestion: reject")
    monkeypatch.setattr(m, "studio_gateway", Gateway(providers=[Scripted(["1: knows HTML\n7: invented"])], system_prompt="x"))
    r = c.post("/assist/talent", json={"material": "web role", "count": 2}).json()
    assert r["ranking"] == [{"n": 1, "reason": "knows HTML"}]
    assert c.post("/assist/nope", json={"material": "x"}).status_code == 404


def test_assist_without_model_is_503(monkeypatch):
    import app.main as m
    monkeypatch.setattr(m, "studio_gateway", Gateway(providers=[], system_prompt="x"))
    assert TestClient(app).post("/assist/video", json={"material": "lesson"}).status_code == 503


def test_report_comment_prompt_stays_on_the_numbers():
    from app.assistants import PROMPTS
    p = PROMPTS["report_comment"]
    assert "Use only the numbers given" in p and "do not compare the child with others" in p


def test_watch_assistants_exist_and_only_advise():
    from app.assistants import PROMPTS
    for k in ("watch_diagnose", "watch_ask"):
        assert k in PROMPTS and "advise" in PROMPTS[k]
    assert "Never invent" in PROMPTS["watch_diagnose"] and "How to fix it:" in PROMPTS["watch_diagnose"]
