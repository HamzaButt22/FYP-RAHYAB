"""Check design/game/frameworks/stages.json (run in CI; exits 1 on any problem).

- Every area is built from real 11-12 paths and real 9-10 streams in streams.json.
- Every two areas have exactly one bridge; field ids are unique.
- Every topic has a level, and its courses exist in courses.json, are never university level (level 3) and
  never held at a university.
- No text names a degree, a university, an admission or a merit list (class 12 is the last stage).
"""

import json
import re
import sys
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRAMEWORKS = ROOT / "design" / "game" / "frameworks"
OUT_OF_SCOPE = re.compile(
    r"\b(universit\w*|degrees?|admissions?|merit|MBBS|BDS|MDCAT|ECAT|B\.?Tech|BS|BSc|bachelor\w*|entry tests?)\b", re.I
)


def words(doc: dict) -> list[str]:
    out = []
    for a in doc["areas"]:
        out += [a["name"], a["about"], *a["subjects"], *a["activities"]]
    for b in doc["bridges"]:
        out += [x for f in b["fields"] for x in (f["name"], f["about"])]
    return out + [t["name"] for t in doc["topics"]]


def problems(doc: dict, streams: dict, courses: dict) -> list[str]:
    bad: list[str] = []
    fields = {p["id"] for p in streams["by_class"]["11-12"]["paths"]}
    inter = {p["id"] for p in streams["by_class"]["9-10"]["paths"]}
    by_course = {c["id"]: c for c in courses["courses"]}
    topics = {t["id"] for t in doc["topics"]}
    areas = [a["id"] for a in doc["areas"]]
    for a in doc["areas"]:
        bad += [f"area {a['id']}: unknown member {m}" for m in a["members"] if m not in fields]
        bad += [f"area {a['id']}: unknown stream {s}" for s in a["streams"] if s not in inter]
        bad += [f"area {a['id']}: unknown topic {t}" for t in a["learn"] if t not in topics]
        if not a["members"] or not a["subjects"] or not a["activities"]:
            bad.append(f"area {a['id']}: needs members, subjects and activities")
    pairs = sorted(tuple(sorted(b["areas"])) for b in doc["bridges"])
    if pairs != sorted(tuple(sorted(p)) for p in combinations(areas, 2)):
        bad.append("bridges: every two areas need exactly one bridge")
    ids = [f["id"] for b in doc["bridges"] for f in b["fields"]]
    if len(ids) != len(set(ids)):
        bad.append("bridges: a field id is used twice")
    for b in doc["bridges"]:
        bad += [f"bridge {b['areas']}: unknown topic {t}" for t in b["learn"] if t not in topics]
    for t in doc["topics"]:
        if t["level"] not in {"beginner", "intermediate"}:
            bad.append(f"topic {t['id']}: level must be beginner or intermediate")
        for c in t["courses"]:
            if c not in by_course:
                bad.append(f"topic {t['id']}: unknown course {c}")
            elif by_course[c]["level"] > 2:
                bad.append(f"topic {t['id']}: {c} is a university-level course")
            elif by_course[c]["provider_type"] == "university" and by_course[c]["mode"] != "online":
                bad.append(f"topic {t['id']}: {c} is held at a university")
    bad += [f"out of scope: {w!r}" for w in words(doc) if OUT_OF_SCOPE.search(w)]
    return bad


def main() -> int:
    read = lambda name: json.loads((FRAMEWORKS / name).read_text(encoding="utf-8"))  # noqa: E731
    doc = read("stages.json")
    found = problems(doc, read("streams.json"), read("courses.json"))
    for p in found:
        print(p)
    if not found:
        print(f"stages.json {doc['version']}: {len(doc['areas'])} areas, {len(doc['topics'])} topics, no problems")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
