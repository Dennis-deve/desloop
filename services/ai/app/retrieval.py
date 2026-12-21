"""Lesson knowledge for the mentor: finds the few passages of YOUR lessons that best match a question.

Plain keyword scoring (BM25), no model and no key needed, so it is fast, free and predictable. The API sends the lesson text here
whenever lessons change. Passages come only from lessons your staff approved, so they are trusted; a learner's text is never added.
"""
import math
import re
from dataclasses import dataclass, field

_WORD = re.compile(r"[a-z0-9']+")
_STOP = set("a an the and or but if of to in on at for with is are was were be been it its this that these those i you he she we they my your our me do does did how what why when where which can could should would will not no yes as by from so than then there here about into over under".split())
MAX_DOCS = 500
MAX_CHARS = 4000


def tokens(text: str) -> list[str]:
    return [w for w in _WORD.findall(text.lower()) if w not in _STOP and len(w) > 1]


@dataclass
class Doc:
    id: str
    title: str
    text: str
    toks: list[str] = field(default_factory=list)


@dataclass
class KnowledgeBase:
    docs: list[Doc] = field(default_factory=list)
    _df: dict[str, int] = field(default_factory=dict)
    _avg: float = 1.0

    def replace(self, items: list[dict]) -> int:
        docs = []
        for it in items[:MAX_DOCS]:
            text = str(it.get("text", ""))[:MAX_CHARS]
            title = str(it.get("title", ""))[:120]
            docs.append(Doc(str(it["id"])[:80], title, text, tokens(f"{title} {title} {text}")))
        df: dict[str, int] = {}
        for d in docs:
            for t in set(d.toks):
                df[t] = df.get(t, 0) + 1
        self.docs, self._df = docs, df
        self._avg = (sum(len(d.toks) for d in docs) / len(docs)) if docs else 1.0
        return len(docs)

    def search(self, query: str, k: int = 3, min_score: float = 1.0) -> list[tuple[Doc, float]]:
        q = tokens(query)
        if not q or not self.docs:
            return []
        n = len(self.docs)
        out = []
        for d in self.docs:
            if not d.toks:
                continue
            tf: dict[str, int] = {}
            for t in d.toks:
                tf[t] = tf.get(t, 0) + 1
            s = 0.0
            for t in set(q):
                if t not in tf:
                    continue
                idf = math.log(1 + (n - self._df[t] + 0.5) / (self._df[t] + 0.5))
                s += idf * (tf[t] * 2.2) / (tf[t] + 1.2 * (0.25 + 0.75 * len(d.toks) / self._avg))
            if s >= min_score:
                out.append((d, s))
        out.sort(key=lambda x: -x[1])
        return out[:k]

    def coverage(self, query: str) -> float:
        """Share of the question's meaningful words found in the best-matching lesson (0 to 1). High means the lessons clearly cover it."""
        hits = self.search(query, 1, min_score=0.01)
        q = set(tokens(query))
        if not hits or not q:
            return 0.0
        return len(q & set(hits[0][0].toks)) / len(q)

    def notes_for(self, query: str, k: int = 3) -> tuple[str, list[str]]:
        hits = self.search(query, k)
        if not hits:
            return "", []
        text = "\n\n".join(f"[{d.title}] {d.text[:700]}" for d, _ in hits)
        return text, [d.title for d, _ in hits]
