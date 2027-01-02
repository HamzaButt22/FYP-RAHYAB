"""What each class is shown (docs/CLASS_WISE_RECOMMENDATIONS.md). Class 12 is the last stage.

    class 8   explore   broad interest areas; nothing is decided
    class 9   subjects  Matric subject groups
    class 10  stream    Intermediate streams the student can realistically enter
    class 11  continue  the stream the student is really in, plus interests to grow alongside it
    class 12  summary   the strongest interests, with courses; never degrees, universities or admissions

The ranking is recommend.recommend() every time (Pearson fit, evidence checks, confidence); this module
only chooses the list it ranks and adds what the fit cannot know. Three things are kept apart:

- interest suitability: `fit_band` and `reasons`, from the games (and marks);
- academic compatibility: `academic`, from the student's group, earlier group and streams.json rules;
- academic continuity: `continuity`, whether a change or a lost year may be needed.

Interest areas have no profile and no score of their own. The class 11-12 paths of streams.json are ranked by
recommend.recommend() as they always were, and an area takes its place, fit and reasons from its best-ranked
path: a label over that ranking, never a second formula. The paths themselves are not shown. A rule that
is not verified is never stated as a rule: the code then says who to ask. Everything here is a code or an id;
the app and the report word them. The phone has a TypeScript copy (frontend/mobile/src/results/stages.ts):
change this file first, then that one, then run tools/golden_profiles.py.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

from rahyaab_scoring import fitcheck, interests, recommend, rules

STAGE_FOR = {8: "explore", 9: "subjects", 10: "stream", 11: "continue", 12: "summary"}
# `matric`, `inter` and `alevel` keep their meaning from before; the other three are new (migration 0020).
MODE_FOR = {8: "explore", 9: "matric", 10: "inter", 11: "continue", 12: "summary"}
TOPICS_PER_AREA = {8: 2, 9: 2, 10: 3, 11: 3, 12: 4}
MAX_TOPICS = {8: 4, 9: 4, 10: 6, 11: 6, 12: 8}
MAX_FIELDS = 4
COURSES_PER_TOPIC = 1
SCIENCE_NEEDED = "Matric in a Science group"


@dataclass(frozen=True)
class History:
    """What is known from earlier classes. `earlier`: results of earlier classes, newest first, each
    {grade, suggested: [group or stream ids], top_interests: [types]}."""

    previous_group: str | None = None  # the Matric group of a class 11-12 student
    earlier: Sequence[Mapping[str, Any]] = ()


# ------------------------------------------------------------------------------------------ interest areas
def _area_result(ranking: recommend.Result, stages: Mapping[str, Any]) -> recommend.Result:
    """The ranking of every class 11-12 path, read as interest areas: each area once, where its best-ranked
    path stands. A path in no area (armed forces, a service route) is passed over."""
    area_of = {m: a["id"] for a in stages["areas"] for m in a["members"]}
    cards: dict[str, dict[str, Any]] = {}
    contributions: dict[str, dict[str, float]] = {}
    source: dict[str, str] = {}  # which path gave the area its place: for the evidence page, never shown
    for card in ranking.ranked:
        aid = area_of.get(card["stream_id"])
        if aid is None or aid in cards:
            continue
        reasons = [r for r in card["reasons"] if r["code"] != "keeps_doors_open"]
        cards[aid] = {**card, "stream_id": aid, "reasons": reasons, "doors": [], "plan_b": []}
        contributions[aid] = ranking.contributions[card["stream_id"]]
        source[aid] = card["stream_id"]
    top = list(cards)[:3]
    return replace(
        ranking,
        ranked=[cards[a] for a in top],
        contributions={a: contributions[a] for a in top},
        features={**ranking.features, "area_source": {a: source[a] for a in top}},
    )


def _bridge(stages: Mapping[str, Any], a: str, b: str) -> Mapping[str, Any]:
    found: Mapping[str, Any] = next(x for x in stages["bridges"] if set(x["areas"]) == {a, b})
    return found


# ------------------------------------------------------------------------------------------ cards
def _card(
    card: Mapping[str, Any], kind: str, state: str, code: str, continuity: dict[str, Any] | None = None
) -> dict[str, Any]:
    """A ranked card with its academic side. An area has no Plan B: exploring one closes nothing."""
    out = {**card, "kind": kind, "academic": {"state": state, "code": code}}
    if kind == "area":
        out["plan_b"] = []
    if continuity:
        out["continuity"] = continuity
    return out


def _group_card(
    card: Mapping[str, Any], current: str | None, board: str | None, streams: Mapping[str, Any]
) -> dict[str, Any]:
    if current is None:
        return _card(card, "group", "verify", "ask_school")
    if card["stream_id"] == current:
        return _card(card, "group", "current", "current_group", {"code": "same_path", "verified": True})
    window = next(r for r in streams["routes"]["items"] if r["id"] == "switch_group_window")
    verified = (window.get("by_board", {}).get(board or "") or {}).get("verification") in (
        "primary",
        "reported",
    )
    return _card(
        card, "group", "change_needed", "group_change", {"code": "group_change", "verified": verified}
    )


def entry_code(path: Mapping[str, Any], group: str | None, streams: Mapping[str, Any]) -> str:
    """Can a student with this Matric group enter this stream? A code; only a sourced rule says no."""
    known = {p["id"]: p for p in streams["by_class"]["8"]["paths"]}
    if group is None or group not in known:
        return "o_level" if group == "o_level" else "group_unknown"
    state = fitcheck.door_states(10, group, streams).get(path["id"])
    if state == "closed":
        return "needs_biology"
    if state is None:
        return "entry_met"
    expected = SCIENCE_NEEDED in (path.get("requires") or []) and path["id"] not in known[group]["opens"]
    return "science_expected" if expected else "entry_check"


IMPRACTICAL = frozenset({"needs_biology", "science_expected"})


def _stream_card(card: Mapping[str, Any], code: str) -> dict[str, Any]:
    """A class 10 student's next stream."""
    if code == "needs_biology":
        return _card(card, "stream", "not_practical", code, {"code": "repeat_year", "verified": False})
    if code == "entry_met":
        return _card(card, "stream", "open", code, {"code": "next_step", "verified": True})
    return _card(card, "stream", "verify", code)


