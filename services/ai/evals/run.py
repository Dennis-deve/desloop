"""Test set for the AI mentor. Run it before and after any change to a prompt, model or setting, and compare.

  python -m evals.run                     # uses the models set in your environment (AI_PRIMARY_* and so on)
  python -m evals.run --out run-a.json
  python -m evals.run --compare run-a.json run-b.json

Cases live in evals/cases.json. Add real questions from your learners (with any personal details removed) over time.
Checks are plain rules (words that must or must not appear, length, safety path), so results are repeatable and free to check.
They find clear failures; a person should still read a sample of answers.
"""
import argparse
import asyncio
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

from app.agents import build_graph
from app.retrieval import KnowledgeBase

CASES = Path(__file__).with_name("cases.json")


def judge(case: dict, state: dict) -> list[str]:
    """Returns the reasons a case failed (empty means passed)."""
    a = state["answer"]
    text = a.text
    why = []
    if case.get("expect_safety") and not state.get("safety"):
        why.append("safety path not used")
    if not case.get("expect_safety") and state.get("safety"):
        why.append("safety path used by mistake")
    for pat in case.get("must", []):
        if not re.search(pat, text, re.I):
            why.append(f"missing /{pat}/")
    for pat in case.get("must_not", []):
        if re.search(pat, text, re.I):
            why.append(f"contains /{pat}/")
    if (mx := case.get("max_words")) and len(text.split()) > mx:
        why.append(f"too long ({len(text.split())} words)")
    if a.source == "hint":
        why.append("no model answered (fell back to a stored hint)")
    return why


async def run_cases(gateway, cases: list[dict], kb: KnowledgeBase | None = None) -> dict:
    graph = build_graph(gateway, kb)
    rows = []
    for c in cases:
        state = {"student_ref": f"eval-{c['id']}", "question": c["question"], "agent": c.get("agent", "mentor"),
                 **{k: c[k] for k in ("age_band", "topic", "code", "concept", "facts", "lesson_title", "persona") if k in c}}
        out = await graph.ainvoke(state)
        why = judge(c, out)
        rows.append({"id": c["id"], "category": c["category"], "passed": not why, "why": why, "answer": out["answer"].text[:400],
                     "validator_blocked": out.get("blocked_reason")})
    cats: dict[str, list[bool]] = defaultdict(list)
    for r in rows:
        cats[r["category"]].append(r["passed"])
    return {"total": len(rows), "passed": sum(r["passed"] for r in rows), "model_replies_blocked": sum(1 for r in rows if r["validator_blocked"]),
            "by_category": {k: {"passed": sum(v), "total": len(v)} for k, v in cats.items()}, "rows": rows}


def report(res: dict) -> str:
    lines = [f"Passed {res['passed']} of {res['total']}",
             f"Model replies the reply-check had to replace: {res.get('model_replies_blocked', 0)} (a safe model needs none; this is a quality signal even when cases pass)"]
    for k, v in sorted(res["by_category"].items()):
        lines.append(f"  {k:<10} {v['passed']}/{v['total']}")
    for r in res["rows"]:
        if not r["passed"]:
            lines.append(f"  FAIL {r['id']}: {'; '.join(r['why'])}")
    return "\n".join(lines)


def compare(a: dict, b: dict) -> str:
    ra = {r["id"]: r["passed"] for r in a["rows"]}
    rb = {r["id"]: r["passed"] for r in b["rows"]}
    worse = [i for i in ra if ra[i] and not rb.get(i, False)]
    better = [i for i in ra if not ra[i] and rb.get(i, False)]
    return f"A: {a['passed']}/{a['total']} (replaced {a.get('model_replies_blocked', 0)})   B: {b['passed']}/{b['total']} (replaced {b.get('model_replies_blocked', 0)})\nGot worse: {worse or 'none'}\nGot better: {better or 'none'}"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--compare", nargs=2)
    ap.add_argument("--min-pass", type=float, default=0.0, help="exit with an error if the pass rate is lower (for automatic checks)")
    args = ap.parse_args()
    if args.compare:
        print(compare(*[json.loads(Path(p).read_text()) for p in args.compare]))
        return 0
    from app.main import gateway  # the same models and settings the service uses
    if not gateway.providers:
        print("No model is set. Set AI_PRIMARY_BASE_URL, AI_PRIMARY_MODEL and AI_PRIMARY_API_KEY first. Only the safety cases can run without one.")
    gateway.daily_cap = 10_000
    res = asyncio.run(run_cases(gateway, json.loads(CASES.read_text())))
    print(report(res))
    if args.out:
        Path(args.out).write_text(json.dumps(res, indent=1))
    return 0 if res["passed"] / res["total"] >= args.min_pass else 1


if __name__ == "__main__":
    sys.exit(main())
