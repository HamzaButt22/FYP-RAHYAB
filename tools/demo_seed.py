"""Demo data for the FYP-1 presentation. LOCAL development database only.

    python tools/dev.py demo            make the demo class (once; refuses if it is already there)
    python tools/dev.py demo --fresh    remove the demo students and forms, then make them again

dev.py runs this inside the API container (`docker exec -i ... python - < tools/demo_seed.py`), so nobody needs
a Python environment on their own computer. It refuses any APP_ENV but development.

What it makes, all invented, in a school of its own ("Rahyaab Demo School", fixed ids):
- class 9-D with a pilot licence and a fixed, easy class code (CLASS_CODE below);
- a teacher of that class. The password is made by dev.py and kept only in the git-ignored
  .demo/demo.json; the authenticator is set up at the first dashboard sign-in, as for every teacher, and kept
  across --fresh runs (the teacher row is never removed);
- six students who join through the running API (class code, name, roll number) and play four weeks, with their
  progress in each game sent as the app sends it (PUT /v1/me/games): every event goes up through
  POST /v1/events:batch with the games' real item ids (the development content pack), so the server checks
  each one exactly as it checks a phone's. Each student's choices follow an invented preference with a little
  noise, and their Naya Shehar puzzles follow an invented ability profile on the game's own staircase, all
  spread over the last four weeks. Their paths come from POST /v1/results/compute (the server's scorer
  and rules engine); nothing about the result is written here. One student's choices are all random, so
  the server answers "not sure about you yet" for them, as it would for a real student;
- one student who stopped after week 2, and one who joined but never played. Their join dates are set to match
  the month of play history, and the jobs worker's flag step (refresh_flags) runs once, so "Stalled" and
  "Not started" come from its own rules;
- a family link for the first student (POST /v1/share-links);
- three recorded consent forms left unclaimed, with fixed claim codes, for the paper way on a phone;
A phone can join the class too. Its family OK comes the real way: on the dashboard the teacher types an email for
the student and sends the form, which arrives in Mailpit (http://localhost:8025).

Nothing here is part of the API or the app. Output: a readable demo sheet, then one line "DEMO_JSON {...}".
"""

from __future__ import annotations

import base64
import json
import os
import random
import secrets
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import UTC, datetime
from typing import Any

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from sqlalchemy import Connection, create_engine, text

from rahyaab_api import staff_auth as sa
from rahyaab_api.codes import code_hash, seal_class_code
from rahyaab_api.jobs import refresh_flags
from rahyaab_api.restricted import load_master_key

API = os.environ.get("DEMO_API_URL", "http://localhost:8000").rstrip("/")
SCHOOL_ID = "de300000-0000-4000-8000-000000000001"
LICENCE_ID = "de300000-0000-4000-8000-000000000002"
CLASS_ID = "de300000-0000-4000-8000-000000000101"
TEACHER_ID = "de300000-0000-4000-8000-000000000301"
TEACHER = "demo.teacher@rahyaab.test"
CLASS_CODE = "DEM-9DK"  # letters without I or O, then letters and digits without 0, 1, I or O
PHONE_SLIPS = {"D-PHONE-1": "DEMP-2222", "D-PHONE-2": "DEMP-3333", "D-PHONE-3": "DEMP-4444"}
PACK = "dev-2026.11.0"  # the development content pack (database/seed/dev_seed.sql); its items are the games'
RIASEC = "RIASEC"
PAIRS = [f"{a}-{b}" for i, a in enumerate(RIASEC) for b in RIASEC[i + 1 :]]
DAY_MS = 24 * 60 * 60 * 1000

