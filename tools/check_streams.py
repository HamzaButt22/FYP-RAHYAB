"""Check design/game/frameworks/streams.json for honesty rules (run in CI; exits 1 on any problem).

- Every gate and every route entry has `verification` (primary | reported | unverified) and `last_verified`.
- A gate marked primary or reported has a `source_url` and a `source`.
- Every path has an occupation list in path_occupations.json (so its profile can be derived from O*NET).
- Every RIASEC profile has the six letters with values in [0, 1].
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRAMEWORKS = ROOT / "design" / "game" / "frameworks"
LEVELS = {"primary", "reported", "unverified"}


def main() -> int:
    streams = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
    occupations = json.loads((FRAMEWORKS / "path_occupations.json").read_text(encoding="utf-8"))["paths"]
    problems: list[str] = []

    for gate in streams["gates"]:
        gid = gate.get("id", "?")
        if gate.get("verification") not in LEVELS:
            problems.append(f"gate {gid}: verification must be one of {sorted(LEVELS)}")
        elif gate["verification"] != "unverified" and not (gate.get("source_url") and gate.get("source")):
            problems.append(f"gate {gid}: a {gate['verification']} gate needs source and source_url")
        if "last_verified" not in gate:
            problems.append(f"gate {gid}: last_verified is missing")
        if gate.get("verification") == "unverified" and gate.get("last_verified") and not gate.get("check_with"):
            problems.append(f"gate {gid}: an unverified gate needs check_with (who the app tells students to ask)")

    # Entry tests (test_info): each name a path lists is explained once, with the same honesty rules.
    tests = streams.get("test_info", {}).get("items", {})
    for name, info in tests.items():
        if info.get("verification") not in LEVELS or not info.get("last_verified"):
            problems.append(f"test {name}: needs verification and last_verified")
        elif info["verification"] == "unverified" and not info.get("check_with"):
            problems.append(f"test {name}: an unverified test needs check_with")
        elif info["verification"] != "unverified" and not (info.get("source_url") and info.get("source_name")):
            problems.append(f"test {name}: a {info['verification']} test needs source_name and source_url")
    for group in streams["by_class"].values():
        for path in group["paths"] + group.get("library_paths", []):
            for name in path.get("tests", []):
                if name not in tests:
                    problems.append(f"path {path['id']}: test {name!r} has no test_info entry")

    for item in streams["routes"]["items"]:
        entries = list(item.get("by_board", {}).items()) or [(item.get("id", "?"), item)]
        for name, entry in entries:
            if entry.get("verification") not in LEVELS:
                problems.append(f"route {item.get('id')} / {name}: verification is missing or invalid")
            elif entry["verification"] != "unverified" and not (entry.get("source_url") and entry.get("source")):
                problems.append(f"route {item.get('id')} / {name}: a {entry['verification']} rule needs source and source_url")

    for group in streams["by_class"].values():
        # library_paths (such as O Level) are shown in Explore only: never scored, so no RIASEC profile.
        for path in group["paths"] + group.get("library_paths", []):
            pid = path["id"]
            if path in group["paths"]:
                profile = path.get("riasec", {})
                if set(profile) != set("RIASEC") or not all(0.0 <= v <= 1.0 for v in profile.values()):
                    problems.append(f"path {pid}: riasec needs R, I, A, S, E, C in [0, 1]")
                if pid not in occupations:
                    problems.append(f"path {pid}: no occupation list in path_occupations.json")
            # Stream library facts (FR-60): every fact shown to students needs a source and a check date.
            boards = {"FBISE", "PUNJAB", "SINDH", "KPK", "BALOCHISTAN", "AJK", "CAMBRIDGE", "OTHER"}
            for board, entry in (path.get("subjects_by_board") or {}).items():
                if board not in boards:
                    problems.append(f"path {pid}: subjects_by_board has an unknown board {board!r}")
                if not entry.get("subjects") or not entry.get("source_url") or not entry.get("last_verified"):
                    problems.append(f"path {pid}: subjects for {board} need subjects, source_url and last_verified")
            cost = path.get("cost_estimate")
            if cost is not None:
                ok_range = isinstance(cost.get("min_pkr"), int) and isinstance(cost.get("max_pkr"), int)
                if not ok_range or cost["min_pkr"] > cost["max_pkr"] or cost.get("per") not in {"year", "programme"}:
                    problems.append(f"path {pid}: cost_estimate needs min_pkr <= max_pkr (whole PKR) and per year/programme")
                if not cost.get("source_url") or not cost.get("last_verified"):
                    problems.append(f"path {pid}: cost_estimate needs source_url and last_verified")

    counts = {level: 0 for level in LEVELS}
    for gate in streams["gates"]:
        counts[gate.get("verification", "unverified")] = counts.get(gate.get("verification", "unverified"), 0) + 1
    print(f"gates: {counts}")
    if problems:
        print("\n".join(problems))
        return 1
    print("streams.json: 0 problems")
    return 0


if __name__ == "__main__":
    sys.exit(main())
