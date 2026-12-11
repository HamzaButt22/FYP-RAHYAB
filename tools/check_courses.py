"""Check design/game/frameworks/courses.json (RFC-0006, FR-109) for honesty rules; run in CI, exits 1 on any problem.

- Every course links to path ids that exist in streams.json.
- `verification` is primary | reported | unverified; primary and reported need `source` and `source_url`;
  reported and unverified need `check_with` (who the app tells the student to ask).
- `last_verified` is at most 12 months old (NFR-03), so the list is re-checked at least once a year.
- A paid or unknown-cost course says what is known about the fee (`cost_note`); a physical course names its cities.
- Profile tags: types (1-3 RIASEC letters), level 1-3, style, certificate, and `after` ids that exist.
- Links are https with no tracking or referral parameters (ADR-0007); page ids such as ?p=98 are fine.
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
FRAMEWORKS = ROOT / "design" / "game" / "frameworks"
LEVELS = {"primary", "reported", "unverified"}
CHOICES = {
    "provider_type": {"government", "university", "ngo", "nonprofit", "company"},
    "start": {"now", "later"},
    "cost": {"free", "free_learn_paid_certificate", "paid", "unknown"},
    "mode": {"online", "physical", "both"},
    "for": {"everyone", "girls"},
    "style": {"self_paced", "team", "classroom"},
    "level": {1, 2, 3},
}
REQUIRED = ("id", "title", "provider", "summary", "url", "paths", "language", "last_verified")
MAX_AGE_DAYS = 366
TRACKING = ("utm_", "ref", "aff", "fbclid", "gclid", "source", "campaign")


def problems(courses: list[dict], path_ids: set[str], today: date) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for c in courses:
        cid = c.get("id", "?")
        if cid in seen:
            out.append(f"{cid}: duplicate id")
        seen.add(cid)
        out += [f"{cid}: {k} is missing" for k in REQUIRED if not c.get(k)]
        out += [f"{cid}: {k} must be one of {sorted(v)}" for k, v in CHOICES.items() if c.get(k) not in v]
        out += [f"{cid}: unknown path {p!r}" for p in c.get("paths", []) if p not in path_ids]
        url = urlparse(c.get("url", ""))
        if url.scheme != "https" or any(k.lower().startswith(TRACKING) for k in parse_qs(url.query)):
            out.append(f"{cid}: url must be https with no tracking or referral parameters")
        level = c.get("verification")
        if level not in LEVELS:
            out.append(f"{cid}: verification must be one of {sorted(LEVELS)}")
        elif level != "unverified" and not (c.get("source") and c.get("source_url")):
            out.append(f"{cid}: a {level} course needs source and source_url")
        if level in {"reported", "unverified"} and not c.get("check_with"):
            out.append(f"{cid}: a {level} course needs check_with")
        try:
            if (today - date.fromisoformat(c.get("last_verified", ""))).days > MAX_AGE_DAYS:
                out.append(f"{cid}: last_verified is more than 12 months old; check the provider again")
        except ValueError:
            out.append(f"{cid}: last_verified must be YYYY-MM-DD")
        if c.get("cost") in {"paid", "unknown"} and not c.get("cost_note"):
            out.append(f"{cid}: a paid or unknown-cost course needs cost_note")
        if c.get("mode") in {"physical", "both"} and not c.get("cities"):
            out.append(f"{cid}: a physical course needs cities (or ['Many cities'])")
        # Profile tags for the personal ranking (RFC-0006 section 2).
        types = c.get("types", [])
        if not (1 <= len(types) <= 3 and len(set(types)) == len(types) and set(types) <= set("RIASEC")):
            out.append(f"{cid}: types needs 1 to 3 different letters from RIASEC")
        if not isinstance(c.get("certificate"), bool):
            out.append(f"{cid}: certificate must be true or false")
    ids = {c.get("id") for c in courses}
    for c in courses:
        out += [
            f"{c.get('id')}: after names unknown course {a!r}"
            for a in c.get("after", [])
            if a not in ids - {c.get("id")}
        ]
    return out


def _self_test() -> None:
    good = {
        "id": "x",
        "title": "X",
        "provider": "P",
        "summary": "S",
        "url": "https://p.org/x",
        "paths": ["a"],
        "language": ["en"],
        "last_verified": "2026-12-09",
        "provider_type": "nonprofit",
        "start": "now",
        "cost": "free",
        "mode": "online",
        "for": "everyone",
        "verification": "primary",
        "source": "P",
        "source_url": "https://p.org/faq",
        "style": "self_paced",
        "level": 1,
        "types": ["I", "C"],
        "certificate": False,
    }
    today = date(2026, 12, 9)
    assert problems([good], {"a"}, today) == []
    bad = good | {
        "url": "https://p.org/x?ref=rahyaab",
        "paths": ["nope"],
        "cost": "paid",
        "last_verified": "2025-01-01",
    }
    found = " ".join(problems([bad], {"a"}, today))
    for word in ("tracking", "unknown path", "cost_note", "12 months"):
        assert word in found, word
    assert problems([good | {"url": "https://p.org/?p=98"}], {"a"}, today) == []
    tags = " ".join(problems([good | {"types": ["X"], "level": 4, "after": ["x"]}], {"a"}, today))
    for word in ("RIASEC", "level", "unknown course"):
        assert word in tags, word
    assert "check_with" in " ".join(problems([good | {"verification": "reported"}], {"a"}, today))


def main() -> int:
    _self_test()
    streams = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
    path_ids = {
        p["id"] for g in streams["by_class"].values() for p in g["paths"] + g.get("library_paths", [])
    }
    courses = json.loads((FRAMEWORKS / "courses.json").read_text(encoding="utf-8"))["courses"]
    found = problems(courses, path_ids, date.today())
    if found:
        print("\n".join(found))
        return 1
    print(f"courses.json: {len(courses)} courses, 0 problems")
    return 0


if __name__ == "__main__":
    sys.exit(main())