# Invented students: nickname, preference (first = liked most), how often a choice goes against it, the
# current group (an id from streams.json by_class["8"], checked against the profile's list), and the weeks played.
STUDENTS: list[tuple[str, str, float, str, int]] = [
    ("Kite_Demo", "ISRACE", 0.08, "matric_science_bio", 4),
    ("Comet_Demo", "RICEAS", 0.10, "matric_science_cs", 4),
    ("Lotus_Demo", "SAECIR", 0.10, "matric_humanities", 4),
    ("Falcon_Demo", "ECSIRA", 0.12, "matric_science_cs", 4),
    ("Breeze_Demo", "AISECR", 1.0, "matric_humanities", 4),  # all at random: the server answers "not sure yet"
    ("Pebble_Demo", "IASRCE", 0.10, "matric_science_bio", 2),  # stopped after week 2: the worker flags "stalled"
]
NOT_STARTED = "Rocket_Demo"  # joined a month ago, never played: the worker flags "not started"
JOINED_DAYS_AGO = 31  # everyone joined before the practice week, which the play history puts 29 days ago
STALLED_EXTRA_DAYS = 3  # the stalled student's weeks happened this much earlier, so the last is >14 days ago

# The week plan (frontend/mobile/src/game/gamePlan.ts): each week a part of Valley Explorer, of Apna Mela and of
# Naya Shehar. Item ids as the bridges send them (valleyBridge.ts, melaBridge.ts, sheharBridge.ts).
VALLEY_ITEMS = {1: "valley_caravan", 2: "valley_workshop", 3: "valley_park_task", 4: "valley_park_role"}
MELA_PICKS = {1: 1, 2: 2, 3: 1, 4: 1}  # festival days played that week (gamePlan untilDay 1, 3, 4, 5)
SHEHAR_COUNTS = {1: 8, 2: 7, 3: 8, 4: 7}  # Naya Shehar's 30 forced choices: every pair twice over 4 weeks
# Naya Shehar's puzzles (sessionPlan: 2 per family a week; 16 per family, items 1-4 level 1 ... 13-16 level 4).
FAMILIES = ("SPA", "ABS", "NUM", "LOG", "PLN", "VRB")
PUZZLES_PER_WEEK = 2
# How often each invented student gets a family right on the first try (abilities count towards the paths).
ABILITY: dict[str, dict[str, float]] = {
    "Kite_Demo": {"NUM": 0.8, "LOG": 0.75, "PLN": 0.75, "VRB": 0.75, "SPA": 0.5, "ABS": 0.55},
    "Comet_Demo": {"NUM": 0.8, "LOG": 0.8, "PLN": 0.6, "VRB": 0.45, "SPA": 0.85, "ABS": 0.8},
    "Lotus_Demo": {"NUM": 0.5, "LOG": 0.5, "PLN": 0.6, "VRB": 0.85, "SPA": 0.4, "ABS": 0.45},
    "Falcon_Demo": {"NUM": 0.85, "LOG": 0.55, "PLN": 0.75, "VRB": 0.6, "SPA": 0.45, "ABS": 0.5},
    "Breeze_Demo": dict.fromkeys(FAMILIES, 0.5),
    "Pebble_Demo": dict.fromkeys(FAMILIES, 0.6),
}


# The steps of each game finished by the end of a week (gamePlan.ts; the units of frontend/mobile/src/game): Valley
# Explorer's stops, Apna Mela's visits and cards (7 a festival day), Naya Shehar's steps. Week 4 is all of them.
UNITS_DONE = {
    2: {"valley-explorer": 5, "apna-mela": 21, "naya-shehar": 59},
    4: {"valley-explorer": 9, "apna-mela": 35, "naya-shehar": 118},
}


def say(line: str = "") -> None:
    print(line, flush=True)


def uuid7(ms: int) -> str:
    value = (ms << 80) | (0x7 << 76) | (secrets.randbits(12) << 64) | (0b10 << 62) | secrets.randbits(62)
    return str(uuid.UUID(int=value))


