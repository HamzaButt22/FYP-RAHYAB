# Caching

What is cached, why only that, and what it measured. Requirement: NFR-09. Code: `backend/api/src/rahyaab_api/class_cache.py`. Diagram: `docs/university/fyp1-diagrams/rahyaab-caching.svg`.

## What is cached

The two class lists the dashboard refreshes by itself every 8 seconds while a teacher has them open:
- students and family OK (`GET /v1/dash/classes/{id}/students`);
- game progress (`GET /v1/dash/classes/{id}/progress`).

They are the only pages asked for again and again with the same answer. Each one opens every student's sealed name, so making it is real work.

**Not cached:** sign-in, permissions, a single student, results, the parent pages, anything a student's phone asks for. They are asked for once, or must never be old.

## Why not Redis

The lists are small, one API server runs, and a second service would hold student names in one more place. The cache lives in the memory of each API process. If more servers are added, it still works: each keeps its own copy, and the version below keeps them correct.

## How it stays correct

- Each class has a number, `school_class.data_version`. Database triggers raise it on every change that shows in these lists: a student joins, moves or changes name; consent; a request or message; game progress; a result's release.
- The cached list is kept with that number. On each request the API reads the number first. A different number means the list is made again. It doesn't matter which process, job or command made the change.
- Entries also end after 15 seconds, for the one thing that changes with the clock: a request that expires.
- At most 200 lists are kept. Nothing is written to disk.

## Privacy

The API checks in the database that this person may see this class **before** it asks the cache. The key names one class and one page, so a list can't reach another teacher or class (TC-CACHE-04).

## Measured

`backend/api/tests/bench_class_cache.py`, 1 Jan 2027: one class of 40 invented students, 200 requests per row, a change in the class before every 20th request. Three runs gave the same counts; times are the range of the three medians. Windows 11 development computer, PostgreSQL 16 in Docker on the same machine.

| Page | Cache | Median time | 95% under | Database queries | Hits | Misses | Hit rate |
|---|---|---|---|---|---|---|---|
| Students | off | 10.0 ms | 11.1–11.4 ms | 1,000 | 0 | 200 | – |
| Students | on | 6.9–7.1 ms | 9.2–9.6 ms | 620 | 190 | 10 | 95% |
| Progress | off | 9.7–10.2 ms | 11.3–11.8 ms | 1,000 | 0 | 200 | – |
| Progress | on | 7.0–7.5 ms | 9.6–10.7 ms | 620 | 190 | 10 | 95% |

So: about 30% faster and 38% fewer queries. The gain is modest because sign-in and permission checks still run each time, by design. The hit rate depends on how often a class changes; this test fixes it at one change in 20.

Run it again: `cd backend/api`, then `uv run pytest -q -s tests/bench_class_cache.py` with the test database variables set (`tests/support.py`).
