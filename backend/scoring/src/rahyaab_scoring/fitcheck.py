"""Is your group right for you? (FR-99; docs/project/EDGE_CASES.md section 3; screen S-10c).

For a class 9-10 student with a known Matric group, or a class 11-12 student with a known Intermediate stream:
- how well the current group or stream fits (the same congruence fit as the paths, on its own profile);
- the best paths still open from it (top 3);
- the best-fitting path it closes, if any, and the best one that may need a different group (check):
  * class 9-10: an Intermediate stream's `requires`. "Biology at Matric" rests on gate biology_for_medicine
    (reported, with a source), so a group known to lack Biology is closed. "Matric in a Science group" rests on
    intermediate_group_entry, which is unverified, so a non-science group gets "check with your school",
    never "closed" (streams.json verification_policy); so does any requirement the data does not state;
  * class 11-12: the stream's doors from the rules engine (rules.py): closed doors are closed; a door the
    engine marks extra_step with check_with_board is "check";
- the routes that apply in this class (streams.json routes), "stay" always first, each with its cost, who
  decides, and the student's own board rule and source when it is known; otherwise verified = False and the
  app says "Check with your board".

Anti-push (EDGE_CASES 3.3): costly routes open by themselves (`show_routes` = "auto") only when confidence
is medium or high, the closed path out-fits the best open one by at least routes.anti_push.delta_route, and a
costly route applies in this class. Otherwise they wait behind "See other routes" ("on_request"). Counsellors
never recommend a re-take on the app's result alone; an "auto" result raises a route_question teacher flag.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from rahyaab_scoring import rules
from rahyaab_scoring.congruence import Fit

COSTLY = frozenset({"switch_group_window", "retake_class_9", "additional_subject", "switch_stream_window"})
# A class 9-10 student's group is a class 8 path; a class 11-12 student's stream is a class 9-10 path.
CURRENT_LEVEL = {9: "8", 10: "8", 11: "9-10", 12: "9-10"}
BANDS_ORDER = ("worth_a_look", "good", "strong")


def _band(fit: float, bands: Mapping[str, float]) -> str:
    return "strong" if fit >= bands["strong"] else "good" if fit >= bands["good"] else "worth_a_look"


# What the class 9-10 streams' `requires` say about the Matric group (streams.json by_class["9-10"]).
OPEN_TO_ANY = frozenset({"Matric in any group", "Matric"})
SCIENCE_GROUPS = frozenset({"matric_science_bio", "matric_science_cs"})
NON_SCIENCE_GROUPS = frozenset({"matric_humanities"})  # Matric Technical varies by board: not assumed


def door_states(grade: int, current_id: str, streams: Mapping[str, Any]) -> dict[str, str]:
    """Each path of the student's next step that the current group or stream closes ("closed", a verified
    rule) or may close ("check", an unverified or unknown rule). Paths not listed are open."""
    out: dict[str, str] = {}
    if grade in (9, 10):
        bio = rules.has_biology(current_id)
        for p in streams["by_class"]["9-10"]["paths"]:
            needs = set(p.get("requires") or [])
            if not needs or needs <= OPEN_TO_ANY:
                if not needs:
                    out[p["id"]] = "check"  # the data does not say who may enter
                continue
            if "Biology at Matric" in needs:
                out[p["id"]] = "closed" if bio is False else "check" if bio is None else ""
            elif "Matric in a Science group" in needs:
                out[p["id"]] = "" if current_id in SCIENCE_GROUPS else "check"
            else:
                out[p["id"]] = "check"
        return {k: v for k, v in out.items() if v}
    for door in rules.doors_for(current_id, streams).doors:
        if door.state == "closed":
            out[door.to] = "closed"
        elif door.check_with_board:
            out[door.to] = "check"
    return out


def _route(item: Mapping[str, Any], board: str | None) -> dict[str, Any]:
    own = (item.get("by_board") or {}).get(board or "") if item.get("by_board") else item
    own = own or {}
    verified = own.get("verification") in ("primary", "reported") and bool(own.get("source_url"))
    cost = item.get("cost", {})
    return {
        "id": item["id"],
        "label_key": f"route.{item['id']}",
        "cost": {
            "extra_years": int(cost.get("extra_years", 0)),
            "extra_exams": int(cost.get("extra_exams", 0)),
        },
        "who_decides": list(item.get("who_decides", [])),
        "verified": verified,
        "source_url": own.get("source_url") if verified else None,
        "last_verified": own.get("last_verified") if verified else None,
    }


def routes_for(grade: int, board: str | None, streams: Mapping[str, Any]) -> list[dict[str, Any]]:
    """The routes that apply in this class: "stay" first, the rest in data order."""
    items = [r for r in streams["routes"]["items"] if grade in r.get("applies_in_classes", [])]
    items.sort(key=lambda r: not r.get("always_first", False))
    return [_route(r, board) for r in items]


def check(
    grade: int,
    current_group: str | None,
    board: str | None,
    ordered: Sequence[Fit],
    current: Fit | None,
    confidence: str,
    thin_evidence: bool,
    streams: Mapping[str, Any],
    scoring: Mapping[str, Any],
) -> dict[str, Any] | None:
    """The S-10c section, or None when there is nothing honest to say (class 8, unknown group)."""
    level = CURRENT_LEVEL.get(grade)
    if level is None or not current_group or current is None:
        return None
    if current_group not in {p["id"] for p in streams["by_class"][level]["paths"]}:
        return None
    bands = scoring["m3_recommender"]["fit_bands"]

    def band(fit: float) -> str:  # capped like the cards: thin evidence or low confidence never says "strong"
        b = _band(fit, bands)
        if thin_evidence:
            return "worth_a_look"
        return min(b, "good", key=BANDS_ORDER.index) if confidence == "low" else b

    states = door_states(grade, current_group, streams)
    open_fits = [f for f in ordered if f.path_id not in states]
    closed_fits = [f for f in ordered if states.get(f.path_id) == "closed"]
    check_fits = [f for f in ordered if states.get(f.path_id) == "check"]
    delta = float(streams["routes"]["anti_push"]["delta_route"])
    best_open = open_fits[0].fit if open_fits else 0.0
    best_closed = closed_fits[0] if closed_fits else None
    gap = best_closed.fit - best_open if best_closed else None
    closed_path = best_closed.path_id if best_closed and gap is not None and gap > 0 else None
    check_path = check_fits[0].path_id if check_fits and check_fits[0].fit > best_open else None

    routes = routes_for(grade, board, streams)
    auto = (
        closed_path is not None
        and confidence in ("medium", "high")
        and not thin_evidence
        and gap is not None
        and gap >= delta
        and any(r["id"] in COSTLY for r in routes)
    )
    return {
        "current_id": current_group,
        "fit": round(current.fit, 4),
        "fit_band": band(current.fit),
        "open_paths": [{"stream_id": f.path_id, "fit_band": band(f.fit)} for f in open_fits[:3]],
        "closed_path_id": closed_path,
        "check_path_id": check_path,  # fits better, but whether this group may enter is not verified
        "show_routes": "auto" if auto else "on_request",
        "board": board,
        "routes": routes,
    }
