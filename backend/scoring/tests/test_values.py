"""Value moments (FR-92): the work values a student picked every time they were offered, as words."""

import json
from pathlib import Path

from rahyaab_scoring.values import chosen_values

DOC = json.loads(
    (Path(__file__).resolve().parents[3] / "design" / "game" / "frameworks" / "work_values.json").read_text(
        encoding="utf-8"
    )
)
ORDER = [v["id"] for v in DOC["values"]]


def test_tc_game_11_each_value_is_offered_twice_and_options_are_written_out() -> None:
    assert 4 <= len(DOC["dilemmas"]) <= 6
    offered = [x for d in DOC["dilemmas"] for x in (d["a"], d["b"])]
    assert all(offered.count(v) >= 2 for v in ORDER)  # FR-92: each value at least twice
    assert all(d["a_text"] and d["b_text"] and d["week"] in {1, 2, 3, 4} for d in DOC["dilemmas"])


def test_tc_game_11_values_picked_every_time_in_list_order_at_most_two() -> None:
    picks = {
        "weekend_job": "relationships",
        "stall_profit": "relationships",  # relationships twice out of twice
        "team_lead": "independence",
        "own_way": "independence",  # independence twice out of twice
        "fair_coach": "support",
        "credit": "recognition",  # one each: not "every time"
    }
    assert chosen_values(picks, DOC["dilemmas"], ORDER) == ["independence", "relationships"]
    assert chosen_values({}, DOC["dilemmas"], ORDER) == []  # nothing played: nothing said
    # A value seen once is never claimed; a pick that is not one of the two options is ignored.
    assert (
        chosen_values({"weekend_job": "relationships", "credit": "astronaut"}, DOC["dilemmas"], ORDER) == []
    )
