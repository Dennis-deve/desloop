from fastapi.testclient import TestClient

from app.main import app
from app.safeguard import assess

c = TestClient(app)


def test_distress_for_a_child_is_critical_and_goes_to_the_lead():
    a = assess("distress", "7-12")
    assert a.risk == "critical" and a.must_escalate and a.notify_parent


def test_distress_for_an_adult_is_high_and_does_not_notify_a_parent():
    a = assess("distress", "adult")
    assert a.risk == "high" and a.must_escalate and not a.notify_parent


def test_grooming_wording_is_critical():
    a = assess("report", "13-17", text="this is our secret, don't tell your mum, send a photo")
    assert a.risk == "critical" and a.must_escalate


def test_anything_touching_a_child_is_at_least_medium():
    assert assess("report", "13-17", text="nice game").risk == "medium"


def test_unknown_adult_content_is_low_but_still_asks_a_person_to_read_it():
    a = assess("report", "adult", text="hello everyone")
    assert a.risk == "low" and any("person should still read" in r for r in a.reasons)


def test_many_reports_raise_the_risk_and_never_lower_it():
    low = assess("report", "adult", text="hello", report_count=0).risk
    many = assess("report", "adult", text="hello", report_count=7).risk
    assert many == "high" and low == "low"


def test_the_advice_always_says_a_person_decides():
    for a in (assess("distress", "7-12"), assess("report", "adult", text="x")):
        assert "You decide" in a.steps[-1]


def test_endpoint_returns_the_assessment():
    r = c.post("/safeguard/assess", json={"kind": "report", "band": "13-17", "text": "add me on whatsapp"})
    assert r.status_code == 200
    b = r.json()
    assert b["risk"] in ("medium", "high", "critical") and b["steps"]


def test_endpoint_rejects_unknown_kind():
    assert c.post("/safeguard/assess", json={"kind": "nope"}).status_code == 422
