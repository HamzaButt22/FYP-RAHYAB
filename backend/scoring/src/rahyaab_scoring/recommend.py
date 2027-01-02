"""Top-3 recommendation (M3, FR-46, FR-51, FR-53, FR-56): rank, band, explain, add Plan B and doors.

Pipeline for one student. Each class ranks its own decision (FR-50): class 8 a Matric group (mode `matric`),
class 9-10 an Intermediate stream (`inter`), class 11-12 a university field, professional or technical route
(`university`); the paths are streams.json by_class. The current-group fit check (FR-99) comes separately.
The API calls it through stages.py, which decides which of these lists each class is shown; the ranking itself
is always this function.
1. Interest scores from the forced choices (interests.py, provisional) and ability scores when measured
   (abilities.py, provisional: the caller scores the puzzles and passes theta per family; None = unmeasured).
2. Evidence check (FR-51, FR-52): fewer than WEEKS_FOR_RESULTS completed weeks -> InsufficientEvidence
   ("too_few_weeks"), as the app keeps the paths locked until then. Too little play -> InsufficientEvidence,
   never a guessed ranking. Besides
   coverage, the answers must show a clear pattern: differentiation >= RANK_MIN_DIFFERENTIATION and, when
   pairs were repeated, repeated-pair agreement >= RANK_MIN_AGREEMENT. After the extra week
   (weeks_played >= 5) the result always opens, with low confidence and every band "worth_a_look".
3. Congruence fit for every path of the class (congruence.py), the top 3 in order.
4. Per card: fit band, 2-3 reason codes from the contributions, doors from the rules engine, Plan B.
   A low-confidence result never shows "strong" (the band is capped at "good").
5. Confidence (scoring.json confidence.interim_rules): high needs the pilot's stability delta, so before
   the pilot it is at most "medium". With the interim counting scorer, "medium" needs coverage >= 80%,
   differentiation >= MEDIUM_MIN_DIFFERENTIATION and agreement >= MEDIUM_MIN_AGREEMENT; anything else is
   "low". The interim scorer's SE is not used for confidence: its delta-method SE grows when a student
   answers a type the same way every time, so a clear student looked unsure and a random one looked sure
   (persona simulation, 18 Nov 2026). The SE rule returns with the Thurstonian IRT scorer.
6. input_hash: sha256 of the canonical inputs and every model version, so the same inputs always give the
   same stored result (RFC-0003, V7).
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from rahyaab_scoring import abilities, congruence, fitcheck, interests, rules
from rahyaab_scoring.congruence import RIASEC

M3_ID = "m3-congruence-2026.11.1"  # .1: evidence and confidence rules corrected (migration 0010)
SUPPORTED_GRADES = {8: "8", 9: "9-10", 10: "9-10", 11: "11-12", 12: "11-12"}
# The API's ClassMode (FR-50). Results are append-only (ADR-0005), so results saved before 6 Dec 2026 keep
# the old label: `matric` on those is class 9-10 (class 8 had no recommender then).
MODE_FOR = {"8": "matric", "9-10": "inter", "11-12": "university"}
# Provisional cut-offs from the persona simulation of 18 Nov 2026 (scoring.json confidence.interim_rules):
# random tapping passes the ranking check about 11% of the time and is "medium" about 1% of the time;
# consistent players pass about 99%. Re-checked in V1 and set on the pilot.
RANK_MIN_DIFFERENTIATION = 0.5
RANK_MIN_AGREEMENT = 0.6
MEDIUM_MIN_DIFFERENTIATION = 0.55
MEDIUM_MIN_AGREEMENT = 0.7
BAND_ORDER = ("worth_a_look", "good", "strong")
WEEKS_FOR_RESULTS = 4  # FR-52: the paths open after week 4 (the app's weekLoop.ts WEEKS_FOR_RESULTS)
ABILITY_REASON_MIN = 0.5  # "your task results support it" only at or above an average ability term
GOOD_MARKS = 0.6  # a "your marks support it" reason needs the path's subjects to average 60% or more


class InsufficientEvidence(Exception):
    """Not enough play to rank paths honestly (FR-51)."""

    def __init__(self, reason: str, coverage: float) -> None:
        super().__init__(reason)
        self.reason = reason
        self.coverage = coverage


class NotSupported(Exception):
    """A class outside 8-12 (the join rules keep them out, FR-04)."""


@dataclass(frozen=True)
class Context:
    grade: int
    board: str | None = None
    current_group: str | None = None
    weeks_played: int = 0
    marks: Mapping[str, float] | None = None
    situation: str | None = None  # "My situation" (FR-104), a choice from streams.json situations


@dataclass(frozen=True)
class Result:
    mode: str
    ranked: list[dict[str, Any]]
    confidence: str
    provisional: bool
    features: dict[str, Any]
    contributions: dict[str, dict[str, float]]
    rules_applied: list[str]
    model_versions: dict[str, str]
    input_hash: str
    is_differentiated: bool
    extras: dict[str, Any] = field(default_factory=dict)


def fit_band(fit: float, bands: Mapping[str, float]) -> str:
    if fit >= bands["strong"]:
        return "strong"
    if fit >= bands["good"]:
        return "good"
    return "worth_a_look"


def _evidence_problem(s: interests.InterestScores) -> str | None:
    if s.coverage < 0.8:
        return "low_coverage"
    if sum(1 for t in RIASEC if s.se[t] > 0.6) >= 3:
        return "uncertain_interests"
    return None


def _pattern_problem(s: interests.InterestScores, differentiation: float) -> str | None:
    """No ranking before the extra week unless the answers show a clear, consistent pattern."""
    if s.agreement is not None and s.agreement < RANK_MIN_AGREEMENT:
        return "inconsistent_choices"
    if differentiation < RANK_MIN_DIFFERENTIATION:
        return "no_clear_pattern"
    return None


def _confidence(s: interests.InterestScores, differentiation: float) -> str:
    # "high" needs the stability delta set on the pilot (scoring.json confidence.delta). Until then, and
    # always with the provisional scorer, the honest ceiling is "medium".
    if (
        s.coverage >= 0.8
        and differentiation >= MEDIUM_MIN_DIFFERENTIATION
        and s.agreement is not None
        and s.agreement >= MEDIUM_MIN_AGREEMENT
    ):
        return "medium"
    return "low"


def _capped(band: str, confidence: str, thin_evidence: bool) -> str:
    """An extra-week result on thin evidence is only "worth a look"; low confidence never says "strong"."""
    if thin_evidence:
        return "worth_a_look"
    if confidence == "low":
        return min(band, "good", key=BAND_ORDER.index)
    return band


def _reasons(
    student: Mapping[str, float],
    path_profile: Mapping[str, float],
    contributions: Mapping[str, float],
    doors: Sequence[rules.Door],
    strong_families: Sequence[str] = (),
    good_marks: bool = False,
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    top_student = sorted(RIASEC, key=lambda t: (-student[t], RIASEC.index(t)))[:3]
    shared = [t for t in top_student if path_profile[t] >= 0.5]
    if "interest" in contributions and shared:
        out.append({"code": "interest_match", "types": shared[:2]})
    if "ability" in contributions:
        # Undo the renormalised weight to get the path's ability term, Phi(theta) in [0, 1]. Only an at least
        # average result is a reason "for" the path; weak puzzle results lower the fit but never claim support.
        total_w = sum(congruence.WEIGHTS[k] for k in contributions)
        if contributions["ability"] * total_w / congruence.WEIGHTS["ability"] >= ABILITY_REASON_MIN:
            out.append({"code": "ability_support", "families": list(strong_families)})
    if "marks" in contributions and good_marks:
        out.append({"code": "marks_support"})
    open_doors = [d.to for d in doors if d.state == "open"]
    if open_doors:
        out.append({"code": "keeps_doors_open", "doors": open_doors})
    if len(out) < 2:
        strongest = max(RIASEC, key=lambda t: path_profile[t])
        out.append({"code": "path_strength", "types": [strongest]})
    return out[:3]


# Health paths and the Plan B routes that suit them (FR-46, EDGE_CASES "Alternative route to the same field").
# A DAE or B.Tech is an engineering route: never the Plan B of a medical or allied health path, nor of any
# path for a student already in FSc Pre-Medical or an allied health stream (frontend scorer.ts mirrors this).
HEALTH_PLAN_B: Mapping[str, tuple[str, ...]] = {
    "pre_medical": ("nursing_diploma_early", "general_science", "a_level_medical"),
    "a_level_medical": ("pre_medical", "nursing_diploma_early", "general_science"),
    "nursing_diploma_early": ("pre_medical", "general_science"),
    "medicine": ("nursing_allied", "pharmacy", "natural_sciences"),
    "nursing_allied": ("medicine", "pharmacy", "natural_sciences"),
    "pharmacy": ("nursing_allied", "medicine", "natural_sciences"),
}
HEALTH_GROUPS = frozenset({"pre_medical", "a_level_medical", "nursing_diploma_early", "matric_tech_health"})
ENGINEERING_ROUTES = frozenset({"dae", "engineering_technology"})


def _plan_b(
    path_id: str,
    top_ids: Sequence[str],
    ranked_all: Sequence[str],
    profiles: Mapping[str, Mapping[str, float]],
    current_group: str | None = None,
) -> list[str]:
    health = path_id in HEALTH_PLAN_B or current_group in HEALTH_GROUPS
    allowed = [p for p in ranked_all if p != path_id and not (health and p in ENGINEERING_ROUTES)]
    others = [p for p in allowed if p not in top_ids] or allowed or [p for p in ranked_all if p != path_id]
    preferred = [p for p in others if p in HEALTH_PLAN_B.get(path_id, ())]
    if preferred:
        others = preferred
    base = [profiles[path_id][t] for t in RIASEC]

    def similarity(pid: str) -> float:
        r = congruence.pearson(base, [profiles[pid][t] for t in RIASEC])
        return -2.0 if r is None else r

    best = max(others, key=lambda pid: (similarity(pid), -ranked_all.index(pid)))
    return [best]


def _strong(theta_ability: Mapping[str, float | None], families: Sequence[str]) -> list[str]:
    """The path's families at or above an average result (theta >= 0 on the Rasch scale).

    When the reason's threshold is met (mean Phi(theta) >= 0.5) at least one family is here, so the reason
    always names one."""
    return [f for f in families if (v := theta_ability.get(f)) is not None and v >= 0]


def _current(
    context: Context,
    streams: Mapping[str, Any],
    theta: Mapping[str, float],
    theta_ability: Mapping[str, float | None],
    subjects: Any,
    min_diff: float,
) -> congruence.Fit | None:
    """The fit of the student's current Matric group or Intermediate stream, on its own profile (FR-99)."""
    level = fitcheck.CURRENT_LEVEL.get(context.grade)
    path = (
        next((p for p in streams["by_class"][level]["paths"] if p["id"] == context.current_group), None)
        if level
        else None
    )
    if path is None:
        return None
    return congruence.path_fit(
        path["id"],
        theta,
        path["riasec"],
        theta_ability,
        path.get("abilities", []),
        context.marks,
        subjects(path),
        min_diff,
    )


