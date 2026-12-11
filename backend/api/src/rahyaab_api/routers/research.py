"""Research endpoints: the counsellor panel (FR-79, D-08) and the de-identified export (FR-85).

    GET  /research/vignettes   blinded vignettes (no name, no gender) with the paths to rank; each rater's
                               own saved top 3. Counsellors and teachers (the panel); others 403.
    POST /research/labels      one rater's ranked top 3 for a vignette; saving again replaces it.
    GET  /research/export      a ZIP of CSV files for researchers only; every call is audit-logged.

The vignettes come from design/game/frameworks/vignettes.json. The current set is SYNTHETIC (a pipeline
test, `synthetic: true`), replaced by the research set before the panel starts (SRS section 12.6 M3).

The export holds only students who are not archived and whose research consent and parent (or adult self)
consent are both in force (FR-85). It never holds a student id, nickname, school, class, district, free
text or date: each student is a participant code, an HMAC of the student id under the server's pepper, so it
is the same in every export and cannot be turned back into an id without the server's secret. Staff raters
get codes the same way. Class, board and age band are the quasi-identifiers: board, then age band, is
replaced by "*" for anyone in a group smaller than K, and anyone still in a small group is left out
(k-anonymity, TC-PRIV-02); their results and trait scores are left out with them. Opt-in demographics
(gender, medium) are not in it: the API role cannot read them (schema.sql research_demographics); the
fairness audit reads them with the research role after the pilot.

Panel agreement: Fleiss' kappa on each vignette's top 1, over vignettes with two or more raters (the form
for unequal rater counts). Labels with kappa below 0.40 are weak (SRS section 12.6 M3).
"""

from __future__ import annotations

import csv
import hashlib
import hmac
import io
import json
import zipfile
from collections import Counter
from collections.abc import Iterable, Sequence
from functools import lru_cache
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from rahyaab_scoring import recommend, rules
from sqlalchemy import text

from rahyaab_api import staff_auth as sa
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError, field_error
from rahyaab_api.ratelimit import digest
from rahyaab_api.routers.results import frameworks, frameworks_dir
from rahyaab_api.settings import Settings

router = APIRouter(tags=["research"])

PANEL_ROLES = frozenset({"counsellor", "teacher"})
K = 5  # k-anonymity on class, board and age band
WEAK_KAPPA = 0.40
QUASI = ("grade", "board", "age_band")


# ------------------------------------------------------------------------------------------ pure parts
def participant_code(pepper: str, student_id: object, prefix: str = "P") -> str:
    """A stable pseudonym: the same student gets the same code in every export; without the server's pepper
    it cannot be linked back to the student id."""
    mac = hmac.new(pepper.encode(), f"research-participant:{student_id}".encode(), hashlib.sha256)
    return prefix + mac.hexdigest()[:12]


def k_anonymous(rows: Iterable[dict[str, Any]], k: int = K) -> list[dict[str, Any]]:
    """Suppress board, then age band, for rows in groups smaller than k; drop rows still in a small group."""
    out = [dict(r) for r in rows]

    def key(r: dict[str, Any]) -> tuple[Any, ...]:
        return tuple(r[q] for q in QUASI)

    for column in ("board", "age_band"):
        counts = Counter(map(key, out))
        for r in out:
            if counts[key(r)] < k:
                r[column] = "*"
    counts = Counter(map(key, out))
    return [r for r in out if counts[key(r)] >= k]


def fleiss_kappa(items: Sequence[Sequence[str]]) -> float | None:
    """Fleiss' kappa for items rated by any number (2+) of raters; None when it is undefined."""
    rated = [list(i) for i in items if len(i) >= 2]
    if not rated:
        return None
    agreement = [(sum(n * n for n in Counter(i).values()) - len(i)) / (len(i) * (len(i) - 1)) for i in rated]
    totals: Counter[str] = Counter(c for i in rated for c in i)
    all_ratings = sum(totals.values())
    expected = sum((n / all_ratings) ** 2 for n in totals.values())
    if expected >= 1.0:
        return None  # every rater chose the same path every time: chance agreement is total
    return (sum(agreement) / len(agreement) - expected) / (1.0 - expected)


@lru_cache(maxsize=1)
def vignettes() -> dict[str, Any]:
    doc: dict[str, Any] = json.loads((frameworks_dir() / "vignettes.json").read_text(encoding="utf-8"))
    return doc


def options_for(vignette: dict[str, Any]) -> list[dict[str, str]]:
    """The paths a counsellor may rank for this vignette: its class's decision, on its board."""
    streams, _ = frameworks()
    level = recommend.SUPPORTED_GRADES[vignette["grade"]]
    return [
        {"id": p["id"], "name": p["name"]}
        for p in streams["by_class"][level]["paths"]
        if rules.offered_on(p, vignette.get("board")) and rules.for_o_level_student(p, False)
    ]


