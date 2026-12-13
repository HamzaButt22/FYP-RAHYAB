"""Write the career pages' data (FR-61, screen S-16) to design/game/frameworks/careers.json.

Each career is an O*NET occupation that a path leads to (the `onet_codes` in each path's `riasec_source` in
streams.json, from path_occupations.json). The file keeps the O*NET title and description unchanged, adds
a plain Grade 6 name from career_names.json (what students see first), and the
career's two strongest interest types, and the Pakistani paths that lead to it (our addition). No US wages
or outlook. `pnpm streams` copies it into the app, which never calls O*NET (works offline, FR-65).

Data: O*NET 31.0 database CSV files "occupation_data.csv" and "career_interest_types.csv" (CC BY 4.0, see
tools/onet_profiles.py). The attribution below is O*NET's wording for modified use
(onetcenter.org/license_db.html, checked 6 Dec 2026); every career page shows it.

    python tools/careers.py --onet path/to/onet-31.0 --version 31.0
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from onet_profiles import FRAMEWORKS, RIASEC, read_csv

ATTRIBUTION = (
    "This page includes information from the O*NET {v} Database by the U.S. Department of Labor, Employment "
    "and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license. O*NET® is a trademark of "
    "USDOL/ETA. Rahyaab has modified all or some of this information. USDOL/ETA has not approved, endorsed, "
    "or tested these modifications."
)
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"


def build(
    streams: dict, occupations: list[dict[str, str]], interests: list[dict[str, str]], version: str
) -> dict:
    by_code = {row["O*NET-SOC Code"]: row for row in occupations}
    scores: dict[str, dict[str, float]] = {}
    for row in interests:
        if row["Scale ID"] == "OI" and row["Element Name"] in RIASEC:
            scores.setdefault(row["O*NET-SOC Code"], {})[RIASEC[row["Element Name"]]] = float(
                row["Data Value"]
            )
    paths: dict[str, list[str]] = {}
    for group in streams["by_class"].values():
        for path in group["paths"]:
            for code in path.get("riasec_source", {}).get("onet_codes", []):
                paths.setdefault(code, [])
                if path["id"] not in paths[code]:
                    paths[code].append(path["id"])
    names = json.loads((FRAMEWORKS / "career_names.json").read_text(encoding="utf-8"))
    unnamed = sorted(c for c in paths if c not in names)
    if unnamed:
        sys.exit(f"codes with no plain name in career_names.json: {unnamed}")
    missing = sorted(c for c in paths if c not in by_code)
    if missing:
        sys.exit(f"codes in streams.json that are not in occupation_data.csv: {missing}")
    careers = [
        {
            "code": code,
            "name": names[code],
            "title": by_code[code]["Title"],
            "description": by_code[code]["Description"],
            "types": sorted(scores.get(code, {}), key=lambda t: -scores[code][t])[:2],
            "paths": ids,
        }
        for code, ids in sorted(paths.items(), key=lambda kv: by_code[kv[0]]["Title"])
    ]
    return {
        "version": "1.0.0",
        "onet_version": version,
        "attribution": ATTRIBUTION.format(v=version),
        "license_url": LICENSE_URL,
        "careers": careers,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--onet", type=Path, required=True, help="folder with the two O*NET CSV files")
    ap.add_argument("--version", required=True, help="O*NET database version, e.g. 31.0")
    args = ap.parse_args()
    streams = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
    doc = build(
        streams,
        read_csv(args.onet / "occupation_data.csv"),
        read_csv(args.onet / "career_interest_types.csv"),
        args.version,
    )
    assert doc["careers"] and all(len(c["types"]) == 2 and c["paths"] for c in doc["careers"]), (
        "incomplete career"
    )
    out = FRAMEWORKS / "careers.json"
    out.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {out}: {len(doc['careers'])} careers")


if __name__ == "__main__":
    main()
