"""The family report page (P-01, P-01b; FR-66..68, FR-105; ADR-0008, RFC-0004).

    GET /p/{token}              the report, server-rendered (Jinja2, autoescaped), no login, no app
    POST /p/{token}/otp         send a one-time code (links the school sent, FR-126)
    POST /p/{token}/otp/verify  check it
    GET /p/static/{name}        parent.css, parent.js and the design tokens (tokens.css)
    GET /c/{token}              a school's consent request (FR-121): the form opens at once, no code; or the
                                family OK page (P-02) for a student who joined with no class
    POST /c/{token}             the parent's answer, once: approve or reject (a family link: yes, with the
                                guardian tick, no, or take the OK back)

A report link the school sent (share_link.issued_by = 'school') shows nothing about the student until the
parent enters the code emailed to the contact the school has on record (parent_otp.py). Links a student
made are unchanged. A consent link needs no code: whoever holds the emailed link can read and answer the form,
so it works once, for a few days, and is sent only to that address.

Built from the **stored** result the link was made for, never recomputed (TC-SHARE-06). An unknown, expired or
revoked link, a withdrawn consent or an archived student all get the same 410 page. Every response carries a
strict CSP with no inline script or style, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
`Cache-Control: no-store` and `noindex`; there are no CORS headers. The link preview names no child.
Rate limits (RFC-0004): 30 requests a minute per address; 20 unknown tokens in 10 minutes block that address
for 15 minutes. The page works without JavaScript; parent.js adds only Listen (the phone's own voice).
Nothing is kept in the browser: one link shows one child (FR-105), so a shared phone never lists another
child's report.
Entry odds and costs (FR-68) come only from streams.json with a source and a date; otherwise the page says
to ask the school. Talk-together questions are draft copy for the content review.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, cast
from urllib.parse import parse_qs
from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from jinja2 import Environment, FileSystemLoader, select_autoescape
from rahyaab_scoring.interests import is_provisional
from sqlalchemy import Connection, Engine, text
from starlette.concurrency import run_in_threadpool

from rahyaab_api import consent_requests, guidance, notify, parent_otp, people
from rahyaab_api import staff_auth as sa
from rahyaab_api.db import get_engine
from rahyaab_api.problems import ProblemError
from rahyaab_api.ratelimit import digest, hit, peek
from rahyaab_api.routers.results import display_names, frameworks, frameworks_dir
from rahyaab_api.settings import Settings

router = APIRouter(tags=["parent"])

HERE = Path(__file__).resolve().parent.parent / "parent_page"
TEMPLATES = Environment(
    loader=FileSystemLoader(HERE / "templates"),
    autoescape=select_autoescape(enabled_extensions=("html",), default=True),
    trim_blocks=True,
    lstrip_blocks=True,
)
RIASEC = "RIASEC"
PAGE_LIMIT = (30, 60)  # requests per minute per address
UNKNOWN_LIMIT = (20, 600)  # unknown tokens per 10 minutes per address
BLOCK_SECONDS = 900

HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; "
        "form-action 'none'; frame-ancestors 'none'"
    ),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
}

# The family OK page posts its own form, so it may send a form to itself (and nowhere else).
CONSENT_HEADERS = {
    **HEADERS,
    "Content-Security-Policy": HEADERS["Content-Security-Policy"].replace(
        "form-action 'none'", "form-action 'self'"
    ),
}
NOTICE_VERSION = "parent-link-2026-12"
RELATIONS = [("mother", "Mother"), ("father", "Father"), ("guardian", "Guardian")]
FORM_LIMIT = 2048  # bytes: the answer is three short fields

TYPE_WORDS = {
    "R": "hands-on work",
    "I": "science",
    "A": "creative work",
    "S": "helping people",
    "E": "leading others",
    "C": "organising",
}
BAND_WORDS = {"strong": "Strong fit", "good": "Good fit", "worth_a_look": "Worth a look"}
CONFIDENCE_WORDS = {"high": "sure", "medium": "fairly sure", "low": "not sure yet"}
# Draft questions for the content review (FR-68): one per strong interest, plus two for every family.
QUESTIONS = {
    "R": "What have you built, fixed or made with your hands that you were proud of?",
    "I": "What would you like to find out about how things work?",
    "A": "What do you like to draw, write, design or make?",
    "S": "When did you last help someone? How did it feel?",
    "E": "When have you led a group or organised something?",
    "C": "Do you like planning things and keeping them in order? What?",
}
EVERY_FAMILY = [
    "Which subjects do you look forward to, and which ones do you dread?",
    "Who could we ask about {path}: a teacher, a relative or someone who studied it?",
]
STATIC = {
    "parent.css": ("text/css; charset=utf-8", HERE / "static" / "parent.css"),
    "parent.js": ("text/javascript; charset=utf-8", HERE / "static" / "parent.js"),
}


@lru_cache(maxsize=1)
def _costs() -> dict[str, dict[str, Any]]:
    streams, _ = frameworks()
    return {
        p["id"]: p["cost_estimate"]
        for level in streams["by_class"].values()
        for p in level["paths"]
        if p.get("cost_estimate")
    }


# The app's words for the puzzle families (en.json results.family).
FAMILY_WORDS = {
    "spatial": "shape and space",
    "abstract": "pattern",
    "numerical": "number",
    "logic": "logic",
    "planning": "planning",
    "verbal": "word",
}


def _join(words: list[str]) -> str:
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def _reason(nickname: str, reason: dict[str, Any], names: dict[str, str]) -> str:
    types = [TYPE_WORDS[t] for t in reason.get("types", []) if t in TYPE_WORDS]
    code = reason.get("code")
    if code == "interest_match" and types:
        return f"{nickname}'s choices lean towards {_join(types)}, and so does this path."
    if code == "ability_support":
        families = [FAMILY_WORDS[f] for f in reason.get("families", []) if f in FAMILY_WORDS]
        return f"{nickname}'s {_join(families)} puzzles went well." if families else ""
    if code == "marks_support":
        return f"{nickname}'s marks in the subjects it needs are good."
    if code == "keeps_doors_open" and reason.get("doors"):
        return f"It keeps {_join([names.get(d, d) for d in reason['doors']])} open."
    if code == "path_strength" and types:
        return f"It suits people who enjoy {_join(types)}."
    return ""


def _cost_line(path_id: str) -> str | None:
    cost = _costs().get(path_id)
    if not cost:
        return None
    per = "a year" if cost["per"] == "year" else "for the whole course"
    return (
        f"About PKR {cost['min_pkr']:,} to {cost['max_pkr']:,} {per} "
        f"(checked {cost['last_verified']}, source: {cost['source_url']})"
    )


def render_report(
    *,
    nickname: str,
    cards: list[dict[str, Any]],
    questions: list[str],
    confidence: str,
    weeks: int,
    provisional: bool,
    details: dict[str, Any] | None = None,
    stage: dict[str, Any] | None = None,
) -> str:
    return TEMPLATES.get_template("report.html").render(
        nickname=nickname,
        title=guidance.title(stage, nickname),
        sections=guidance.sections(stage, nickname),
        # Costs belong to a choice of group or stream, not to an interest.
        ask_costs=(stage or {}).get("stage") not in ("explore", "continue", "summary"),
        cards=cards,
        questions=questions,
        confidence=confidence,
        weeks=weeks,
        provisional=provisional,
        details=details,
    )


def _gone(asked_by_school: bool = False) -> HTMLResponse:
    html = TEMPLATES.get_template("gone.html").render(asked_by_school=asked_by_school)
    return HTMLResponse(html, status_code=410, headers=HEADERS)


def _too_many() -> HTMLResponse:
    headers = {**HEADERS, "Retry-After": str(BLOCK_SECONDS)}
    return HTMLResponse(TEMPLATES.get_template("busy.html").render(), status_code=429, headers=headers)


def _limited(engine: Engine, ip: str) -> bool:
    """True when this address must wait: blocked after guessing, or too many pages a minute."""
    blocked, _ = peek(engine, f"parent_block:{digest(ip)}", BLOCK_SECONDS)
    if blocked:
        return True
    hits, _ = hit(engine, f"parent_ip:{digest(ip)}", PAGE_LIMIT[1])
    return hits > PAGE_LIMIT[0]


def _count_unknown(engine: Engine, ip: str) -> bool:
    """Counts an unknown token; True when the address has now guessed too often (and is blocked)."""
    misses, _ = hit(engine, f"parent_unknown:{digest(ip)}", UNKNOWN_LIMIT[1])
    if misses > UNKNOWN_LIMIT[0]:
        hit(engine, f"parent_block:{digest(ip)}", BLOCK_SECONDS)
        return True
    return False


_REPORT = text(
    """
    SELECT sl.id, sl.issued_by, st.id AS student_id, st.nickname, st.name_sealed, st.roll_number,
    c.grade, c.section,
           s.name AS school, r.ranked, r.confidence, r.model_versions, r.input_hash, r.features, r.created_at,
           (SELECT rr.id FROM result_release rr WHERE rr.share_link_id = sl.id) AS release_id,
           (SELECT count(DISTINCT gr.week) FROM game_run gr JOIN sitting si ON si.id = gr.sitting_id
            WHERE si.student_id = st.id AND NOT gr.practice AND gr.week > 0
              AND EXISTS (SELECT 1 FROM raw_event re WHERE re.run_id = gr.id AND re.type = 'week_complete')
              AND si.started_at <= r.created_at) AS weeks
    FROM share_link sl
    JOIN student st ON st.id = sl.student_id
    JOIN recommendation r ON r.id = sl.recommendation_id
    LEFT JOIN school_class c ON c.id = st.class_id
    LEFT JOIN school s ON s.id = c.school_id
    WHERE sl.token_hash = :h AND sl.scope = 'report' AND sl.revoked_at IS NULL AND sl.expires_at > now()
      AND st.archived_at IS NULL
      AND EXISTS (SELECT 1 FROM consent co WHERE co.student_id = st.id
                  AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL)
    """
)


def cards_for(ranked: Any, who: str) -> list[dict[str, Any]]:
    """The three path cards in words: also what a teacher reviews before approving (class_hub.py)."""
    names = display_names()
    return [
        {
            "name": names.get(c["stream_id"], c["stream_id"]),
            "band": BAND_WORDS.get(c["fit_band"], ""),
            "reasons": [
                # an interest area is not a path: the same reason, named for what it is
                r.replace("this path", "this area") if c.get("kind") == "area" else r
                for r in (_reason(who, x, names) for x in c.get("reasons", []))
                if r
            ],
            "plan_b": ", ".join(names.get(p, p) for p in c.get("plan_b", [])),
            "cost": _cost_line(c["stream_id"]),
            "notes": guidance.notes(c, who),
        }
        for c in (ranked if isinstance(ranked, list) else json.loads(ranked))
    ]


def evidence_lines(features: Any) -> list[str]:
    """What the stored result was made from, in words; only what the result itself recorded."""
    f = features if isinstance(features, dict) else json.loads(features or "{}")
    lines = []
    if f.get("choices"):
        lines.append(f"{f['choices']} choices in the games, over {f.get('weeks_played', 0)} weeks")
    theta = f.get("theta") or {}
    top = [TYPE_WORDS[t] for t in sorted(theta, key=lambda t: -theta[t])[:2] if t in TYPE_WORDS]
    if top:
        lines.append(f"Strongest interests: {_join(top)}")
    solved = [
        f"{FAMILY_WORDS[name]} puzzles ({a['correct']} of {a['items']} right first time)"
        for name, a in sorted((f.get("ability") or {}).items())
        if name in FAMILY_WORDS and a.get("items")
    ]
    if solved:
        lines.append(_join(solved))
    return lines


# --------------------------------------------------------------------------------------------- code step
def _verify_page(
    conn: Connection,
    token: str,
    student_id: UUID,
    step: str = "send",
    error: str = "",
    status: int = 200,
) -> HTMLResponse:
    html = TEMPLATES.get_template("verify.html").render(
        token=token,
        step=step,
        error=error,
        options=parent_otp.options(conn, student_id) if step == "send" else [],
    )
    return HTMLResponse(html, status_code=status, headers=CONSENT_HEADERS)


def _school_report(conn: Connection, token: str) -> Any:
    """The open report link the school sent, or None. Same conditions as the page itself."""
    row = conn.execute(_REPORT, {"h": sa.token_digest(token)}).one_or_none()
    return row if row is not None and row.issued_by == "school" else None


def _link_problem(engine: Engine, token: str, ip: str, asked_by_school: bool = False) -> Response | None:
    if _limited(engine, ip):
        return _too_many()
    if len(token) != 22 or not token.isascii() or not token.isalnum():
        return _too_many() if _count_unknown(engine, ip) else _gone(asked_by_school)
    return None


async def _form(request: Request) -> dict[str, str]:
    raw = await request.body()
    return {k: v[0] for k, v in parse_qs(raw[:FORM_LIMIT].decode("utf-8", "replace")).items()}


def _send_code(token: str, request: Request, form: dict[str, str]) -> Response:
    engine = get_engine(request)
    ip = request.client.host if request.client else "unknown"
    problem = _link_problem(engine, token, ip)
    if problem is not None:
        return problem
    with engine.begin() as conn:
        row = _school_report(conn, token)
        if row is None:
            return _too_many() if _count_unknown(engine, ip) else _gone()
        channel = form.get("channel", "")
        if channel not in [o["channel"] for o in parent_otp.options(conn, row.student_id)]:
            return _verify_page(
                conn, token, row.student_id, error="Please choose where to send it.", status=422
            )
        if not parent_otp.may_send(engine, row.id, ip):
            return _verify_page(
                conn,
                token,
                row.student_id,
                error="Please wait a little before asking for another code.",
                status=429,
            )
        settings: Settings = request.app.state.settings
        parent_otp.send(
            conn,
            sa.master_key(request),
            settings.code_pepper,
            link_id=row.id,
            student_id=row.student_id,
            channel=cast(notify.Channel, channel),
            release_id=row.release_id,
        )
        return _verify_page(conn, token, row.student_id, step="enter")


def _check_code(token: str, request: Request, form: dict[str, str]) -> Response:
    engine = get_engine(request)
    ip = request.client.host if request.client else "unknown"
    problem = _link_problem(engine, token, ip)
    if problem is not None:
        return problem
    settings: Settings = request.app.state.settings
    code = "".join(form.get("code", "").split())
    with engine.begin() as conn:
        row = _school_report(conn, token)
        if row is None:
            return _too_many() if _count_unknown(engine, ip) else _gone()
        given = (
            parent_otp.check(conn, settings.code_pepper, row.id, code)
            if len(code) == 6 and code.isascii() and code.isdigit()
            else None
        )
        if given is None:
            return _verify_page(
                conn,
                token,
                row.student_id,
                step="enter",
                error="That code didn't work. Check it, or ask for a new one.",
                status=422,
            )
    response = RedirectResponse(f"/p/{token}", status_code=303, headers=HEADERS)
    response.set_cookie(
        parent_otp.COOKIE,
        given,
        max_age=parent_otp.PASS_MINUTES * 60,
        path=f"/p/{token}",
        httponly=True,
        secure=settings.parent_link_base.startswith("https://"),
        samesite="strict",
    )
    return response


@router.post("/p/{token}/otp", response_class=HTMLResponse)
async def report_send_code(token: str, request: Request) -> Response:
    return await run_in_threadpool(_send_code, token, request, await _form(request))


@router.post("/p/{token}/otp/verify", response_class=HTMLResponse)
async def report_check_code(token: str, request: Request) -> Response:
    return await run_in_threadpool(_check_code, token, request, await _form(request))


@router.get("/p/static/{name}", include_in_schema=False)
def static_file(name: str) -> Response:
    if name == "tokens.css":
        body = (frameworks_dir().parents[1] / "tokens" / "tokens.css").read_bytes()
        return Response(
            body, media_type="text/css; charset=utf-8", headers={"Cache-Control": "public, max-age=3600"}
        )
    entry = STATIC.get(name)
    if entry is None:
        return Response(status_code=404, headers=HEADERS)
    media, path = entry
    return Response(path.read_bytes(), media_type=media, headers={"Cache-Control": "public, max-age=3600"})


@router.get("/p/{token}", response_class=HTMLResponse)
def report_page(token: str, request: Request) -> Response:
    engine = get_engine(request)
    ip = request.client.host if request.client else "unknown"
    if _limited(engine, ip):
        return _too_many()
    if len(token) != 22 or not token.isascii() or not token.isalnum():
        return _too_many() if _count_unknown(engine, ip) else _gone()
    with engine.begin() as conn:
        row = conn.execute(_REPORT, {"h": sa.token_digest(token)}).first()
        if row is not None and row.issued_by == "school":
            if not parent_otp.has_pass(conn, row.id, request.cookies.get(parent_otp.COOKIE)):
                return _verify_page(conn, token, row.student_id)
        if row is not None:
            conn.execute(text("UPDATE share_link SET views = views + 1 WHERE id = :i"), {"i": row.id})
            top = list(
                conn.execute(
                    text(
                        "SELECT construct FROM trait_estimate WHERE student_id = :s AND input_hash = :h "
                        "AND construct = ANY(:riasec) AND theta IS NOT NULL ORDER BY theta DESC LIMIT 2"
                    ),
                    {"s": row.student_id, "h": row.input_hash, "riasec": list(RIASEC)},
                ).scalars()
            )
    if row is None:
        return _too_many() if _count_unknown(engine, ip) else _gone()

    versions = row.model_versions if isinstance(row.model_versions, dict) else json.loads(row.model_versions)
    details = None
    who = row.nickname
    if row.issued_by == "school":
        who = people.open_name(row.name_sealed, sa.master_key(request), row.student_id) or row.nickname
        details = {
            "roll_number": row.roll_number,
            "class_name": f"{row.grade}-{row.section}",
            "school": row.school,
            "evidence": evidence_lines(row.features),
        }
    features = row.features if isinstance(row.features, dict) else json.loads(row.features or "{}")
    cards = cards_for(row.ranked, who)
    questions = [QUESTIONS[t] for t in top if t in QUESTIONS] + [
        q.format(path=cards[0]["name"]) if cards else q for q in EVERY_FAMILY
    ]
    html = render_report(
        details=details,
        stage=features.get("guidance"),
        nickname=who,
        cards=cards,
        questions=questions,
        confidence=CONFIDENCE_WORDS.get(row.confidence, ""),
        weeks=int(row.weeks or 0),
        provisional=is_provisional(str(versions.get("irt", ""))),
    )
    return HTMLResponse(html, headers=HEADERS)


# ------------------------------------------------------------------------------------------ family OK
_CONSENT_LINK = text(
    """
    SELECT sl.id, st.id AS student_id, st.nickname,
           (SELECT max(co.granted_at) FROM consent co WHERE co.student_id = st.id
            AND co.type IN ('parent', 'self') AND co.withdrawn_at IS NULL) AS ok_since
    FROM share_link sl JOIN student st ON st.id = sl.student_id
    WHERE sl.token_hash = :h AND sl.scope = 'consent' AND sl.revoked_at IS NULL AND sl.expires_at > now()
      AND st.archived_at IS NULL AND st.class_id IS NULL
    """
)


# A school's consent request that can still be answered (FR-121).
_REQUEST_LINK = text(
    """
    SELECT sl.id, cr.id AS request_id, cr.purpose, cr.terms, st.id AS student_id, st.nickname,
           st.name_sealed, st.roll_number, c.grade, c.section, s.name AS school
    FROM share_link sl
    JOIN consent_request cr ON cr.share_link_id = sl.id
    JOIN student st ON st.id = cr.student_id
    JOIN school_class c ON c.id = cr.class_id
    JOIN school s ON s.id = c.school_id
    WHERE sl.token_hash = :h AND sl.scope = 'consent' AND sl.revoked_at IS NULL AND sl.expires_at > now()
      AND cr.status = 'pending' AND cr.expires_at > now() AND st.archived_at IS NULL
    """
)


def _request_page(request: Request, row: Any, state: str, status: int = 200, **values: Any) -> HTMLResponse:
    facts = {
        "name": people.open_name(row.name_sealed, sa.master_key(request), row.student_id) or row.nickname,
        "roll_number": row.roll_number,
        "class_name": f"{row.grade}-{row.section}",
        "school": row.school,
        "purpose": row.purpose,
        "terms": row.terms,
    }
    html = TEMPLATES.get_template("consent_request.html").render(
        r=facts, state=state, relations=RELATIONS, **values
    )
    return HTMLResponse(html, status_code=status, headers=CONSENT_HEADERS)


def _answer_request(request: Request, engine: Engine, row: Any, form: dict[str, str]) -> Response:
    decision, relation = form.get("decision", ""), form.get("relation", "")
    if decision not in ("yes", "no"):
        return _request_page(request, row, "ask", 422, error="Please press one of the buttons.")
    if relation not in dict(RELATIONS) or form.get("guardian") != "yes":
        return _request_page(
            request,
            row,
            "ask",
            422,
            relation=relation,
            error="Please choose who you are, and tick that you are this student's parent or legal guardian.",
        )
    try:
        with engine.begin() as conn:
            result = consent_requests.decide(
                conn, request_id=row.request_id, link_id=row.id, approve=decision == "yes", relation=relation
            )
    except ProblemError:  # the school's licence has ended
        result = "no_seat"
    return _gone(asked_by_school=True) if result == "gone" else _request_page(request, row, result)


def _consent_page(status: int = 200, **values: Any) -> HTMLResponse:
    html = TEMPLATES.get_template("consent.html").render(relations=RELATIONS, **values)
    return HTMLResponse(html, status_code=status, headers=CONSENT_HEADERS)


def _family_switch(request: Request) -> bool:
    settings: Settings = request.app.state.settings
    return settings.individual_on


@router.get("/c/{token}", response_class=HTMLResponse)
def consent_page(token: str, request: Request) -> Response:
    """Shows the school's request. Never records anything, so a link preview or a mail scanner that opens the
    page changes nothing."""
    return _consent(token, request, None)


@router.post("/c/{token}", response_class=HTMLResponse)
async def consent_answer(token: str, request: Request) -> Response:
    return await run_in_threadpool(_consent, token, request, await _form(request))


def _consent(token: str, request: Request, form: dict[str, str] | None) -> Response:
    engine = get_engine(request)
    ip = request.client.host if request.client else "unknown"
    problem = _link_problem(engine, token, ip, asked_by_school=True)
    if problem is not None:
        return problem
    with engine.begin() as conn:
        asked = conn.execute(_REQUEST_LINK, {"h": sa.token_digest(token)}).one_or_none()
        if asked is not None and form is None:
            conn.execute(text("UPDATE share_link SET views = views + 1 WHERE id = :i"), {"i": asked.id})
    if asked is None:
        if _family_switch(request):
            return _family_link(engine, token, ip, form)
        return _too_many() if _count_unknown(engine, ip) else _gone(asked_by_school=True)
    return (
        _request_page(request, asked, "ask")
        if form is None
        else _answer_request(request, engine, asked, form)
    )


def _family_link(engine: Engine, token: str, ip: str, form: dict[str, str] | None) -> Response:
    """The link a student who joined alone gave their family (individual path). Opening it records nothing:
    it shows the notice and the question or, after an OK, the way to take it back."""
    with engine.begin() as conn:
        row = conn.execute(_CONSENT_LINK, {"h": sa.token_digest(token)}).first()
        sent_by_school = row is None and bool(
            conn.execute(
                text("SELECT 1 FROM share_link WHERE token_hash = :h AND issued_by = 'school'"),
                {"h": sa.token_digest(token)},
            ).first()
        )
        if row is not None and form is None:
            conn.execute(text("UPDATE share_link SET views = views + 1 WHERE id = :i"), {"i": row.id})
    if row is None:
        return _too_many() if _count_unknown(engine, ip) else _gone(asked_by_school=sent_by_school)
    if form is None:
        if row.ok_since is not None:
            return _consent_page(state="granted", nickname=row.nickname, since=f"{row.ok_since:%d %B %Y}")
        return _consent_page(state="ask", nickname=row.nickname)
    decision, relation = form.get("decision", ""), form.get("relation", "")
    # A form with a mistake changes nothing, so the link still works for the next try.
    asking = row.ok_since is None
    if decision not in ("yes", "no", "withdraw"):
        return _consent_page(
            422, state="ask", nickname=row.nickname, error="Please press one of the buttons."
        )
    if decision == "yes" and asking and (relation not in dict(RELATIONS) or form.get("guardian") != "yes"):
        return _consent_page(
            422,
            state="ask",
            nickname=row.nickname,
            relation=relation,
            error="Please choose who you are, and tick that you are this student's parent or legal guardian.",
        )

    with engine.begin() as conn:
        # The link is used up in the same step as the answer: of two answers sent together, only one counts.
        used = conn.execute(
            text(
                "UPDATE share_link SET revoked_at = now() "
                "WHERE id = :i AND revoked_at IS NULL AND expires_at > now() RETURNING id"
            ),
            {"i": row.id},
        ).first()
        if used is None:
            state = "gone"
        elif decision == "yes" and asking:
            _record_ok(conn, row.student_id, relation)
            state = "yes"
        elif decision == "withdraw" and not asking:
            take_back(conn, row.student_id)
            state = "withdrawn"
        else:
            state = "no"
    if state == "gone":
        return _gone()
    return _consent_page(state=state, nickname=row.nickname)


def _record_ok(conn: Connection, student_id: UUID, relation: str) -> None:
    conn.execute(
        text(
            "INSERT INTO consent (student_id, type, method, notice_version) "
            "VALUES (:s, 'parent', 'parent_link', :v)"
        ),
        {"s": student_id, "v": NOTICE_VERSION},
    )
    # The relation is kept only here: the consent row has no column for it, and no contact data exists.
    conn.execute(
        text(
            "INSERT INTO audit_log (actor, action, object) "
            "VALUES ('system:family', 'consent.parent_link', :o)"
        ),
        {"o": f"student:{student_id} relation:{relation}"},
    )


def take_back(conn: Connection, student_id: UUID, actor: str = "system:family") -> None:
    """FR-70: sync stops (the phone's next refresh says `withdrawn`) and report links close; the purge job
    deletes the profile 30 days later."""
    conn.execute(
        text(
            "UPDATE consent SET withdrawn_at = now() WHERE student_id = :s AND withdrawn_at IS NULL "
            "AND type IN ('parent', 'self', 'research', 'teacher_visibility')"
        ),
        {"s": student_id},
    )
    conn.execute(
        text("UPDATE share_link SET revoked_at = now() WHERE student_id = :s AND revoked_at IS NULL"),
        {"s": student_id},
    )
    conn.execute(
        text(
            "UPDATE notification SET status = 'cancelled', payload_sealed = NULL "
            "WHERE student_id = :s AND status = 'queued'"
        ),
        {"s": student_id},
    )
    conn.execute(
        text(
            "INSERT INTO audit_log (actor, action, object) "
            "VALUES (:actor, 'consent.parent_link_withdraw', :o)"
        ),
        {"actor": actor, "o": f"student:{student_id}"},
    )