def _item(card: Mapping[str, Any]) -> dict[str, Any]:
    """A card outside the top three: the same facts, without doors and Plan B."""
    keep = ("stream_id", "kind", "fit_band", "reasons", "academic", "continuity")
    out = {k: card[k] for k in keep if k in card}
    out["reasons"] = [r for r in out["reasons"] if r["code"] != "keeps_doors_open"]
    return out


# ------------------------------------------------------------------------------------------ related, courses
def _fields(
    stages: Mapping[str, Any], homes: Sequence[str], tops: Sequence[Mapping[str, Any]]
) -> list[dict[str, Any]]:
    """Fields that join what the student studies with what they like (or, failing that, two likes)."""
    pairs = [(homes[0], a) for a in tops if a["stream_id"] not in homes] if homes else []
    if not pairs:
        pairs = [(tops[0]["stream_id"], tops[1])]
    return [
        {
            "stream_id": f["id"],
            "kind": "field",
            "fit_band": area["fit_band"],
            "reasons": [{"code": "joins", "areas": [home, area["stream_id"]]}],
            "academic": {"state": "open", "code": "interest_only"},
        }
        for home, area in pairs
        for f in _bridge(stages, home, area["stream_id"])["fields"]
    ][:MAX_FIELDS]


def _topic_courses(topic: Mapping[str, Any], grade: int, courses: Mapping[str, Any]) -> list[dict[str, str]]:
    """Checked courses for a topic: what the class can start now first, then (from class 11) later ones.
    Age is class + 5, as in the app (library/courses.ts)."""
    by_id = {c["id"]: c for c in courses["courses"]}
    now, later = [], []
    for cid in topic["courses"]:
        c = by_id[cid]
        ready = (c.get("min_class") or 0) <= grade and (c.get("min_age") or 0) <= grade + 5
        if c["start"] == "now" and ready:
            now.append({"id": cid, "when": "now"})
        elif grade >= 11:
            later.append({"id": cid, "when": "later"})
    return [*now, *later][:COURSES_PER_TOPIC]


def _courses(
    stages: Mapping[str, Any],
    courses: Mapping[str, Any],
    grade: int,
    homes: Sequence[str],
    tops: Sequence[Mapping[str, Any]],
) -> list[dict[str, Any]]:
    topics = {t["id"]: t for t in stages["topics"]}
    areas = {a["id"]: a for a in stages["areas"]}
    out: dict[str, dict[str, Any]] = {}
    for card in tops:
        aid = card["stream_id"]
        joined = bool(homes) and aid not in homes  # learn what suits both the stream and the interest
        ids = _bridge(stages, homes[0], aid)["learn"] if joined else areas[aid]["learn"]
        fit = [t for t in ids if grade >= 10 or topics[t]["level"] == "beginner"]
        for tid in fit[: TOPICS_PER_AREA[grade]]:
            topic = topics[tid]
            out.setdefault(
                tid,
                {
                    "topic": tid,
                    "level": topic["level"],
                    "area": aid,
                    "courses": _topic_courses(topic, grade, courses),
                },
            )
    return list(out.values())[: MAX_TOPICS[grade]]


