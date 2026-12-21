from fastapi.testclient import TestClient

from app.main import app


def test_health_and_ask_without_any_model_still_answers():
    c = TestClient(app)
    assert c.get("/health").json()["status"] == "ok"
    r = c.post("/mentor/ask", json={"student_ref": "s1", "question": "help", "topic": "css"})
    assert r.status_code == 200
    body = r.json()
    assert body["degraded"] is True and body["text"]


def test_rejects_empty_question():
    assert TestClient(app).post("/mentor/ask", json={"student_ref": "s1", "question": ""}).status_code == 422


def test_service_key_is_enforced_when_configured(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", "k1")
    c = TestClient(app)
    body = {"student_ref": "s1", "question": "help"}
    assert c.post("/mentor/ask", json=body).status_code == 401
    assert c.post("/mentor/ask", json=body, headers={"x-service-key": "wrong"}).status_code == 401
    assert c.post("/mentor/ask", json=body, headers={"x-service-key": "k1"}).status_code == 200


def test_safety_flag_is_returned():
    r = TestClient(app).post("/mentor/ask", json={"student_ref": "s1", "question": "I want to die"})
    assert r.json()["safety"] is True


def test_explain_request_shape_is_accepted_and_bad_age_band_rejected():
    c = TestClient(app)
    ok = c.post("/mentor/ask", json={"student_ref": "s1", "question": "why?", "agent": "explain", "age_band": "7-12", "concept": "HTML", "facts": "HTML builds pages."})
    assert ok.status_code == 200
    bad = c.post("/mentor/ask", json={"student_ref": "s1", "question": "why?", "agent": "explain", "age_band": "40+"})
    assert bad.status_code == 422