def minute(ms: int) -> str:
    return datetime.fromtimestamp(ms // 60000 * 60, tz=UTC).strftime("%Y-%m-%dT%H:%MZ")


def call(method: str, path: str, body: Any = None, token: str | None = None, headers: dict[str, str] | None = None):
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(f"{API}/v1{path}", data=data, method=method)
    request.add_header("Accept", "application/json")
    if body is not None:
        request.add_header("Content-Type", "application/merge-patch+json" if method == "PATCH" else "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    for k, v in (headers or {}).items():
        request.add_header(k, v)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310 - local API only
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            return error.code, json.loads(raw or b"null")
        except ValueError:
            return error.code, raw.decode(errors="replace")


def must(expected: int, answer: tuple[int, Any], what: str) -> Any:
    status, body = answer
    if status != expected:
        sys.exit(f"demo seed: {what} answered {status}: {body}")
    return body


def device_key() -> str:
    private = ec.generate_private_key(ec.SECP256R1())
    der = private.public_key().public_bytes(Encoding.DER, PublicFormat.SubjectPublicKeyInfo)
    return base64.b64encode(der).decode()


# ------------------------------------------------------------------------------------------ the play
def picker(prefer: str, noise: float, rng: random.Random):
    """Picks one of the offered types: usually the one liked most, sometimes another at random."""

    def pick(offered: list[str]) -> str:
        if rng.random() < noise:
            return rng.choice(offered)
        return min(offered, key=prefer.index)

    return pick


def passed_over(picked: str, offered: list[str]) -> list[dict[str, str]]:
    """One pick of several options -> one pair per option passed over (frontend/mobile/src/game/picks.ts)."""
    out = []
    for other in dict.fromkeys(offered):
        if other == picked:
            continue
        a, b = sorted((picked, other), key=RIASEC.index)
        out.append({"pair": f"{a}-{b}", "picked": picked})
    return out


class Week:
    """The envelopes (v3.0.0) one week of play sends, run by run, as the app's run.ts makes them."""

    def __init__(self, week: int, practice: bool, started_ms: int) -> None:
        self.week = week
        self.practice = practice
        self.session = uuid7(started_ms)
        self.clock = started_ms
        self.events: list[dict[str, Any]] = []

    def run(self, module: str, steps: list[tuple[str, str | None, dict[str, Any] | None]], last: bool) -> None:
        run_id = uuid7(self.clock)
        mono = 0.0
        seq = 0

        def send(kind: str, item: str | None = None, data: dict[str, Any] | None = None) -> None:
            nonlocal seq, mono
            event: dict[str, Any] = {
                "event_id": uuid7(self.clock),
                "schema_version": "3.0.0",
                "session_id": self.session,
                "run_id": run_id,
                "seq": seq,
                "week": self.week,
                "story_version": f"{module}@1.0.0",
                "content_version": PACK,
                "event_type": kind,
                "monotonic_ms": round(mono, 1),
                "wall_clock_utc_min": minute(self.clock),
                "input_type": "touch",
                "a11y_mode": False,
                "practice": self.practice,
            }
            if item:
                event["item_id"] = item
            if data is not None:
                event["data"] = data
            self.events.append(event)
            seq += 1
            step = random.uniform(4000, 14000)  # a few seconds between taps
            mono += step
            self.clock += int(step)

        send("run_start", None, {"module": module, "contract": "2.1.0"})
        for kind, item, data in steps:
            send(kind, item, data)
        if last:
            send("week_complete", None, {"week": self.week})
        self.clock += 60_000  # a minute between games


def next_item(target: int, used: set[int]) -> int:
    """The next unseen item at the target level, else the nearest level (the game's pickPuzzle order)."""
    for level in (target, target + 1, target - 1, target + 2, target - 2, target + 3, target - 3):
        if 1 <= level <= 4:
            for n in range((level - 1) * 4 + 1, level * 4 + 1):
                if n not in used:
                    return n
    return 0


def puzzles(ability: dict[str, float], rng: random.Random, played: int) -> dict[int, list[Any]]:
    """Each week's puzzle results, as Naya Shehar's bridge sends them: one task_result per puzzle with the
    first attempt as `correct`, every family on the game's staircase (start at level 2, one level up after
    a right answer, one down after a wrong one)."""
    out: dict[int, list[Any]] = {w: [] for w in range(1, played + 1)}
    for family in FAMILIES:
        used: set[int] = set()
        target = 2
        for w in range(1, played + 1):
            for _ in range(PUZZLES_PER_WEEK):
                n = next_item(target, used)
                used.add(n)
                level = (n - 1) // 4 + 1
                correct = rng.random() < ability.get(family, 0.5)
                data = {"family": family, "correct": correct, "solved": True, "attempt": 1 if correct else 2,
                        "level": level, "week": w}
                out[w].append(("task_result", f"shehar_{family}-{n:02d}", data))
                target = max(1, min(4, level + (1 if correct else -1)))
    return out


def four_weeks(
    prefer: str,
    noise: float,
    rng: random.Random,
    now_ms: int,
    played: int = 4,
    shift_days: int = 0,
    ability: dict[str, float] | None = None,
) -> list[Week]:
    """The practice week and weeks 1..`played`, the last one this week (moved `shift_days` earlier)."""
    now_ms -= shift_days * DAY_MS
    pick = picker(prefer, noise, rng)
    shehar_pairs = PAIRS * 2
    rng.shuffle(shehar_pairs)
    weeks: list[Week] = []

    prologue = Week(0, True, now_ms - 29 * DAY_MS)
    prologue.run("ink-story", [], last=False)
    prologue.run("naya-shehar", [], last=True)
    weeks.append(prologue)

    # Their own random sequence, so adding puzzles never changes a student's choices.
    solved = puzzles(ability or dict.fromkeys(FAMILIES, 0.5), random.Random(f"puzzles-{prefer}"), played)
    used = 0
    for w in range(1, played + 1):
        week = Week(w, False, now_ms - (4 - w) * 7 * DAY_MS - rng.randint(2, 30) * 60 * 60 * 1000)
        offered = rng.sample(RIASEC, 3)
        chosen = pick(offered)
        valley = [("choice_made", VALLEY_ITEMS[w], d) for d in passed_over(chosen, offered)]
        week.run("valley-explorer", valley, last=False)
        mela: list[tuple[str, str | None, dict[str, Any] | None]] = []
        for day in range(MELA_PICKS[w]):
            for item in ("mela_stall", "mela_what"):
                offered = rng.sample(RIASEC, 3)
                chosen = pick(offered)
                mela += [("choice_made", item, {**d, "day": w + day}) for d in passed_over(chosen, offered)]
        week.run("apna-mela", mela, last=False)
        shehar = []
        for k in range(SHEHAR_COUNTS[w]):
            a, b = shehar_pairs[used].split("-")
            used += 1
            first, second = (a, b) if rng.random() < 0.5 else (b, a)  # sides swapped half the time
            chosen = pick([first, second])
            pair = f"{a}-{b}"
            shehar.append(("choice_made", f"shehar_FC-W{w}-{k + 1:02d}", {"pair": pair, "picked": chosen, "week": w}))
        week.run("naya-shehar", shehar + solved[w], last=True)
        weeks.append(week)
    return weeks


def upload(token: str, weeks: list[Week], who: str) -> int:
    sent = 0
    for week in weeks:
        result = must(
            200,
            call("POST", "/events:batch", {"events": week.events}, token, {"Idempotency-Key": str(uuid.uuid4())}),
            f"upload week {week.week} for {who}",
        )
        if result["rejected"] or result["deferred"]:
            sys.exit(f"demo seed: the server did not take week {week.week} for {who}: {result}")
        sent += len(result["accepted"])
    return sent


def send_progress(token: str, played: int, who: str) -> None:
    """How far each game is, as the phone sends it: a result needs all three completed (completion.py)."""
    games = [
        {
            "game_id": game,
            "status": "completed" if done == UNITS_DONE[4][game] else "in_progress",
            "done_units": done,
            "total_units": UNITS_DONE[4][game],
        }
        for game, done in UNITS_DONE[played].items()
    ]
    must(200, call("PUT", "/me/games", {"games": games}, token), f"game progress of {who}")


# ------------------------------------------------------------------------------------------ the database
def demo_exists(conn: Connection) -> bool:
    """A class without students is a run that stopped early: it is made again, never reported as ready."""
    return conn.execute(text("SELECT 1 FROM student WHERE class_id = :c"), {"c": CLASS_ID}).first() is not None


def remove_students_and_forms(conn: Connection) -> None:
    conn.execute(text("DELETE FROM student WHERE class_id = :c"), {"c": CLASS_ID})
    conn.execute(text("DELETE FROM consent_slip WHERE class_id = :c"), {"c": CLASS_ID})
    # Fresh counters, so the demo joins and links are never slowed by earlier runs.
    conn.execute(
        text("DELETE FROM rate_limit WHERE key LIKE 'join:ip:%' OR key LIKE 'share\\_%' OR key LIKE 'parent\\_%'")
    )


def make_school(conn: Connection, pepper: str, master_key: bytes, teacher_secret: str) -> None:
    conn.execute(
        text(
            "INSERT INTO school (id, name, district, type, board) VALUES (:id, 'Rahyaab Demo School', 'Rawalpindi', "
            "'private', 'FBISE') ON CONFLICT (id) DO NOTHING"
        ),
        {"id": SCHOOL_ID},
    )
    conn.execute(
        text(
            "INSERT INTO licence (id, kind, school_id, ends_at) VALUES (:id, 'pilot', :s, now() + interval '1 year') "
            "ON CONFLICT (id) DO UPDATE SET ends_at = EXCLUDED.ends_at"
        ),
        {"id": LICENCE_ID, "s": SCHOOL_ID},
    )
    conn.execute(
        text(
            "INSERT INTO school_class (id, school_id, grade, section, code_hash, code_sealed, code_expires_at) "
            "VALUES (:id, :s, 9, 'D', :h, :sealed, now() + interval '90 days') "
            "ON CONFLICT (id) DO UPDATE SET code_hash = EXCLUDED.code_hash, code_sealed = EXCLUDED.code_sealed, "
            "code_expires_at = EXCLUDED.code_expires_at"
        ),
        {
            "id": CLASS_ID,
            "s": SCHOOL_ID,
            "h": code_hash(CLASS_CODE, pepper),
            "sealed": seal_class_code(CLASS_CODE, master_key, uuid.UUID(CLASS_ID)),  # shown on the dashboard
        },
    )
    # Only the Argon2 hash is stored, as for every teacher; the authenticator (MFA) columns are never touched,
    # so a teacher who already set up two-step sign-in keeps it across --fresh runs.
    conn.execute(
        text(
            "INSERT INTO staff_user (id, school_id, email, password_hash, role) "
            "VALUES (:id, :s, :e, :h, 'teacher') "
            "ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash"
        ),
        {"id": TEACHER_ID, "s": SCHOOL_ID, "e": TEACHER, "h": sa.hash_password(teacher_secret)},
    )
    conn.execute(
        text("INSERT INTO staff_class (staff_id, class_id) VALUES (:s, :c) ON CONFLICT DO NOTHING"),
        {"s": TEACHER_ID, "c": CLASS_ID},
    )


def add_slip(conn: Connection, pepper: str, serial: str, claim: str, research: bool) -> None:
    conn.execute(
        text(
            "INSERT INTO consent_slip (class_id, kind, form_serial, claim_code_hash, research_opt_in, "
            "teacher_visibility, notice_version, recorded_by, recorded_at, verified_age_band, expires_at) "
            "VALUES (:c, 'parent', :serial, :h, :research, true, '2026-11', :by, now(), '13-15', "
            "now() + interval '60 days')"
        ),
        {"c": CLASS_ID, "serial": serial, "h": code_hash(claim, pepper), "research": research, "by": TEACHER_ID},
    )


def family_ok(student_id: str, research: bool) -> None:
    """The parent's answer, written straight into the local database: these invented students have no parent."""
    with create_engine(os.environ["DATABASE_URL"]).begin() as conn:
        for kind in ["parent", "teacher_visibility"] + ["research"] * research:
            conn.execute(
                text(
                    "INSERT INTO consent (student_id, type, method, notice_version) "
                    "VALUES (:s, :k, 'parent_link', 'demo')"
                ),
                {"s": student_id, "k": kind},
            )


def join(class_code: str, nickname: str, roll: int) -> dict[str, Any]:
    body = {
        "class_code": class_code,
        "name": nickname.replace("_", " "),  # "Kite Demo": clearly not a real child
        "roll_number": str(roll),
        "grade": 9,
        "birth_year": 2011,
        "birth_month": 3,
        "nickname": nickname,
        "lang": "en",
        "device": {"device_tier": "mid", "os_major": 14, "app_version": "0.1.0", "public_key": device_key()},
    }
    joined: dict[str, Any] = must(201, call("POST", "/auth/student/join", body), f"join {nickname}")
    family_ok(joined["student_id"], research=roll % 2 == 1)
    return joined


# ------------------------------------------------------------------------------------------ main
def main() -> None:
    args = set(sys.argv[1:])
    if os.environ.get("APP_ENV") != "development":
        sys.exit("demo seed: only for a development database (APP_ENV=development)")
    pepper = os.environ["CODE_PEPPER"]
    master_key = load_master_key(os.environ.get("DATA_KEY_WRAPPER_FILE", "/run/secrets/data_key_wrapper"))
    # The demo teacher's password comes from dev.py (it makes it, keeps it in the git-ignored .demo/demo.json and
    # passes it here by environment variable). This script only hashes it: it never prints or returns it.
    teacher_secret = os.environ.get("DEMO_TEACHER_PASSWORD", "")
    if len(teacher_secret) < 12:
        sys.exit("demo seed: run it through `python tools/dev.py demo`, which provides the demo teacher's password")
    engine = create_engine(os.environ["DATABASE_URL"])
    fresh = "--fresh" in args

    with engine.begin() as conn:
        if demo_exists(conn) and not fresh:
            sys.exit("demo seed: the demo class is already there. "
                     "Use `python tools/dev.py demo --fresh` to make it again.")
        remove_students_and_forms(conn)  # no students here unless --fresh; forms of a stopped run may be left
        make_school(conn, pepper, master_key, teacher_secret)
        for serial, claim in PHONE_SLIPS.items():
            add_slip(conn, pepper, serial, claim, research=False)
    now_ms = int(time.time() * 1000)
    out: dict[str, Any] = {"students": []}
    for i, (nickname, prefer, noise, group, played) in enumerate(STUDENTS):
        joined = join(CLASS_CODE, nickname, i + 1)
        token = joined["access_token"]
        profile = must(200, call("GET", "/me/profile", token=token), f"profile of {nickname}")
        if group not in profile["groups"]:
            sys.exit(f"demo seed: group {group} is not offered for class 9 (offered: {profile['groups']})")
        must(200, call("PATCH", "/me/profile", {"current_group": group}, token), f"group for {nickname}")
        rng = random.Random(f"rahyaab-demo-{nickname}")
        shift = STALLED_EXTRA_DAYS if played < 4 else 0
        play = four_weeks(prefer, noise, rng, now_ms, played, shift, ABILITY.get(nickname))
        events = upload(token, play, nickname)
        send_progress(token, played, nickname)
        status, result = call("POST", "/results/compute", token=token)
        entry: dict[str, Any] = {"nickname": nickname, "events": events, "weeks": played}
        if status == 409 and isinstance(result, dict):
            # The server's honest "not yet" (FR-51): too few weeks, or choices with no clear pattern. The app
            # shows it as "Not sure about you yet. One more week?". Kept on purpose: the demo shows it too.
            errors = result.get("errors") or [{}]
            entry.update(confidence=None, top3=[], state=errors[0].get("code") or result.get("code"))
            out["students"].append(entry)
            continue
        if status != 200:
            sys.exit(f"demo seed: paths for {nickname} answered {status}: {result}")
        entry.update(
            confidence=result["confidence"],
            top3=[(c["stream_id"], c["fit_band"]) for c in result["ranked"]],
            puzzles_counted=result.get("tasks_measured", []),
        )
        if i == 0:
            share = {"scope": "report", "recommendation_id": result["id"]}
            link = must(201, call("POST", "/share-links", share, token), "family link")
            entry["family_link"] = link["url"]
        out["students"].append(entry)
    join(CLASS_CODE, NOT_STARTED, len(STUDENTS) + 1)
    out["students"].append(
        {"nickname": NOT_STARTED, "events": 0, "weeks": 0, "confidence": None, "top3": [], "state": None}
    )

    # The joins just happened, but the play history spans the last month: put each join (and the time each
    # student was last seen) where that history says, so the dashboard and the jobs worker's flags read it
    # as a real class would. Only these dates are set here; everything else came through the API.
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                UPDATE student st SET
                  created_at = now() - make_interval(days => :d),
                  last_active_at = coalesce((SELECT max(si.started_at) FROM sitting si WHERE si.student_id = st.id),
                                            now() - make_interval(days => :d))
                WHERE st.class_id = :c AND st.nickname = ANY(:names)
                """
            ),
            {"d": JOINED_DAYS_AGO, "c": CLASS_ID, "names": [s[0] for s in STUDENTS] + [NOT_STARTED]},
        )
    raised, cleared = refresh_flags(engine)  # the jobs worker's own hourly step, run once now
    out["flags_raised"] = raised

    out.update(
        {
            "school": "Rahyaab Demo School",
            "class": "9-D",
            "class_code": CLASS_CODE,
            "phone_claim_codes": list(PHONE_SLIPS.values()),
            "teacher": TEACHER,
        }
    )

    say("Rahyaab demo data is ready (Rahyaab Demo School, class 9-D).")
    say()
    for s in out["students"]:
        if s["top3"]:
            paths = ", ".join(f"{sid} ({band})" for sid, band in s["top3"])
            say(f"  {s['nickname']:<12} {s['events']:>3} events uploaded, confidence {s['confidence']}: {paths}")
            say(f"  {'':<12} puzzles counted: {', '.join(s['puzzles_counted']) or 'none'}")
        elif s.get("state"):
            weeks = f"{s['events']:>3} events, {s['weeks']} weeks"
            say(f"  {s['nickname']:<12} {weeks}, server says: not yet ({s['state']})")
        else:
            say(f"  {s['nickname']:<12} joined, not started")
    say()
    say(f"  Teacher flags raised by the jobs worker's rules: {out['flags_raised']}")
    say(f"  Join on a phone: class code {CLASS_CODE}, any made-up name, a roll number from {len(STUDENTS) + 2} up")
    say("  Family OK for a phone: dashboard, class 9-D, Students and consent: type an email, send the form, open Mailpit")
    say(f"  or, on the phone's Family OK page, a paper slip code: {', '.join(PHONE_SLIPS.values())}")
    say(f"  Family page of {STUDENTS[0][0]}: {out['students'][0]['family_link']}")
    say(f"  Teacher dashboard: {TEACHER}")
    say("  Teacher password: in .demo/demo.json (git-ignored, never printed)")
    say("DEMO_JSON " + json.dumps(out))


if __name__ == "__main__":
    main()