# ------------------------------------------------------------------------------------------ helpers
def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def panel_staff(
    staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)], response: Response
) -> sa.CurrentStaff:
    if staff.role not in PANEL_ROLES:
        raise ProblemError(403, "forbidden", "Panel labelling is for counsellors and teachers")
    response.headers["Cache-Control"] = "no-store"
    return staff


def panel_change(staff: Annotated[sa.CurrentStaff, Depends(sa.require_csrf)]) -> sa.CurrentStaff:
    if staff.role not in PANEL_ROLES:
        raise ProblemError(403, "forbidden", "Panel labelling is for counsellors and teachers")
    return staff


def researcher(staff: Annotated[sa.CurrentStaff, Depends(sa.current_staff)]) -> sa.CurrentStaff:
    if staff.role != "researcher":
        raise ProblemError(403, "forbidden", "The research export is for researchers")
    return staff


class LabelIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vignette_id: str = Field(max_length=20)
    ranked_streams: list[str] = Field(min_length=3, max_length=3)


# ------------------------------------------------------------------------------------------ panel
@router.get("/research/vignettes")
def list_vignettes(
    request: Request, staff: Annotated[sa.CurrentStaff, Depends(panel_staff)]
) -> list[dict[str, Any]]:
    with get_engine(request).connect() as conn:
        mine: dict[str, list[str]] = dict(
            conn.execute(
                text("SELECT vignette_id, ranked_streams FROM panel_label WHERE rater_id = :r"),
                {"r": staff.staff_id},
            ).all()
        )
    doc = vignettes()
    streams, _ = frameworks()
    names = {p["id"]: p["name"] for level in streams["by_class"].values() for p in level["paths"]}
    return [
        {
            "id": v["id"],
            "grade": v["grade"],
            "board": v["board"],
            "current_group": names.get(v.get("current_group") or "", v.get("current_group")),
            "riasec": v["riasec"],
            "abilities": v.get("abilities", {}),
            "options": options_for(v),
            "ranked_streams": mine.get(v["id"]),
            "synthetic": bool(doc.get("synthetic")),
        }
        for v in doc["items"]
    ]


@router.post("/research/labels", status_code=201)
def submit_label(
    body: LabelIn, request: Request, staff: Annotated[sa.CurrentStaff, Depends(panel_change)]
) -> dict[str, str]:
    vignette = next((v for v in vignettes()["items"] if v["id"] == body.vignette_id), None)
    if vignette is None:
        raise ProblemError(422, "invalid", "Unknown vignette", errors=[field_error("vignette_id", "unknown")])
    allowed = {o["id"] for o in options_for(vignette)}
    if len(set(body.ranked_streams)) != 3 or not set(body.ranked_streams) <= allowed:
        raise ProblemError(
            422, "invalid", "Rank three different paths", errors=[field_error("ranked_streams", "invalid")]
        )
    with get_engine(request).begin() as conn:
        conn.execute(
            text(
                "INSERT INTO panel_label (vignette_id, rater_id, ranked_streams) "
                "VALUES (:v, :r, CAST(:k AS jsonb)) ON CONFLICT (vignette_id, rater_id) "
                "DO UPDATE SET ranked_streams = EXCLUDED.ranked_streams, at = now()"
            ),
            {"v": body.vignette_id, "r": staff.staff_id, "k": json.dumps(body.ranked_streams)},
        )
    return {"vignette_id": body.vignette_id}


# ------------------------------------------------------------------------------------------ export
def _csv(header: Sequence[str], rows: Iterable[Sequence[Any]]) -> str:
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(header)
    w.writerows(rows)
    return out.getvalue()


README = """Rahyaab research export (FR-85). De-identified; research-consented students only.

participants.csv  participant code, class, board, age band. Board and then age band are "*" where a group
                  was smaller than {k}; anyone still in a smaller group is left out of every file.
results.csv       each participant's latest result: mode, confidence, weeks played, top 3 paths with fit
                  and band, and the model versions that made it.
traits.csv        the trait scores behind that result (interest types R-C, task families SPA-VRB).
labels.csv        counsellor panel labels: vignette, rater code, ranked top 3.
agreement.json    Fleiss' kappa on top 1 (vignettes with 2+ raters); below 0.40 the labels are weak.
Vignettes: {vignettes} ({status}).
Codes are stable across exports and cannot be linked to the app's ids. No names, ids, schools, classes,
districts, dates or free text are included. Keep this file on the research drive only.
"""


