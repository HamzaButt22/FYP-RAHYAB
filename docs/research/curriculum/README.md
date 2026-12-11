# Curriculum documents (Punjab)

Official Punjab documents for classes 9 and 10, kept for checking topics.

> **The PDFs are not pushed to GitHub** (`.gitignore` excludes them). Keep them on your machine or get them from the team drive.

| File | What |
|---|---|
| `Scheme-of-Studies-SSC.PDF` | Scheme of studies for the Secondary School Certificate (classes 9–10): subjects and groups |
| `Syllabus_9th&10th_(2025_27).pdf` | Syllabus for classes 9 and 10, 2025–27 |

**How they are used now.** The concept map (`design/game/frameworks/concepts.json`, FR-114) cites the National Curriculum of Pakistan 2022–23 progression grids, not these files. Thirteen of its topics are still marked "not yet checked against a board syllabus". These two files are the board documents to check them against. When a topic is checked, put the file and page in its `source` field and run `python tools/check_concepts.py`.

When a file is replaced by a newer version, move the old one to `archive/` and update this table.
