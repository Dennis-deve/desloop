from app.agents import build_graph
from app.gateway import Gateway
from app.retrieval import KnowledgeBase
from tests.test_agents import Fake

DOCS = [{"id": "css", "title": "CSS colours", "text": "CSS changes colour with the color property. Use background-color for the page background colour."}]


def gw(routing):
    primary, local = Fake(name="primary", reply="P"), Fake(name="local", reply="L")
    return Gateway(providers=[primary, local], system_prompt="S", routing=routing, daily_cap=99), primary, local


async def ask(g, q):
    kb = KnowledgeBase(); kb.replace(DOCS)
    return await build_graph(g, kb).ainvoke({"student_ref": "r", "question": q, "agent": "mentor"})


async def test_default_always_uses_the_strong_model_first():
    g, p, l = gw("strong-first")
    out = await ask(g, "how do I change the background colour")
    assert out["answer"].text == "P" and not l.calls


async def test_cheap_first_sends_easy_questions_to_the_cheaper_model():
    g, p, l = gw("cheap-first")
    out = await ask(g, "how do I change the background colour")
    assert out["answer"].text == "L" and not p.calls


async def test_cheap_first_still_sends_hard_or_unknown_questions_to_the_strong_model():
    g, p, l = gw("cheap-first")
    assert (await ask(g, "explain how a compiler turns source into machine code in great detail"))["answer"].text == "P"
    assert (await ask(g, "who won the match"))["answer"].text == "P"


async def test_cheap_first_falls_back_to_the_strong_model_when_cheap_fails():
    primary, local = Fake(name="primary", reply="P"), Fake(name="local", fail=True)
    g = Gateway(providers=[primary, local], system_prompt="S", routing="cheap-first", daily_cap=99)
    assert (await ask(g, "how do I change the background colour"))["answer"].text == "P"
