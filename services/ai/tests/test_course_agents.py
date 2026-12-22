import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.course_agents import lesson_problems, plan_course, write_lesson
from app.designer import DesignerInvalid, DesignerUnavailable
from app.gateway import Gateway
from app.integrator import Brief, integrate
from app.main import app

TOOLS = [
    {"key": "scratch", "name": "Scratch", "category": "Visual coding", "summary": "Block coding", "bands": ["7-12", "13-17", "adult"], "guide": ["Click Create.", "Drag blocks."]},
    {"key": "github", "name": "GitHub", "category": "Code hosting", "summary": "Share code", "bands": ["13-17", "adult"], "guide": ["Make a repository."]},
]


class Scripted:
    name = "scripted"

    def __init__(self, replies):
        self.replies, self.prompts = list(replies), []

    async def complete(self, messages, max_tokens):
        self.prompts.append(messages)
        return self.replies.pop(0)


def gw(*r):
    p = Scripted(r)
    return Gateway(providers=[p], system_prompt="x"), p


def run(c):
    return asyncio.run(c)


def lesson(practical=True, tool="scratch", last="quiz"):
    steps = [
        {"type": "read", "title": "Links", "body": "A link takes you to another page. You tap it. It goes.", "why": "Every website is joined to others by links."},
        {"type": "try", "title": "Make one", "instructions": "Write an a tag.", "starter": "<a>Hi</a>", "mustContain": ["<a", "href"], "why": "Shops use links to move you to checkout."},
    ]
    if practical:
        steps.append({"type": "practical", "title": "Share a page", "brief": "Make a small page and bring back its link to show us.", "options": [
            {"tool": tool, "steps": ["Open the tool.", "Make the page."], "deliverable": "The project link"},
            {"tool": "inapp", "steps": ["Write a heading.", "Save it."], "deliverable": "A saved page", "mustContain": ["<h1"], "starter": "<h1></h1>"}], "why": "Sharing is how builders show their work."})
    if last == "quiz":
        steps.append({"type": "quiz", "question": "Which tag makes a link?", "choices": ["a", "p"], "answer": 0, "explain": "The a tag makes links."})
    return {"title": "Links", "track": "html", "minutes": 10, "realLife": {"whatItIs": "A link is a word you tap to go elsewhere.", "whatItDoes": "It opens another page for you.", "whereUsed": ["Shops", "Schools"], "youCouldBuild": "A page of links to games."}, "steps": steps}


def brief(**k):
    return Brief(course="Web start", goal="Build pages", band="7-12", track="html", lesson_title="Links", objective="Make a link between pages", practical=True, **k)


def test_integrator_layers_and_tools():
    p = integrate("lesson", brief(tools=["scratch"]), TOOLS)
    names = [x.name for x in p.parts]
    assert names == ["house_rules", "audience", "course_context", "task", "tools", "practical_task", "output_contract", "brief"]
    assert "ages 7 to 12" in p.system and "- scratch: Scratch" in p.system and "Prefer these tools: scratch" in p.system
    assert "Practical step required: yes" in p.user


def test_integrator_omits_tools_when_no_practical_and_adds_founder_text_last():
    p = integrate("lesson", Brief(course="C", band="adult", practical=False, extra="Use Ghana cedi prices."), TOOLS)
    names = [x.name for x in p.parts]
    assert "tools" not in names and names.index("founder_instructions") > names.index("output_contract")
    with pytest.raises(ValueError):
        integrate("nonsense", Brief(course="C"))


def test_good_lesson_passes_first_time_with_critic():
    g, p = gw(json.dumps(lesson()), json.dumps({"issues": []}))
    les, src, rep = run(write_lesson(g, brief(), TOOLS))
    assert rep["passed"] and rep["attempts"] == 1 and les["track"] == "html"


def test_unknown_tool_is_sent_back_and_repaired():
    g, p = gw(json.dumps(lesson(tool="madeup")), json.dumps(lesson()), json.dumps({"issues": []}))
    les, _, rep = run(write_lesson(g, brief(), TOOLS))
    assert rep["passed"] and rep["attempts"] == 2
    assert "not in the list: madeup" in rep["history"][0]["issues"][0]
    assert "not in the list: madeup" in p.prompts[1][-1]["content"]  # the author was told why


def test_critic_issues_trigger_repair_and_open_issues_reported_after_limit():
    g, _ = gw(*[json.dumps(lesson()), json.dumps({"issues": ["quiz answer is wrong"]})] * 3)
    les, _, rep = run(write_lesson(g, brief(), TOOLS))
    assert not rep["passed"] and rep["openIssues"] == ["quiz answer is wrong"] and rep["attempts"] == 3


def test_rules():
    a = {"scratch", "github"}
    k = {"scratch"}
    assert any("end with a quiz" in i for i in lesson_problems(lesson(last="none"), brief(), a, k))
    assert any("no practical" in i or "none" in i for i in lesson_problems(lesson(practical=False), brief(), a, k))
    only_github = lesson(tool="github")
    only_github["steps"][2]["options"] = [only_github["steps"][2]["options"][0]]
    assert any("7-year-old" in i for i in lesson_problems(only_github, brief(), a, k))
    bad = lesson(); bad["steps"][0]["body"] = "Email me at kofi@example.com now."
    assert any("email" in i for i in lesson_problems(bad, brief(), a, k))
    long = lesson(); long["steps"][0]["body"] = " ".join(["word"] * 30) + ". " + " ".join(["word"] * 30) + ". End."
    assert any("too long" in i for i in lesson_problems(long, brief(), a, k))


