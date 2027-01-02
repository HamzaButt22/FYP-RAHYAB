"""Measures the class cache (NFR-09, docs/architecture/CACHING.md): response time, database queries, hit rate.

Not part of the test suite (the name does not start with test_). It needs the same test database:

    uv run pytest -q -s tests/bench_class_cache.py

One class of 40 students is read 200 times per view, the way open dashboards refresh it, first with a cache
that keeps nothing (every request reads the database), then with the real one. Every 20th request comes
after a change in the class. The numbers depend on the computer; the database here is on the same machine, so
a real deployment gains more per avoided query.
"""

import statistics
import time
from typing import Any

from sqlalchemy import event
from test_class_hub_api import Hub, client, hub, jobs, newcomer, room  # noqa: F401 - fixtures

from rahyaab_api.class_cache import ClassCache

STUDENTS, REQUESTS, CHANGE_EVERY = 40, 200, 20


def test_measure(hub: Hub, room: Any) -> None:  # noqa: F811
    class_id, _, _, _ = room
    ids = []
    for n in range(STUDENTS):
        hub.sql("DELETE FROM rate_limit")
        ids.append(newcomer(hub, room, roll_number=str(n + 1), nickname=f"Bench_{n + 1}")["student_id"])
    for i, sid in enumerate(ids):
        hub.sql(
            "INSERT INTO consent (student_id, type, method, notice_version) "
            "VALUES (:s, 'teacher_visibility', 'otp', 'bench'), (:s, 'parent', 'otp', 'bench')",
            s=sid,
        )
        for game_id, total in (("valley-explorer", 9), ("apna-mela", 35), ("naya-shehar", 118)):
            hub.sql(
                "INSERT INTO game_progress (student_id, game_id, status, done_units, total_units) "
                "VALUES (:s, :g, 'in_progress', :d, :t)",
                s=sid, g=game_id, d=i % total, t=total,
            )  # fmt: skip
    app: Any = hub.client.app
    counted = [0]

    def count(*_: Any) -> None:
        counted[0] += 1

    event.listen(app.state.engine, "before_cursor_execute", count)
    print(f"\n{STUDENTS} students, {REQUESTS} requests per row, a change every {CHANGE_EVERY}")
    print(f"{'view':10}{'cache':8}{'median ms':>10}{'p95 ms':>9}{'queries':>9}{'hits':>6}{'misses':>8}")
    for view in ("students", "progress"):
        for label, ttl in (("off", -1.0), ("on", 15.0)):
            app.state.class_cache = cache = ClassCache(ttl_s=ttl)
            hub.client.get(f"/v1/dash/classes/{class_id}/{view}")  # warm the connection, not counted
            cache.hits = cache.misses = counted[0] = 0
            times = []
            for n in range(REQUESTS):
                if n % CHANGE_EVERY == CHANGE_EVERY - 1:
                    hub.sql(
                        "UPDATE game_progress SET done_units = (done_units + 1) % total_units "
                        "WHERE student_id = :s AND game_id = 'apna-mela'",
                        s=ids[n % STUDENTS],
                    )
                start = time.perf_counter()
                r = hub.client.get(f"/v1/dash/classes/{class_id}/{view}")
                times.append((time.perf_counter() - start) * 1000)
                assert r.status_code == 200 and len(r.json()["students"]) == STUDENTS
            p95 = sorted(times)[int(0.95 * len(times))]
            print(
                f"{view:10}{label:8}{statistics.median(times):10.1f}{p95:9.1f}{counted[0]:9}"
                f"{cache.hits:6}{cache.misses:8}"
            )
    event.remove(app.state.engine, "before_cursor_execute", count)