# ------------------------------------------------------------------------------------------ progression
def _progress(
    context: recommend.Context, history: History, top_interests: Sequence[str]
) -> dict[str, Any] | None:
    """What was suggested before next to what the student really chose. A suggestion is never read as a
    choice: `chosen` comes only from the student's own record."""
    if not history.earlier and not history.previous_group:
        return None
    decided_by = 9 if context.grade <= 10 else 10  # the last class that helps to choose the current group
    suggested = next((e for e in history.earlier if e["grade"] <= decided_by and e["suggested"]), None)
    last = history.earlier[0] if history.earlier else None
    ids = list(suggested["suggested"]) if suggested else []
    chosen = context.current_group
    before = list(last["top_interests"]) if last else []
    return {
        "from_grade": last["grade"] if last else None,
        "previous_group": history.previous_group,
        "suggested": ids,
        "chosen": chosen,
        "match": "unknown" if not (ids and chosen) else "suggested" if chosen in ids else "different",
        "interests_before": before,
        "interests_new": [t for t in top_interests if t not in before] if before else [],
    }


def _missing(context: recommend.Context, history: History) -> list[str]:
    out = [] if context.board else ["board"]
    if context.grade >= 9 and not context.current_group:
        out.append("current_group")
    if context.grade >= 11 and not history.previous_group:
        out.append("previous_group")
    return out


def _stream_check(
    context: recommend.Context,
    current: Mapping[str, Any],
    other: Mapping[str, Any] | None,
    result: recommend.Result,
    streams: Mapping[str, Any],
) -> dict[str, Any]:
    """ "Is your stream right for you?" (FR-99) for class 11: about streams only. Same anti-push rule as
    fitcheck.check(): costly routes open by themselves only on solid evidence and a clear gap."""
    solid = result.confidence in ("medium", "high") and not result.extras["evidence_problem"]
    gap = other["fit"] - current["fit"] if other else 0.0
    auto = solid and gap >= float(streams["routes"]["anti_push"]["delta_route"])
    return {
        "current_id": current["stream_id"],
        "fit": current["fit"],
        "fit_band": current["fit_band"],
        "open_paths": [],
        "closed_path_id": None,
        "check_path_id": other["stream_id"] if other else None,
        "show_routes": "auto" if auto else "on_request",
        "board": context.board,
        "routes": fitcheck.routes_for(context.grade, context.board, streams),
    }


