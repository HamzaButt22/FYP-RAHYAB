"""Clean the public RIASEC and ICAR-SAPA datasets and make leak-free stratified splits (seed 42).

Inputs (git-ignored, never committed; public research data, no student data, A-02):
- data/raw/riasec/data.csv   OpenPsychometrics RIASEC (tab-separated, 48 items R1..C8 rated 1-5, age, gender)
- data/raw/icar/icar_sapa.csv ICAR items from SAPA (long format: "resp","item","id"; resp is 0/1)

Outputs in data/processed/ (git-ignored):
- riasec_{train,val,test}.csv   rid, age, gender, stratum, R1..C8 (only the columns the experiments need)
- icar_{train,val,test}.csv     id, item, resp (long format, one row per answered item)
- prepare_manifest.json         rows dropped at every step, split sizes, strata, SHA-256 of every output,
                                and the leak check (no respondent in two splits)

Cleaning steps (each logged with exact before/after counts):
RIASEC  1. rows with too few fields           2. any missing/zero/out-of-range item (valid: 1..5)
        3. straight-liners (zero variance over the 48 items)
        4. invalid ages (missing, < 10 or > 90)
        5. exact duplicate records (same 48 answers, age and gender; first kept) so a retake can never
           sit in train and test at once
ICAR    1. empty or malformed rows (wrong field count, blank item/id, non-integer id)
        2. non-binary responses (anything but 0 or 1)
        3. duplicate (id, item) answers: identical ones kept once, conflicting ones dropped
        4. respondents left with no valid answer ("empty rows" after pivoting to one row per person)
        then every item column of the pivoted matrix is checked to hold only 0/1 (missing = not shown).

Splits are 70/15/15, stratified, deterministic (random.Random(seed), strata and ids sorted first):
RIASEC by gender x age band x highest scale; ICAR by number of items answered x share correct.

Usage:  python tools/ml_experiments/prepare_data.py [--seed 42]
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import logging
import random
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW_RIASEC = ROOT / "data" / "raw" / "riasec" / "data.csv"
RAW_ICAR = ROOT / "data" / "raw" / "icar" / "icar_sapa.csv"
OUT = ROOT / "data" / "processed"
TYPES = "RIASEC"
ITEMS = [f"{t}{i}" for t in TYPES for i in range(1, 9)]
SPLITS = (("train", 0.70), ("val", 0.15), ("test", 0.15))
AGE_MIN, AGE_MAX = 10, 90
GENDER = {1: "male", 2: "female", 3: "other"}

log = logging.getLogger("prepare_data")


@dataclass
class StepLog:
    dataset: str
    unit: str
    steps: list[dict[str, object]] = field(default_factory=list)

    def record(
        self, step: str, before: int, after: int, unit: str | None = None
    ) -> None:
        u = unit or self.unit
        self.steps.append(
            {
                "step": step,
                "unit": u,
                "before": before,
                "after": after,
                "dropped": before - after,
            }
        )
        log.info(
            "%-6s | %-58s | %9d -> %9d | dropped %8d %s",
            self.dataset,
            step,
            before,
            after,
            before - after,
            u,
        )


@dataclass
class Respondent:
    rid: int  # line number in the raw file (the raw file has no id column)
    raw_items: list[str]
    raw_age: str
    raw_gender: str
    items: list[int] = field(default_factory=list)
    age: int = 0
    gender: int = 0


def _to_int(text: str) -> int | None:
    try:
        return int(text.strip())
    except ValueError:
        return None


def age_band(age: int) -> str:
    if age <= 12:
        return "10-12"
    if age <= 17:
        return "13-17"
    if age <= 24:
        return "18-24"
    return "25+"


def top_type(items: list[int]) -> str:
    means = [sum(items[k * 8 : k * 8 + 8]) for k in range(6)]
    return TYPES[
        means.index(max(means))
    ]  # ties -> first in RIASEC order (deterministic)


# ------------------------------------------------------------------------------------------------ RIASEC
def clean_riasec(path: Path, report: StepLog) -> list[Respondent]:
    with path.open(encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE)
        header = [h.strip() for h in next(reader)]
        col = {name: i for i, name in enumerate(header) if name}
        missing = [c for c in [*ITEMS, "age", "gender"] if c not in col]
        if missing:
            raise SystemExit(f"{path} lacks the columns {missing}")
        item_idx = [col[c] for c in ITEMS]
        need = max([*item_idx, col["age"], col["gender"]])
        total = 0
        rows: list[Respondent] = []
        for line_no, row in enumerate(reader, start=2):
            total += 1
            if len(row) <= need:
                continue
            rows.append(
                Respondent(
                    line_no,
                    [row[i] for i in item_idx],
                    row[col["age"]],
                    row[col["gender"]],
                )
            )
    report.record("1 read rows (drop rows with too few fields)", total, len(rows))

    before = len(rows)
    kept: list[Respondent] = []
    for r in rows:
        values = [_to_int(v) for v in r.raw_items]
        if all(v is not None and 1 <= v <= 5 for v in values):
            r.items = [v for v in values if v is not None]
            kept.append(r)
    rows = kept
    report.record("2 missing / zero / out-of-range item responses", before, len(rows))

    before = len(rows)
    rows = [r for r in rows if len(set(r.items)) > 1]
    report.record(
        "3 straight-liners (zero variance across 48 items)", before, len(rows)
    )

    before = len(rows)
    kept = []
    for r in rows:
        age = _to_int(r.raw_age)
        if age is not None and AGE_MIN <= age <= AGE_MAX:
            r.age = age
            r.gender = _to_int(r.raw_gender) or 0
            kept.append(r)
    rows = kept
    report.record(
        f"4 invalid ages (missing, < {AGE_MIN} or > {AGE_MAX})", before, len(rows)
    )

    before = len(rows)
    seen: set[tuple[int, ...]] = set()
    kept = []
    for r in rows:
        key = (*r.items, r.age, r.gender)
        if key not in seen:
            seen.add(key)
            kept.append(r)
    rows = kept
    report.record(
        "5 exact duplicate records (leak guard, first kept)", before, len(rows)
    )
    return rows


def riasec_stratum(r: Respondent) -> str:
    return f"{GENDER.get(r.gender, 'unknown')}|{age_band(r.age)}|{top_type(r.items)}"


# -------------------------------------------------------------------------------------------------- ICAR
def clean_icar(path: Path, report: StepLog) -> dict[int, dict[str, int]]:
    with path.open(encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.reader(f)
        header = [h.strip() for h in next(reader)]
        if not {"resp", "item", "id"} <= set(header):
            raise SystemExit(
                f"{path}: expected the columns resp, item, id; found {header}"
            )
        pos = {h: i for i, h in enumerate(header)}
        total = 0
        parsed: list[tuple[int, str, str]] = []
        for row in reader:
            total += 1
            if len(row) != len(header):
                continue
            item, pid = row[pos["item"]].strip(), _to_int(row[pos["id"]])
            if not item or pid is None:
                continue
            parsed.append((pid, item, row[pos["resp"]].strip()))
    report.record("1 empty or malformed rows", total, len(parsed), "responses")
    persons_seen = {pid for pid, _, _ in parsed}

    before = len(parsed)
    binary = [
        (pid, item, int(resp)) for pid, item, resp in parsed if resp in ("0", "1")
    ]
    report.record(
        "2 non-binary responses (valid: 0 or 1)", before, len(binary), "responses"
    )

    before = len(binary)
    grouped: dict[tuple[int, str], list[int]] = defaultdict(list)
    for pid, item, resp in binary:
        grouped[(pid, item)].append(resp)
    data: dict[int, dict[str, int]] = defaultdict(dict)
    for (pid, item), values in grouped.items():
        if (
            len(set(values)) == 1
        ):  # identical repeats -> one answer; conflicting repeats -> dropped
            data[pid][item] = values[0]
    report.record(
        "3 duplicate (id, item) answers (conflicts dropped)",
        before,
        sum(map(len, data.values())),
        "responses",
    )

    report.record(
        "4 respondents with no valid answer (empty rows)",
        len(persons_seen),
        len(data),
        "persons",
    )

    items = sorted({item for answers in data.values() for item in answers})
    for item in (
        items
    ):  # validate the binary item columns of the pivoted (person x item) matrix
        observed = {answers[item] for answers in data.values() if item in answers}
        if not observed <= {0, 1}:
            raise SystemExit(
                f"ICAR item {item} is not binary after cleaning: {sorted(observed)}"
            )
    log.info("ICAR   | %d items, all binary: %s", len(items), ", ".join(items))
    return dict(data)


def icar_stratum(answers: dict[str, int]) -> str:
    n = len(answers)
    n_bin = "1-4" if n <= 4 else "5-12" if n <= 12 else "13+"
    share = sum(answers.values()) / n
    return f"{n_bin}|q{min(4, int(share * 5))}"


# ------------------------------------------------------------------------------------------------ splits
def stratified_split(strata: dict[int, str], seed: int) -> dict[int, str]:
    """uid -> 'train' | 'val' | 'test'; deterministic for a given seed, every uid in exactly one split."""
    rng = random.Random(seed)
    by: dict[str, list[int]] = defaultdict(list)
    for uid, s in strata.items():
        by[s].append(uid)
    out: dict[int, str] = {}
    for s in sorted(by):
        ids = sorted(by[s])
        rng.shuffle(ids)
        n = len(ids)
        n_train = round(n * SPLITS[0][1])
        n_val = min(round(n * SPLITS[1][1]), n - n_train)
        for i, uid in enumerate(ids):
            out[uid] = (
                "train" if i < n_train else "val" if i < n_train + n_val else "test"
            )
    return out


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def write_riasec(
    rows: list[Respondent], split: dict[int, str]
) -> dict[str, dict[str, object]]:
    files: dict[str, dict[str, object]] = {}
    for name, _ in SPLITS:
        path = OUT / f"riasec_{name}.csv"
        part = [r for r in rows if split[r.rid] == name]
        with path.open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["rid", "age", "gender", "stratum", *ITEMS])
            for r in part:
                w.writerow([r.rid, r.age, r.gender, riasec_stratum(r), *r.items])
        files[path.name] = {"rows": len(part), "sha256": sha256(path)}
    return files


def write_icar(
    data: dict[int, dict[str, int]], split: dict[int, str]
) -> dict[str, dict[str, object]]:
    files: dict[str, dict[str, object]] = {}
    for name, _ in SPLITS:
        path = OUT / f"icar_{name}.csv"
        persons = sorted(pid for pid in data if split[pid] == name)
        n_resp = 0
        with path.open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["id", "item", "resp"])
            for pid in persons:
                for item in sorted(data[pid]):
                    w.writerow([pid, item, data[pid][item]])
                    n_resp += 1
        files[path.name] = {
            "persons": len(persons),
            "responses": n_resp,
            "sha256": sha256(path),
        }
    return files


def leak_check(split: dict[int, str]) -> dict[str, int]:
    groups = {
        name: {uid for uid, s in split.items() if s == name} for name, _ in SPLITS
    }
    overlaps = {
        f"{a}&{b}": len(groups[a] & groups[b])
        for i, (a, _) in enumerate(SPLITS)
        for b, _ in SPLITS[i + 1 :]
    }
    if any(overlaps.values()):
        raise SystemExit(f"leak: respondents in two splits {overlaps}")
    return overlaps


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        datefmt="%H:%M:%S",
    )
    for path in (RAW_RIASEC, RAW_ICAR):
        if not path.is_file():
            raise SystemExit(f"missing input {path}")
    OUT.mkdir(parents=True, exist_ok=True)

    riasec_log = StepLog("RIASEC", "rows")
    riasec = clean_riasec(RAW_RIASEC, riasec_log)
    r_strata = {r.rid: riasec_stratum(r) for r in riasec}
    r_split = stratified_split(r_strata, args.seed)
    r_files = write_riasec(riasec, r_split)

    icar_log = StepLog("ICAR", "responses")
    icar = clean_icar(RAW_ICAR, icar_log)
    i_strata = {pid: icar_stratum(answers) for pid, answers in icar.items()}
    i_split = stratified_split(
        i_strata, args.seed + 1
    )  # its own stream, so changing one dataset never moves the other
    i_files = write_icar(icar, i_split)

    item_counts: dict[str, int] = defaultdict(int)
    for answers in icar.values():
        for item in answers:
            item_counts[item] += 1

    manifest = {
        "seed": args.seed,
        "split_fractions": dict(SPLITS),
        "inputs": {
            str(RAW_RIASEC.relative_to(ROOT)): sha256(RAW_RIASEC),
            str(RAW_ICAR.relative_to(ROOT)): sha256(RAW_ICAR),
        },
        "riasec": {
            "steps": riasec_log.steps,
            "strata": len(set(r_strata.values())),
            "files": r_files,
            "leak_overlaps": leak_check(r_split),
        },
        "icar": {
            "steps": icar_log.steps,
            "strata": len(set(i_strata.values())),
            "files": i_files,
            "items": dict(sorted(item_counts.items())),
            "leak_overlaps": leak_check(i_split),
        },
    }
    (OUT / "prepare_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    for name, info in {**r_files, **i_files}.items():
        log.info(
            "wrote data/processed/%s %s",
            name,
            {k: v for k, v in info.items() if k != "sha256"},
        )
    log.info("leak check passed: no respondent appears in two splits (RIASEC and ICAR)")


if __name__ == "__main__":
    main()
