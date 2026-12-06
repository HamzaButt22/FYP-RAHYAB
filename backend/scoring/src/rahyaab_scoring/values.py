"""Value moments (FR-92, design/game/frameworks/work_values.json): what a student chose in the dilemmas.

Each dilemma offers two of the six O*NET work values; every value is offered twice. With so few picks the
Bradley-Terry scores reduce to win counts, so a value is reported only when it was picked every time it was
offered: words, never numbers, and never part of the fit score (explanations only). The app has the same
function in frontend/mobile/src/game/values.ts.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Mapping, Sequence
from typing import Any

MAX_SHOWN = 2  # SRS 6.5 4a: the top two values in words


def chosen_values(
    picks: Mapping[str, str], dilemmas: Sequence[Mapping[str, Any]], order: Sequence[str]
) -> list[str]:
    """`picks` is dilemma id -> the value picked; returns values picked every time (at least twice), in `order`."""
    offered: Counter[str] = Counter()
    won: Counter[str] = Counter()
    for d in dilemmas:
        picked = picks.get(d["id"])
        if picked is not None and picked in (d["a"], d["b"]):
            offered.update((d["a"], d["b"]))
            won[picked] += 1
    return [v for v in order if offered[v] >= 2 and won[v] == offered[v]][:MAX_SHOWN]