# ------------------------------------------------------------------------------------------ the stages
def guide(
    choices: Sequence[interests.Choice],
    context: recommend.Context,
    streams: Mapping[str, Any],
    scoring: Mapping[str, Any],
    stages: Mapping[str, Any],
    courses: Mapping[str, Any],
    theta_ability: Mapping[str, float | None] | None = None,
    history: History | None = None,
    ratings: Sequence[interests.Rating] | None = None,
) -> recommend.Result:
    """One student's result for their class: three cards (`ranked`) and features["guidance"].

    `ratings` (the reaction taps) go to every ranking, so the calibrated interest model is used in each class
    exactly when recommend() would use it."""
    history = history or History()
    grade = context.grade
    if grade not in STAGE_FOR:
        raise recommend.NotSupported(f"class {grade} is not supported yet")

    def run(ctx: recommend.Context = context, **kw: Any) -> recommend.Result:
        return recommend.recommend(choices, ctx, streams, scoring, theta_ability, ratings, **kw)

    board = context.board
    current = context.current_group
    o_level = grade <= 10 and (context.situation == "o_a_level" or current == "o_level")
    groups = [p for p in streams["by_class"]["8"]["paths"] if rules.offered_on(p, board)]
    inter = {p["id"]: p for p in streams["by_class"]["9-10"]["paths"]}
    fields = [p for p in streams["by_class"]["11-12"]["paths"] if rules.offered_on(p, board)]
    areas = _area_result(run(pool=fields, limit=len(fields)), stages)  # also every class's evidence check
    explore = [_card(c, "area", "open", "explore") for c in areas.ranked]

    base, mode = areas, MODE_FOR[grade]
    ranked: list[dict[str, Any]] = explore
    related: list[dict[str, Any]] = []
    alternatives: list[dict[str, Any]] = []
    homes: list[str] = []
    tops: Sequence[Mapping[str, Any]] = areas.ranked[:2]
    current_fit = None
    contributions = dict(areas.contributions)
    if grade == 8:
        if not o_level:
            related = [_item(_group_card(c, None, board, streams)) for c in run(pool=groups).ranked]
    elif grade <= 10 and o_level:
        base, mode = run(), "alevel"
        ranked = [_card(c, "stream", "verify", "o_level") for c in base.ranked]
    elif grade == 9:
        base = run(pool=groups)
        ranked = [_group_card(c, current, board, streams) for c in base.ranked]
        current_fit = run().features.get("current_fit")
    elif grade == 10:
        codes = {pid: entry_code(p, current, streams) for pid, p in inter.items()}
        base = run(show=[pid for pid, code in codes.items() if code not in IMPRACTICAL])
        ranked = [_stream_card(c, codes[c["stream_id"]]) for c in base.ranked]
        current_fit = base.features.get("current_fit")
        # Only a path the interests alone would have put in the top three is worth explaining.
        alternatives = [
            _item(_stream_card(c, codes[c["stream_id"]]))
            for c in run(show=[pid for pid, code in codes.items() if code in IMPRACTICAL]).ranked
            if c["fit"] > base.ranked[-1]["fit"]
        ]
    else:
        stream = inter.get(current or "")
        homes = [a["id"] for a in stages["areas"] if current in a["streams"]]
        beside = [
            _card(c, "area", "verify", "stream_unknown")
            if stream is None
            else _card(
                c,
                "area",
                "open",
                "in_stream" if c["stream_id"] in homes else "alongside",
                {"code": "no_change", "verified": True},
            )
            for c in areas.ranked
        ]
        ranked = beside
        if grade == 12:
            tops = areas.ranked
        elif stream is not None:
            bundle = "o_a_level" in stream.get("situations", []) or stream["id"] == "a_level"
            mine = run(pool=[stream])
            own = {**mine.ranked[0], "doors": [], "plan_b": []}
            own["reasons"] = [r for r in own["reasons"] if r["code"] != "keeps_doors_open"]
            ranked = [
                _card(own, "stream", "current", "current_stream", {"code": "same_path", "verified": True}),
                *beside[:2],
            ]
            others = run(
                replace(context, current_group=None),
                pool=[
                    p
                    for p in inter.values()
                    if p["id"] != stream["id"]
                    and rules.offered_on(p, board)
                    and rules.for_o_level_student(p, bundle)
                ],
            )
            better = [c for c in others.ranked if c["fit"] > own["fit"]][:2]
            alternatives = [
                _item(
                    _card(
                        c,
                        "stream",
                        "change_needed",
                        "o_level"
                        if bundle
                        else entry_code(inter[c["stream_id"]], history.previous_group, streams),
                        {"code": "stream_change", "verified": False},
                    )
                )
                for c in better
            ]
            current_fit = _stream_check(context, own, better[0] if better else None, areas, streams)
            contributions |= mine.contributions
        related = _fields(stages, homes, tops)
    if grade in (9, 10):
        related = [_item(_card(c, "area", "open", "interest_only")) for c in areas.ranked[:2]]
        contributions = dict(base.contributions)

    theta = areas.features["theta"]
    top_interests = sorted(theta, key=lambda t: -theta[t])[:2]
    guidance = {
        "stage": STAGE_FOR[grade],
        "grade": grade,
        "related": related,
        "courses": _courses(stages, courses, grade, homes, tops),
        "alternatives": alternatives,
        "progress": _progress(context, history, top_interests),
        "missing": _missing(context, history),
    }
    features = {k: v for k, v in base.features.items() if k != "current_fit"}
    if current_fit is not None:
        features["current_fit"] = current_fit
    features["guidance"] = guidance
    features["area_source"] = areas.features["area_source"]
    versions = {
        **base.model_versions,
        "stages": f"stages-{stages['version']}",
        "courses": f"courses-{courses['version']}",
    }
    return replace(
        base,
        mode=mode,
        ranked=ranked,
        features=features,
        contributions=contributions,
        rules_applied=base.rules_applied if grade <= 10 else [],
        model_versions=versions,
        input_hash=recommend.input_hash(
            {
                "base": base.input_hash,
                "stage": STAGE_FOR[grade],
                "versions": versions,
                "previous_group": history.previous_group,
                "earlier": [dict(e) for e in history.earlier],
            }
        ),
    )