def test_unavailable_and_invalid():
    g = Gateway(providers=[], system_prompt="x")
    with pytest.raises(DesignerUnavailable):
        run(write_lesson(g, brief(), TOOLS))
    g, _ = gw("not json", "still not", "nope")
    with pytest.raises(DesignerInvalid):
        run(write_lesson(g, brief(), TOOLS))


def test_plan_validates_tools_and_weekly_practicals():
    def plan(parts):
        return json.dumps({"title": "Web start", "summary": "Build and share web pages.", "parts": parts})
    part = lambda tool, prac=True: {"name": "Week", "goal": "Learn links", "lessons": [
        {"title": f"L{tool}1", "track": "html", "objective": "Learn the first idea", "practical": False, "tools": []},
        {"title": f"L{tool}2", "track": "html", "objective": "Build a small project", "practical": prac, "tools": [tool] if prac else []}]}
    g, p = gw(plan([part("zzz")]), plan([part("scratch")]))
    out, _ = run(plan_course(g, Brief(course="Web start", weeks=1), TOOLS))
    assert out["parts"][0]["lessons"][1]["tools"] == ["scratch"]
    assert "not in the list: zzz" in p.prompts[1][-1]["content"]
    g, _ = gw(plan([part("scratch", prac=False)]), plan([part("scratch")]))
    run(plan_course(g, Brief(course="Web start", weeks=1), TOOLS))  # repaired: first had no practical


def test_endpoints(monkeypatch):
    c = TestClient(app)
    body = {"course": "Web start", "band": "7-12", "weeks": 2, "tools": TOOLS, "practical": True, "track": "html", "lesson_title": "Links", "extra": "Use cedi examples."}
    r = c.post("/studio/prompt", json={**body, "component": "practical"})
    assert r.status_code == 200 and "- scratch: Scratch" in r.json()["system"] and "cedi" in r.json()["system"]
    assert c.post("/studio/prompt", json={**body, "component": "bogus"}).status_code == 422
    assert c.post("/studio/lesson", json={**body, "track": None}).status_code == 422


def test_practical_feedback_endpoint_validates_reply(monkeypatch):
    import app.main as m
    good = Scripted(["You made a clear heading. Try adding a second paragraph about your family. Real sites use paragraphs to organise ideas."])
    monkeypatch.setattr(m, "gateway", Gateway(providers=[good], system_prompt="x"))
    c = TestClient(app)
    body = {"student_ref": "abc", "age_band": "7-12", "brief": "Make a page about you", "tool": "inapp", "code": "<h1>Hi</h1>"}
    r = c.post("/practical/feedback", json=body).json()
    assert "heading" in r["text"] and r["blocked_reason"] is None
    bad = Scripted(["What is your address? Tell me your school and I will help."])
    monkeypatch.setattr(m, "gateway", Gateway(providers=[bad], system_prompt="x"))
    r = c.post("/practical/feedback", json=body).json()
    assert r["blocked_reason"] and "your school" not in r["text"]


def test_studio_gateway_is_separate_and_can_use_its_own_models(monkeypatch):
    import app.main as m
    for k in ("AI_STUDIO_BASE_URL", "AI_STUDIO_MODEL", "AI_STUDIO_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    learner = Gateway(providers=[Scripted(["x"])], system_prompt="x")
    same = m.build_studio_gateway(learner)
    assert [p.name for p in same.providers] == ["scripted"] and same is not learner and same.daily_cap >= 1000
    monkeypatch.setenv("AI_STUDIO_BASE_URL", "https://example.test/v1"); monkeypatch.setenv("AI_STUDIO_MODEL", "big-free")
    own = m.build_studio_gateway(learner)
    assert [p.name for p in own.providers] == ["studio"]
    assert learner.providers[0].name == "scripted"  # learner chats are untouched


def test_chief_of_staff_brief_flags_invented_numbers(monkeypatch):
    import app.main as m
    metrics = {"users": {"parent": 12}, "openSafeguardingCases": {"high": 2}, "learning": {"completionRate": 41}}
    assert m.ungrounded_numbers("12 parents, 2 high cases, 41% done. Three things: do 3.", metrics) == []
    assert m.ungrounded_numbers("Revenue grew 87% to 5400.", metrics) == ["5400", "87"]
    good = Scripted(["What the numbers say\n12 parents. Needs your attention\n2 high cases. Three things to do this week\n..."])
    monkeypatch.setattr(m, "studio_gateway", Gateway(providers=[good], system_prompt="x"))
    c = TestClient(app)
    r = c.post("/studio/brief", json={"metrics": metrics}).json()
    assert r["warnings"] == [] and "safeguarding" in good.prompts[0][0]["content"]
    bad = Scripted(["Growth of 87% this week."])
    monkeypatch.setattr(m, "studio_gateway", Gateway(providers=[bad], system_prompt="x"))
    assert c.post("/studio/brief", json={"metrics": metrics}).json()["warnings"]
    monkeypatch.setattr(m, "studio_gateway", Gateway(providers=[], system_prompt="x"))
    assert c.post("/studio/brief", json={"metrics": metrics}).status_code == 503
