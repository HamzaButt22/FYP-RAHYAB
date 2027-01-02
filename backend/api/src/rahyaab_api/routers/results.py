"""Results: the top-3 paths (POST /v1/results/compute, GET /v1/results/latest, GET /v1/results/{id}/why).

FR-45, FR-46, FR-51, FR-53, FR-56; RFC-0003. The scoring itself is backend/scoring (rahyaab_scoring):
this module only gathers the inputs, stores what comes out, and reads it back.

Inputs: the student's forced choices (`choice_made` events with data {pair, picked}) and puzzle answers
(`task_result`, first attempts only, scored by rahyaab_scoring.abilities) from runs that are not practice
runs and not in accessible task mode (FR-98: played but not measured); weeks played (the
number of `week_complete` events: the envelope and game_run allow weeks 0-4 only, so FR-51's extra
"week 5" is a fifth completed week, whatever content it replays); grade, board and current group.
Results need the family's consent, like uploads. The same inputs always give the same stored result
(input_hash).

Every game must be completed first (completion.py, FR-119): otherwise 409 games_incomplete with the
three games and where each one stands, and nothing is computed. Skipped games and runs from before a
restart are not read.

What each class is shown is decided by rahyaab_scoring.stages (docs/CLASS_WISE_RECOMMENDATIONS.md), which also
reads the student's own academic history and what earlier classes' results suggested. A suggestion is never
taken as something the student did.

Also used: the marks the student entered on their profile (FR-08, optional). Puzzles and marks only add to
the fit when present.
"""

from __future__ import annotations

import json
import os
from collections.abc import Sequence
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from rahyaab_scoring import abilities, interests, recommend, stages, values
from sqlalchemy import Connection, text
from starlette.concurrency import run_in_threadpool

from rahyaab_api import completion, releases
from rahyaab_api import staff_auth as sa
from rahyaab_api.auth import CurrentStudent, current_student
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError
from rahyaab_api.ratelimit import Limit, enforce

router = APIRouter(tags=["results"])

COMPUTE_LIMIT = Limit("results:student", 30, 60 * 60)
# `fit` is stored, never shown (FR-54)
CARD_FIELDS = (
    "stream_id",
    "kind",
    "fit_band",
    "reasons",
    "academic",
    "continuity",
    "doors",
    "plan_b",
)


def frameworks_dir() -> Path:
    """design/game/frameworks: FRAMEWORKS_DIR, or found from this file (repo checkout and the API image)."""
    configured = os.environ.get("FRAMEWORKS_DIR")
    if configured:
        return Path(configured)
    return Path(__file__).resolve().parents[5] / "design" / "game" / "frameworks"


@lru_cache(maxsize=1)
def frameworks() -> tuple[dict[str, Any], dict[str, Any]]:
    folder = frameworks_dir()
    streams = json.loads((folder / "streams.json").read_text(encoding="utf-8"))
    scoring = json.loads((folder / "scoring.json").read_text(encoding="utf-8"))
    return streams, scoring