def input_hash(payload: Mapping[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def recommend(
    choices: Sequence[interests.Choice],
    context: Context,
    streams: Mapping[str, Any],
    scoring: Mapping[str, Any],
    theta_ability: Mapping[str, float | None] | None = None,
    ratings: Sequence[interests.Rating] | None = None,
    pool: Sequence[Mapping[str, Any]] | None = None,
    show: Collection[str] | None = None,
    limit: int = 3,
) -> Result:
    """Rank the class's paths for one student.

    `ratings` are the student's reaction taps. With them, interests come from the calibrated M1 scorer
    (TIRT-MAP, m1_item_params.json) when its parameter file is shipped and the estimate is ready (enough
    choices plus taps, all six types seen); otherwise, and without taps, from m1-counts (TC-SCORE-28).

    For stages.py: `pool` ranks exactly these paths instead of the class's own (no group fit check then);
    `show` limits the cards, never the ranking, to these ids; `limit` is how many cards to return. Left out,
    the result and its hash are the same as before these parameters existed.
    """
    group = SUPPORTED_GRADES.get(context.grade)
    if group is None:
        raise NotSupported(f"class {context.grade} is not supported yet")
    # An O Level student (class 8-10) chooses A Level subjects next, not a Matric group or an FSc stream.
    o_level = group != "11-12" and (context.situation == "o_a_level" or context.current_group == "o_level")
    if o_level:
        group = "9-10"
    paths = (
        list(pool)
        if pool is not None
        else [
            p
            for p in streams["by_class"][group]["paths"]
            if rules.offered_on(p, context.board) and rules.for_o_level_student(p, o_level)
        ]
    )
    theta_ability = dict(theta_ability or {})
    scores = interests.score(choices)
    irt_id = interests.MODEL_ID
    interest_model: dict[str, Any] | None = None
    taps = interests.valid_ratings(ratings or ())
    if taps:
        estimate = interests.estimate_auto(choices, taps)
        if estimate.estimator != "counts" and estimate.ready:
            scores, irt_id = estimate.scores, estimate.model_id
            interest_model = {"id": irt_id, "estimator": estimate.estimator, "taps": len(taps)}
    provisional = interests.is_provisional(irt_id)

    differentiation = congruence.differentiation(scores.theta)
    problem = _evidence_problem(scores) or _pattern_problem(scores, differentiation)
    after_extra_week = context.weeks_played >= 5
    if context.weeks_played < WEEKS_FOR_RESULTS:
        # FR-52: never a ranking before week 4, however clear the answers so far (a stalled student's
        # teacher and family would otherwise see paths the student's own app still keeps locked).
        raise InsufficientEvidence("too_few_weeks", scores.coverage)
    if problem and not after_extra_week:
        raise InsufficientEvidence(problem, scores.coverage)

    m3 = scoring["m3_recommender"]
    min_diff = float(m3["congruence"]["min_differentiation"]["value"])
    marks_subjects = m3["congruence"].get("marks_subjects", {})

    def subjects(p: Mapping[str, Any]) -> list[str]:
        found = p.get("subjects") or marks_subjects.get(p["id"], [])
        return [x for x in found if isinstance(x, str)]

    differentiated = differentiation >= min_diff
    fits = [
        congruence.path_fit(
            p["id"],
            scores.theta,
            p["riasec"],
            theta_ability,
            p.get("abilities", []),
            context.marks,
            subjects(p),
            min_diff,
        )
        for p in paths
    ]
    no_evidence = all(not f.contributions for f in fits)
    if no_evidence and not after_extra_week:
        raise InsufficientEvidence("no_clear_pattern", scores.coverage)

    # AUDIT-1-007: with no interests, abilities or marks every fit is 0, so keep streams.json's own order
    # (a fixed, reviewed order) rather than ranking by id; confidence is low and every band "worth_a_look".
    ordered = fits if no_evidence else congruence.rank(fits, top=len(fits))
    shown = ordered if show is None else [f for f in ordered if f.path_id in show]
    top = shown[:limit]
    profiles = {p["id"]: p["riasec"] for p in paths}
    by_id = {p["id"]: p for p in paths}
    door_rules = rules.all_doors([f.path_id for f in top], streams, context.current_group)
    student_phi = dict(zip(RIASEC, congruence.student_profile(scores.theta), strict=True))
    bands = m3["fit_bands"]
    # Plan B comes from what may be shown too, so a path the student cannot enter is never the Plan B.
    ranked_ids = [f.path_id for f in (shown if len(shown) > 1 else ordered)]
    confidence = "low" if (problem or not differentiated) else _confidence(scores, differentiation)
    thin_evidence = bool(problem) or not differentiated

    cards: list[dict[str, Any]] = []
    for f in top:
        doors = door_rules[f.path_id].doors
        cards.append(
            {
                "stream_id": f.path_id,
                "fit": round(f.fit, 4),
                "fit_band": _capped(fit_band(f.fit, bands), confidence, thin_evidence),
                "reasons": _reasons(
                    student_phi,
                    profiles[f.path_id],
                    f.contributions,
                    doors,
                    _strong(theta_ability, by_id[f.path_id].get("abilities", [])),
                    (congruence.marks_support(context.marks, subjects(by_id[f.path_id])) or 0.0)
                    >= GOOD_MARKS,
                ),
                "doors": [d.as_json() for d in doors],
                "plan_b": _plan_b(
                    f.path_id, [x.path_id for x in top], ranked_ids, profiles, context.current_group
                )
                if len(ranked_ids) > 1
                else [],
            }
        )

    current_fit = (
        None
        if o_level or pool is not None
        else fitcheck.check(
            context.grade,
            context.current_group,
            context.board,
            ordered,
            _current(context, streams, scores.theta, theta_ability, subjects, min_diff),
            confidence,
            thin_evidence,
            streams,
            scoring,
        )
    )

    versions = {"irt": irt_id, "m3": M3_ID, "rules": f"streams-{streams['version']}"}
    measured = {k: round(v, 4) for k, v in sorted(theta_ability.items()) if v is not None}
    if measured:
        versions["m2"] = abilities.MODEL_ID  # only when puzzles counted, so older results keep their hash
    features = {
        "theta": {t: round(scores.theta[t], 4) for t in RIASEC},
        "se": {t: round(scores.se[t], 4) for t in RIASEC},
        "coverage": round(scores.coverage, 4),
        "choices": scores.choices,
        "chosen": dict(scores.wins),  # per type: chosen / offered, shown in "Why this?" (FR-56)
        "offered": dict(scores.comparisons),
        "differentiation": round(differentiation, 4),
        "repeated_pairs": scores.repeated_pairs,
        "agreement": None if scores.agreement is None else round(scores.agreement, 4),
        "weeks_played": context.weeks_played,
        "ability": measured,
    }
    if interest_model is not None:
        features["interest_model"] = interest_model  # only for TIRT, so m1-counts results keep their hash
    if current_fit is not None:
        features["current_fit"] = current_fit  # FR-99, S-10c
    if context.situation:
        features["situation"] = context.situation  # FR-104: the note Results shows with this result
    hash_input = {
        "choices": sorted((interests.canonical_pair(c.pair) or c.pair, c.picked) for c in choices),
        "context": {
            "grade": context.grade,
            "board": context.board,
            "group": context.current_group,
            "weeks": context.weeks_played,
            "marks": dict(context.marks or {}),
            # only when set, so results saved before FR-104 keep their hash
            **({"situation": context.situation} if context.situation else {}),
        },
        "ability": {k: v for k, v in sorted(theta_ability.items())},
        # only when the taps were used, so m1-counts results keep their hash
        **({"taps": sorted((r.interest, r.value) for r in taps)} if interest_model else {}),
        "versions": versions,
        "scoring_version": scoring.get("version"),
    }
    applied = sorted({g for pr in door_rules.values() for g in pr.rules_applied})
    return Result(
        mode="alevel" if o_level else MODE_FOR[group],
        ranked=cards,
        confidence=confidence,
        provisional=provisional,
        features=features,
        contributions={f.path_id: {k: round(v, 4) for k, v in f.contributions.items()} for f in top},
        rules_applied=applied,
        model_versions=versions,
        input_hash=input_hash(hash_input),
        is_differentiated=differentiated,
        extras={
            "evidence_problem": problem,
            "after_extra_week": after_extra_week,
            "no_evidence": no_evidence,
        },
    )
