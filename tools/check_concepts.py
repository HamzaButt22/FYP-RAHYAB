"""Check the topic map and learning checks (RFC-0006 sections 4 and 7, FR-112, FR-114); run in CI, exits 1 on any problem.

concepts.json:
- every topic has a title, summary, source and at least one course; course, path and lab ids exist;
- `verification` is checked | reported; a checked topic has a source_url and SLO codes; a reported one has check_with;
- `last_verified` is at most 12 months old; every group has at least 5 topics.
checks/*.json (one pack per path group):
- every item names a known topic, a depth (remember | understand | apply), 3 options, an answer in range and a `why`;
- each topic in a pack has at least 2 items at every depth (no bar is shown under 2, TC-CHECK-02).
"""

from __future__ import annotations

import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRAMEWORKS = ROOT / "design" / "game" / "frameworks"
LAB_FILE = ROOT / "frontend" / "mobile" / "src" / "labs" / "engine" / "progression.ts"
DEPTHS = ("remember", "understand", "apply")
MAX_AGE_DAYS = 366
MIN_TOPICS = 5


def lab_ids() -> set[str]:
    block = re.search(r"export const LAB_IDS[^=]*=\s*\[(.*?)\]", LAB_FILE.read_text(encoding="utf-8"), re.S)
    return set(re.findall(r"'(\w+)'", block.group(1))) if block else set()


def topic_problems(doc: dict, path_ids: set[str], course_ids: set[str], labs: set[str], today: date) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for t in doc.get("topics", []):
        tid = t.get("id", "?")
        if tid in seen:
            out.append(f"{tid}: duplicate id")
        seen.add(tid)
        out += [f"{tid}: {k} is missing" for k in ("title", "summary", "source", "paths", "courses") if not t.get(k)]
        out += [f"{tid}: unknown path {p!r}" for p in t.get("paths", []) if p not in path_ids]
        out += [f"{tid}: unknown course {c!r}" for c in t.get("courses", []) if c not in course_ids]
        out += [f"{tid}: unknown lab {lab!r}" for lab in t.get("labs", []) if lab not in labs]
        level = t.get("verification")
        if level == "checked" and not (t.get("source_url") and t.get("slo")):
            out.append(f"{tid}: a checked topic needs source_url and slo codes")
        elif level == "reported" and not t.get("check_with"):
            out.append(f"{tid}: a reported topic needs check_with")
        elif level not in {"checked", "reported"}:
            out.append(f"{tid}: verification must be checked or reported")
        try:
            if (today - date.fromisoformat(t.get("last_verified", ""))).days > MAX_AGE_DAYS:
                out.append(f"{tid}: last_verified is more than 12 months old")
        except ValueError:
            out.append(f"{tid}: last_verified must be YYYY-MM-DD")
    for g in doc.get("groups", []):
        n = sum(1 for t in doc.get("topics", []) if set(t.get("paths", [])) & set(g.get("paths", [])))
        if n < MIN_TOPICS:
            out.append(f"group {g.get('id')}: {n} topics, needs at least {MIN_TOPICS}")
    return out


def check_problems(pack: dict, topic_ids: set[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    counts: dict[str, dict[str, int]] = {}
    for it in pack.get("items", []):
        iid = it.get("id", "?")
        if iid in seen:
            out.append(f"{iid}: duplicate id")
        seen.add(iid)
        if it.get("topic") not in topic_ids:
            out.append(f"{iid}: unknown topic {it.get('topic')!r}")
        if it.get("depth") not in DEPTHS:
            out.append(f"{iid}: depth must be one of {DEPTHS}")
        options = it.get("options", [])
        if len(options) != 3 or len(set(options)) != 3:
            out.append(f"{iid}: needs 3 different options")
        if not (isinstance(it.get("answer"), int) and 0 <= it["answer"] < len(options)):
            out.append(f"{iid}: answer must be an option index")
        if not it.get("question") or not it.get("why"):
            out.append(f"{iid}: question and why are required")
        counts.setdefault(it.get("topic", "?"), {}).setdefault(it.get("depth", "?"), 0)
        counts[it.get("topic", "?")][it.get("depth", "?")] += 1
    for topic, by_depth in counts.items():
        out += [f"{topic}: needs at least 2 {d} items" for d in DEPTHS if by_depth.get(d, 0) < 2]
    return out


def _self_test() -> None:
    today = date(2026, 12, 9)
    topic = {
        "id": "t", "title": "T", "summary": "S", "source": "NCP", "source_url": "https://x.pk/a.pdf",
        "slo": ["P-11-B-01"], "paths": ["a"], "courses": ["c"], "labs": ["solar"],
        "verification": "checked", "last_verified": "2026-12-09",
    }
    doc = {"groups": [{"id": "g", "paths": ["a"]}], "topics": [topic | {"id": f"t{i}"} for i in range(5)]}
    assert topic_problems(doc, {"a"}, {"c"}, {"solar"}, today) == []
    bad = {"groups": [{"id": "g", "paths": ["a"]}], "topics": [topic | {"courses": [], "labs": ["x"], "slo": []}]}
    found = " ".join(topic_problems(bad, {"a"}, {"c"}, {"solar"}, today))
    for word in ("courses is missing", "unknown lab", "slo codes", "at least 5"):
        assert word in found, word
    item = {"id": "i", "topic": "t", "depth": "remember", "question": "Q", "options": ["a", "b", "c"], "answer": 1, "why": "W"}
    pack = {"items": [item | {"id": f"{d}{n}", "depth": d} for d in DEPTHS for n in range(2)]}
    assert check_problems(pack, {"t"}) == []
    short = " ".join(check_problems({"items": [item, item | {"id": "j", "answer": 3, "options": ["a", "a", "b"]}]}, {"t"}))
    for word in ("3 different options", "option index", "at least 2 understand"):
        assert word in short, word


def main() -> int:
    _self_test()
    streams = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
    path_ids = {p["id"] for g in streams["by_class"].values() for p in g["paths"] + g.get("library_paths", [])}
    course_ids = {c["id"] for c in json.loads((FRAMEWORKS / "courses.json").read_text(encoding="utf-8"))["courses"]}
    doc = json.loads((FRAMEWORKS / "concepts.json").read_text(encoding="utf-8"))
    found = topic_problems(doc, path_ids, course_ids, lab_ids(), date.today())
    topic_ids = {t["id"] for t in doc["topics"]}
    packs = sorted((FRAMEWORKS / "checks").glob("*.json"))
    items = 0
    for p in packs:
        pack = json.loads(p.read_text(encoding="utf-8"))
        items += len(pack.get("items", []))
        found += [f"{p.name}: {x}" for x in check_problems(pack, topic_ids)]
    if found:
        print("\n".join(found))
        return 1
    print(f"concepts.json: {len(topic_ids)} topics; {len(packs)} check packs, {items} items; 0 problems")
    return 0


if __name__ == "__main__":
    sys.exit(main())