@lru_cache(maxsize=1)
def stage_data() -> tuple[dict[str, Any], dict[str, Any]]:
    """What each class is shown (stages.json), and the checked courses it points to (courses.json)."""
    folder = frameworks_dir()
    stage_doc = json.loads((folder / "stages.json").read_text(encoding="utf-8"))
    return stage_doc, json.loads((folder / "courses.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def display_names() -> dict[str, str]:
    """The one name of everything a result can show: paths, interest areas and mixed fields."""
    streams, _ = frameworks()
    stage_doc, _ = stage_data()
    return {
        **{p["id"]: p["name"] for level in streams["by_class"].values() for p in level["paths"]},
        **{a["id"]: a["name"] for a in stage_doc["areas"]},
        **{f["id"]: f["name"] for b in stage_doc["bridges"] for f in b["fields"]},
    }


@lru_cache(maxsize=1)
def work_values() -> dict[str, Any]:
    """The value moments (FR-92): the six values and the dilemmas that offer them."""
    doc: dict[str, Any] = json.loads((frameworks_dir() / "work_values.json").read_text(encoding="utf-8"))
    return doc


def _consent_required() -> ProblemError:
    return ProblemError(403, "consent_required", "Results open once your family says OK")


def _require_consent(conn: Connection, student_id: UUID) -> None:
    """A stored result is shown only while consent stands: withdrawing it hides it at once (AUDIT-G-004)."""
    consented = conn.execute(
        text(
            "SELECT 1 FROM consent WHERE student_id = :s AND type IN ('parent', 'self') "
            "AND withdrawn_at IS NULL"
        ),
        {"s": student_id},
    ).first()
    if consented is None:
        raise _consent_required()


def _public(row: Any) -> dict[str, Any]:
    ranked = row.ranked if isinstance(row.ranked, list) else json.loads(row.ranked)
    versions = row.model_versions if isinstance(row.model_versions, dict) else json.loads(row.model_versions)
    features = row.features if isinstance(row.features, dict) else json.loads(row.features or "{}")
    theta = features.get("theta", {})
    return {
        "id": str(row.id),
        "mode": row.mode,
        "provisional": interests.is_provisional(str(versions.get("irt", ""))),
        "confidence": row.confidence,
        "ranked": [{k: card[k] for k in CARD_FIELDS if k in card} for card in ranked],
        "tasks_measured": features.get("tasks_measured", []),
        # FR-52: the Blueprint header ("based on N weeks") and slides (the two strongest types, no numbers)
        "weeks_played": features.get("weeks_played", 0),
        "values": features.get("values", []),  # FR-92: words on Results, never part of the fit
        "top_interests": sorted(theta, key=lambda t: -theta[t])[:2],
        "current_fit": features.get("current_fit"),  # FR-99, S-10c; None without a known group
        "situation": features.get("situation"),  # FR-104; None when the student chose none
        "guidance": features.get("guidance"),  # the class stage; None on results from before it existed
        "model_version": row.model_version,
        "content_version": row.content_version,
        "input_hash": row.input_hash,
        "created_at": row.created_at.isoformat(),
    }


# What the result is made from (completion.COUNTS leaves out skipped games and runs from before a restart).
_PLAY = text(
    f"""
    SELECT re.type, re.data, re.item_id, gr.week, gr.content_version,
           coalesce(gr.id >= (SELECT gp.attempt_from FROM game_progress gp
                              WHERE gp.student_id = s.student_id AND gp.attempt_from IS NOT NULL
                              ORDER BY gp.attempt_from DESC LIMIT 1), true) AS after_restart
    FROM raw_event re
    JOIN game_run gr ON gr.id = re.run_id
    JOIN sitting s ON s.id = gr.sitting_id
    WHERE s.student_id = :s AND NOT gr.practice AND NOT re.a11y_mode
      AND (re.type = 'week_complete' OR {completion.COUNTS})
      AND re.type IN ('choice_made', 'reaction', 'week_complete', 'task_item_presented',
                      'task_result', 'value_choice')
      -- FR-101: after a class check-in, play less than 12 months old is reused; older play is not
      AND re.received_at > now() - interval '12 months'
    -- runs in the order they started (UUIDv7 ids), then the run's own seq: two events in the same
    -- millisecond have random event_id order, and a changed value pick must stay the later one
    ORDER BY gr.id, re.seq
    """  # noqa: S608 - fixed SQL fragments only; every value is a bound parameter
)


def _gather(
    conn: Connection, student_id: UUID
) -> tuple[
    Any, list[interests.Choice], list[interests.Rating], int, str, list[abilities.Response], dict[str, str]
]:
    student = conn.execute(
        text(
            """
            SELECT st.grade, st.board, st.current_group, st.marks, st.situation,
                   EXISTS (SELECT 1 FROM consent co WHERE co.student_id = st.id
                           AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL) AS consented
            FROM student st WHERE st.id = :s
            -- one compute per student at a time, so two never store the same result twice (AUDIT-G-006)
            FOR UPDATE OF st
            """
        ),
        {"s": student_id},
    ).one()
    rows = conn.execute(
        _PLAY,
        {"s": student_id},
    ).all()
    choices: list[interests.Choice] = []
    taps: list[interests.Rating] = []  # TC-SCORE-28: reaction taps feed the calibrated M1 scorer (TIRT-MAP)
    puzzles: list[abilities.Response] = []
    shown_difficulty: dict[str, object] = {}  # Valley Explorer sends an item's difficulty when it shows it
    picks: dict[str, str] = {}  # dilemma id -> the value picked; a later pick replaces an earlier one
    weeks: list[tuple[int, bool]] = []
    content_version = "none"
    for r in rows:
        data = r.data if isinstance(r.data, dict) else json.loads(r.data or "{}")
        if r.type == "week_complete":
            weeks.append((int(r.week), bool(r.after_restart)))
        elif r.type == "task_item_presented" and r.item_id:
            shown_difficulty.setdefault(r.item_id, data.get("difficulty"))
        elif r.type == "value_choice":
            if isinstance(data.get("dilemma_id"), str) and isinstance(data.get("picked"), str):
                picks[data["dilemma_id"]] = data["picked"]
        elif r.type == "reaction":
            tap = _tap(data)
            if tap is not None:
                taps.append(tap)
        elif r.type == "task_result" and r.item_id and isinstance(data.get("family"), str):
            puzzles.append(_puzzle_answer(r.item_id, data, shown_difficulty.get(r.item_id)))
        elif isinstance(data.get("pair"), str) and isinstance(data.get("picked"), str):
            choices.append(interests.Choice(data["pair"], data["picked"]))
            content_version = r.content_version
    return student, choices, taps, weeks_played(weeks), content_version, puzzles, picks


def earlier_results(rows: Sequence[Any], grade: int) -> list[dict[str, Any]]:
    """The newest result of each earlier class, newest first, as stages.History reads it. Only groups and
    streams count as suggestions. Results from before the class stages carry no class: a Matric group was
    suggested in class 8, a stream in class 9-10; anything else from then is left out."""
    streams, _ = frameworks()
    groups = {p["id"] for p in streams["by_class"]["8"]["paths"]}
    inter = {p["id"] for p in streams["by_class"]["9-10"]["paths"]}
    out: dict[int, dict[str, Any]] = {}
    for r in rows:
        guidance = r.features.get("guidance")
        cards = [*r.ranked, *(guidance["related"] if guidance else [])]
        ids = [c["stream_id"] for c in cards if c["stream_id"] in groups | inter]
        made_in = guidance["grade"] if guidance else 8 if groups & set(ids) else 10 if ids else grade
        if made_in >= grade or made_in in out:
            continue
        theta = r.features.get("theta", {})
        out[made_in] = {
            "grade": made_in,
            "suggested": ids,
            "top_interests": sorted(theta, key=lambda t: -theta[t])[:2],
        }
    return list(out.values())


def _history(conn: Connection, student_id: UUID, grade: int) -> stages.History:
    from rahyaab_api.routers.profile import previous_group  # profile.py reads frameworks() from here

    rows = conn.execute(
        text("SELECT ranked, features FROM recommendation WHERE student_id = :s ORDER BY created_at DESC"),
        {"s": student_id},
    ).all()
    return stages.History(previous_group(conn, student_id, grade), earlier_results(rows, grade))


def weeks_played(done: list[tuple[int, bool]]) -> int:
    """Completed weeks, from (week, finished after the latest restart). Repeating a week counts as one
    more (FR-51's extra week), but finishing it again because a game was restarted does not."""
    since = [week for week, after in done if after]
    return len({week for week, _ in done}) + len(since) - len(set(since))


def _require_games(conn: Connection, student_id: UUID) -> None:
    state = completion.read(conn, student_id)
    if state.eligible or not state.recorded:
        return  # without progress rows the four-week rule below decides, as before (too_few_weeks)
    raise ProblemError(
        409,
        "games_incomplete",
        "Your activities are not completed yet. Complete the remaining games to receive your recommendation.",
        errors=[
            {"field": g.game_id, "code": code, "message_key": f"games.incomplete.{code}"}
            for g in state.unfinished
            for code in ["waiting_for_upload" if g.status == "completed" else g.status]
        ],
    )


def _calibrated_m1_active(conn: Connection) -> bool:
    """True when the shipped TIRT parameters are the registry's active irt model (FR-82)."""
    model = interests.packaged_model()
    if model is None:
        return False
    return bool(
        conn.execute(
            text("SELECT count(*) FROM model_version WHERE id = :i AND kind = 'irt' AND active"),
            {"i": model.model_id},
        ).scalar_one()
    )


TAP_VALUE = {"meh": 0, "okay": 1, "loved": 2}  # the phone's reaction words (sheharBridge.ts) on the 0-2 scale


def _tap(data: dict[str, Any]) -> interests.Rating | None:
    """One reaction {type, value}; a malformed one is ignored, never guessed (like a malformed choice)."""
    kind, value = data.get("type"), data.get("value")
    if not isinstance(kind, str) or kind not in interests.RIASEC:
        return None
    if isinstance(value, str) and value in TAP_VALUE:
        return interests.Rating(kind, TAP_VALUE[value])
    if isinstance(value, int) and not isinstance(value, bool) and value in interests.TAP_VALUES:
        return interests.Rating(kind, value)
    return None


def _puzzle_answer(item_id: str, data: dict[str, Any], shown_difficulty: object) -> abilities.Response:
    """One task_result as the ability scorer reads it.

    Naya Shehar sends one result per puzzle: `correct` is already the first attempt, `attempt` is how many
    tries it took, and `level` is the puzzle's level. Valley Explorer sends one result per try, numbered by
    `attempt`, with the difficulty in the earlier task_item_presented.
    """
    one_per_puzzle = "solved" in data or "level" in data
    attempt = data.get("attempt")
    return abilities.Response(
        item_id=item_id,
        family=data["family"],
        correct=data.get("correct") is True,
        difficulty=abilities.nominal_difficulty(data.get("level"), shown_difficulty),
        attempt=1 if one_per_puzzle else (attempt if isinstance(attempt, int) else 1),
        skipped=data.get("skipped") is True,
    )


def _marks(raw: Any) -> dict[str, float] | None:
    """The stored marks (checked when saved, profile.py), as numbers; anything else is ignored."""
    data = raw if isinstance(raw, dict) else json.loads(raw) if isinstance(raw, str) else None
    if not data:
        return None
    out = {
        k: float(v)
        for k, v in data.items()
        if isinstance(v, int | float) and not isinstance(v, bool) and 0 <= v <= 100
    }
    return out or None


def _compute(engine: Any, student_id: UUID, master_key: bytes | None, base_url: str) -> dict[str, Any]:
    streams, scoring = frameworks()
    with engine.begin() as conn:
        student, choices, taps, weeks, content_version, puzzles, value_picks = _gather(conn, student_id)
        if not student.consented:
            raise _consent_required()
        _require_games(conn, student_id)
        context = recommend.Context(
            grade=int(student.grade),
            board=student.board,
            current_group=student.current_group,
            weeks_played=weeks,
            marks=_marks(student.marks),
            situation=student.situation,
        )
        try:
            ability = abilities.score(puzzles)
            # Only the measured families: unmeasured ones are simply absent, as before puzzles counted.
            theta_ability = {name: s.theta for name, s in ability.families.items()}
            stage_doc, courses = stage_data()
            history = _history(conn, student_id, context.grade)
            # with taps, the calibrated M1 scorer (TIRT-MAP) when ready; m1-counts otherwise (TC-SCORE-28).
            # Only while the registry has it active: re-activating m1-counts is the rollback (taps ignored).
            calibrated = _calibrated_m1_active(conn)
            result = stages.guide(
                choices,
                context,
                streams,
                scoring,
                stage_doc,
                courses,
                theta_ability,
                history,
                ratings=taps if calibrated else None,
            )
        except recommend.InsufficientEvidence as e:
            raise ProblemError(
                409,
                "insufficient_evidence",
                "Not sure about you yet: one more week?",
                errors=[
                    {"field": "evidence", "code": e.reason, "message_key": f"results.evidence.{e.reason}"}
                ],
            ) from None
        except recommend.NotSupported:
            raise ProblemError(422, "mode_not_supported", "Results are for class 8 to 12") from None

        existing = conn.execute(
            text(
                "SELECT id, mode, ranked, confidence, model_version, model_versions, content_version, "
                "input_hash, features, "
                "created_at FROM recommendation WHERE student_id = :s AND input_hash = :h"
            ),
            {"s": student_id, "h": result.input_hash},
        ).one_or_none()
        if existing is not None:
            releases.after_result(conn, master_key, student_id, existing.id, base_url)
            return _public(existing)  # the same inputs: the stored result, unchanged (RFC-0003)
        # FR-82: a new result is saved only by versions the model registry has active, so deactivating one
        # (or rolling back to an older one) stops it at once; stored results keep their versions.
        used = [v for k, v in result.model_versions.items() if k not in ("rules", "stages", "courses")]
        if calibrated and result.model_versions["irt"] == interests.MODEL_ID:
            # m1-counts here is the active TIRT model's own fallback (estimate not ready yet), not a rollback
            used = [v for v in used if v != interests.MODEL_ID]
        live = conn.execute(
            text("SELECT count(*) FROM model_version WHERE id = ANY(:ids) AND active"), {"ids": used}
        ).scalar_one()
        if live != len(used):
            raise ProblemError(503, "model_inactive", "Paths are paused while the scoring is updated")

        previous = conn.execute(
            text("SELECT id FROM recommendation WHERE student_id = :s ORDER BY created_at DESC LIMIT 1"),
            {"s": student_id},
        ).scalar_one_or_none()
        codes = {name: code for code, name in abilities.FAMILY_NAMES.items()}
        features = {
            **result.features,
            "ability": {
                name: {"theta": s.theta, "sd": s.sd, "items": s.items, "correct": s.correct}
                for name, s in ability.families.items()
            },
            "tasks_measured": sorted(codes[name] for name in ability.families),
            # shortcut: value picks are not in input_hash (the ranking never uses them, and each week's value
            # moment comes before its week_complete); hash them if values ever join the tie-break.
            "values": values.chosen_values(
                value_picks, work_values()["dilemmas"], [v["id"] for v in work_values()["values"]]
            ),
        }
        for t in interests.RIASEC:
            conn.execute(
                text(
                    "INSERT INTO trait_estimate (student_id, construct, theta, se, model_version, "
                    "content_version, input_hash) VALUES (:s, :c, :theta, :se, :m, :cv, :h) "
                    "ON CONFLICT (student_id, input_hash, construct) DO NOTHING"
                ),
                {
                    "s": student_id,
                    "c": t,
                    "theta": features["theta"][t],
                    "se": features["se"][t],
                    "m": result.model_versions["irt"],
                    "cv": content_version,
                    "h": result.input_hash,
                },
            )
        for name, s in ability.families.items():  # measured task families, by their code (schema: SPA..VRB)
            conn.execute(
                text(
                    "INSERT INTO trait_estimate (student_id, construct, theta, se, model_version, "
                    "content_version, input_hash) VALUES (:s, :c, :theta, :se, :m, :cv, :h) "
                    "ON CONFLICT (student_id, input_hash, construct) DO NOTHING"
                ),
                {
                    "s": student_id,
                    "c": codes[name],
                    "theta": s.theta,
                    "se": s.sd,
                    "m": abilities.MODEL_ID,
                    "cv": content_version,
                    "h": result.input_hash,
                },
            )
        row = conn.execute(
            text(
                """
                INSERT INTO recommendation (student_id, mode, ranked, features, contributions, rules_applied,
                    confidence, model_version, model_versions, content_version, input_hash, supersedes)
                VALUES (:s, :mode, CAST(:ranked AS jsonb), CAST(:features AS jsonb), CAST(:contrib AS jsonb),
                    CAST(:rules AS jsonb), :conf, :m3, CAST(:versions AS jsonb), :cv, :h, :prev)
                RETURNING id, mode, ranked, confidence, model_version, model_versions, content_version,
                    input_hash, features, created_at
                """
            ),
            {
                "s": student_id,
                "mode": result.mode,
                "ranked": json.dumps(result.ranked),
                "features": json.dumps({**features, **result.extras}),
                "contrib": json.dumps(result.contributions),
                "rules": json.dumps(result.rules_applied),
                "conf": result.confidence,
                "m3": result.model_versions["m3"],
                "versions": json.dumps(result.model_versions),
                "cv": content_version,
                "h": result.input_hash,
                "prev": previous,
            },
        ).one()
        releases.after_result(
            conn, master_key, student_id, row.id, base_url
        )  # FR-125: waits for a teacher, or goes out
        return _public(row)


@router.post("/results/compute")
async def compute_result(
    request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    engine = get_engine(request)
    await run_in_threadpool(enforce, engine, COMPUTE_LIMIT, str(student.student_id))
    return await run_in_threadpool(
        _compute,
        engine,
        student.student_id,
        _key_if_ready(request),
        request.app.state.settings.parent_link_base,
    )


def _key_if_ready(request: Request) -> bytes | None:
    """Without the master key no message can be queued; the student's result must not fail because of that."""
    try:
        return sa.master_key(request)
    except ProblemError:
        return None


@router.get("/results/latest")
def latest_result(
    request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    with get_engine(request).connect() as conn:
        _require_consent(conn, student.student_id)
        row = conn.execute(
            text(
                "SELECT id, mode, ranked, confidence, model_version, model_versions, content_version, "
                "input_hash, features, "
                "created_at FROM recommendation WHERE student_id = :s ORDER BY created_at DESC LIMIT 1"
            ),
            {"s": student.student_id},
        ).one_or_none()
    if row is None:
        raise ProblemError(404, "not_found", "No result yet")
    return _public(row)


@router.get("/results/{result_id}/why")
def result_evidence(
    result_id: UUID, request: Request, student: Annotated[CurrentStudent, Depends(current_student)]
) -> dict[str, Any]:
    with get_engine(request).connect() as conn:
        _require_consent(conn, student.student_id)
        row = conn.execute(
            text(
                "SELECT ranked, features, contributions, rules_applied, confidence FROM recommendation "
                "WHERE id = :id AND student_id = :s"
            ),
            {"id": result_id, "s": student.student_id},
        ).one_or_none()
    if row is None:  # someone else's result looks exactly like a missing one
        raise ProblemError(404, "not_found", "No such result")
    ranked, features, contributions = row.ranked, row.features, row.contributions
    streams, scoring = frameworks()
    weights = scoring["m3_recommender"]["congruence"]["weights"]
    profiles = {p["id"]: p for level in streams["by_class"].values() for p in level["paths"]}
    # An interest area has no profile of its own: it is explained by the path that gave it its place.
    profiles |= {a: profiles[p] for a, p in features.get("area_source", {}).items()}
    gates = {g["id"]: g for g in streams["gates"]}
    paths = []
    for card in ranked:
        sid = card["stream_id"]
        contrib = contributions.get(sid, {})
        total_w = sum(weights[k] for k in contrib) or 1.0
        rule_ids = sorted({g for d in card.get("doors", []) for g in d.get("gates", [])})
        riasec = profiles.get(sid, {}).get("riasec", {})
        paths.append(
            {
                "stream_id": sid,
                "contributions": [
                    {"feature": k, "weight": round(weights[k] / total_w, 4), "contribution": v}
                    for k, v in sorted(contrib.items(), key=lambda kv: -kv[1])
                ],
                "reasons": card.get("reasons", []),
                "rules_applied": rule_ids,
                # The interest types this path suits most (its O*NET-derived profile in streams.json).
                "path_types": sorted(riasec, key=lambda t: -riasec[t])[:3],
                # Each rule behind the doors, with where it comes from and when it was last checked.
                "rules": [
                    {
                        "id": gid,
                        "source": gates[gid].get("source", ""),
                        "verification": gates[gid].get("verification", "unverified"),
                        "last_verified": gates[gid].get("last_verified"),
                    }
                    for gid in rule_ids
                    if gid in gates
                ],
            }
        )
    theta = features["theta"]
    top_types = sorted(theta, key=lambda t: -theta[t])[:3]
    chosen, offered = features.get("chosen"), features.get("offered")
    # Every type, strongest first, with how often it was chosen when offered (results stored before
    # 17 Nov 2026 have no counts; the app then shows the order only).
    interest_profile = [
        {"type": t, **({"chosen": chosen[t], "offered": offered[t]} if chosen and offered else {})}
        for t in sorted(theta, key=lambda t: -theta[t])
    ]
    return {
        "result_id": str(result_id),
        "confidence": row.confidence,
        "evidence": {
            "choices": features.get("choices", 0),
            "coverage": features.get("coverage", 0),
            "weeks_played": features.get("weeks_played", 0),
            "top_interest_types": top_types,
            "interest_profile": interest_profile,
            "differentiation": features.get("differentiation"),
        },
        "paths": paths,
        "rules_applied": row.rules_applied,
    }