@router.get("/research/export")
def research_export(
    request: Request,
    staff: Annotated[sa.CurrentStaff, Depends(researcher)],
    settings: Annotated[Settings, Depends(_settings)],
) -> Response:
    pepper = settings.code_pepper
    with get_engine(request).begin() as conn:
        people = conn.execute(
            text(
                """
                SELECT st.id, st.grade, coalesce(st.board, '') AS board, st.age_band
                FROM student st
                WHERE st.archived_at IS NULL
                  AND st.class_id IS NOT NULL  -- students on their own are left out (AGE_ASSURANCE.md)
                  AND EXISTS (SELECT 1 FROM consent co WHERE co.student_id = st.id
                              AND co.type = 'research' AND co.withdrawn_at IS NULL)
                  AND EXISTS (SELECT 1 FROM consent co WHERE co.student_id = st.id
                              AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL)
                """
            )
        ).all()
        rows = k_anonymous(
            {
                "id": p.id,
                "participant": participant_code(pepper, p.id),
                "grade": p.grade,
                "board": p.board,
                "age_band": p.age_band,
            }
            for p in people
        )
        rows.sort(key=lambda r: r["participant"])
        ids = [r["id"] for r in rows]
        code = {r["id"]: r["participant"] for r in rows}
        results = conn.execute(
            text(
                "SELECT DISTINCT ON (student_id) student_id, mode, confidence, ranked, model_versions, "
                "input_hash, features FROM recommendation WHERE student_id = ANY(:ids) "
                "ORDER BY student_id, created_at DESC"
            ),
            {"ids": ids},
        ).all()
        latest = {r.student_id: r.input_hash for r in results}
        traits = conn.execute(
            text(
                "SELECT student_id, construct, theta, se, model_version, input_hash FROM trait_estimate "
                "WHERE student_id = ANY(:ids) ORDER BY construct"
            ),
            {"ids": ids},
        ).all()
        labels = conn.execute(
            text(
                "SELECT vignette_id, rater_id, ranked_streams FROM panel_label ORDER BY vignette_id, rater_id"
            )
        ).all()
        ip = request.client.host if request.client else "unknown"
        conn.execute(
            text(
                "INSERT INTO audit_log (actor, action, object, ip_hash) "
                "VALUES (:a, 'research.export', :o, :ip)"
            ),
            {"a": str(staff.staff_id), "o": f"participants:{len(rows)}", "ip": digest(ip)},
        )

    def card(ranked: list[dict[str, Any]], n: int) -> list[Any]:
        c = ranked[n] if n < len(ranked) else {}
        return [c.get("stream_id", ""), c.get("fit", ""), c.get("fit_band", "")]

    result_rows = []
    for r in sorted(results, key=lambda r: code[r.student_id]):
        ranked = r.ranked if isinstance(r.ranked, list) else json.loads(r.ranked)
        versions = r.model_versions if isinstance(r.model_versions, dict) else json.loads(r.model_versions)
        features = r.features if isinstance(r.features, dict) else json.loads(r.features or "{}")
        result_rows.append(
            [code[r.student_id], r.mode, r.confidence, features.get("weeks_played", "")]
            + card(ranked, 0)
            + card(ranked, 1)
            + card(ranked, 2)
            + [versions.get("m3", ""), versions.get("irt", ""), versions.get("m2", "")]
        )
    trait_rows = [
        [code[t.student_id], t.construct, round(t.theta, 4), round(t.se, 4), t.model_version]
        for t in sorted(traits, key=lambda t: (code[t.student_id], t.construct))
        if latest.get(t.student_id) == t.input_hash
    ]
    by_vignette: dict[str, list[str]] = {}
    label_rows = []
    for lab in labels:
        ranked = (
            lab.ranked_streams if isinstance(lab.ranked_streams, list) else json.loads(lab.ranked_streams)
        )
        label_rows.append([lab.vignette_id, participant_code(pepper, lab.rater_id, "R"), *ranked])
        by_vignette.setdefault(lab.vignette_id, []).append(ranked[0])
    kappa = fleiss_kappa(list(by_vignette.values()))
    doc = vignettes()
    agreement = {
        "top1_fleiss_kappa": None if kappa is None else round(kappa, 4),
        "vignettes_with_two_or_more_raters": sum(1 for v in by_vignette.values() if len(v) >= 2),
        "weak": kappa is None or kappa < WEAK_KAPPA,
        "rule": "Fleiss' kappa on each vignette's top 1; labels with kappa < 0.40 are weak (SRS 12.6 M3)",
        "vignettes": doc.get("version"),
    }
    files = {
        "README.txt": README.format(k=K, vignettes=doc.get("version"), status=doc.get("status", "")),
        "participants.csv": _csv(
            ["participant", *QUASI], ([r["participant"], *(r[q] for q in QUASI)] for r in rows)
        ),
        "results.csv": _csv(
            [
                "participant",
                "mode",
                "confidence",
                "weeks_played",
                "path_1",
                "fit_1",
                "band_1",
                "path_2",
                "fit_2",
                "band_2",
                "path_3",
                "fit_3",
                "band_3",
                "m3_model",
                "irt_model",
                "ability_model",
            ],
            result_rows,
        ),
        "traits.csv": _csv(["participant", "construct", "theta", "se", "model_version"], trait_rows),
        "labels.csv": _csv(["vignette_id", "rater", "rank_1", "rank_2", "rank_3"], label_rows),
        "agreement.json": json.dumps(agreement, indent=1) + "\n",
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return Response(
        buffer.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="rahyaab-research-export.zip"',
            "Cache-Control": "no-store",
        },
    )
