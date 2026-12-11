"""The API image must carry every design/game/frameworks file the API reads (found by its file name in src/).

Tests run from the repo checkout, where every file exists, so a file missing from the image only shows as a
500 in the container. This caught courses.json and concepts.json on 10 Dec 2026 (FR-111, FR-115).
"""

import re
from pathlib import Path

API = Path(__file__).resolve().parents[1]


def test_every_framework_file_the_api_reads_is_in_the_image() -> None:
    read = {
        m
        for f in (API / "src").rglob("*.py")
        for m in re.findall(r'"([a-z_]+\.json)"', f.read_text(encoding="utf-8"))
    }
    framework_files = {p.name for p in (API.parents[1] / "design" / "game" / "frameworks").glob("*.json")}
    needed = read & framework_files
    assert {"streams.json", "courses.json", "concepts.json"} <= needed
    dockerfile = (API / "Dockerfile").read_text(encoding="utf-8")
    ignore = (API / "Dockerfile.dockerignore").read_text(encoding="utf-8")
    for name in sorted(needed):
        assert f"design/game/frameworks/{name}" in dockerfile, f"{name} is not copied into the API image"
        assert f"!design/game/frameworks/{name}" in ignore, f"{name} is excluded by Dockerfile.dockerignore"
