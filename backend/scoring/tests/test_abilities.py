"""The interim ability scorer (M2 provisional): Rasch EAP with nominal difficulties, first attempts only."""

import math

import pytest

from rahyaab_scoring import abilities
from rahyaab_scoring.abilities import LEVEL_DIFFICULTY, Response, eap, nominal_difficulty, score


def answers(family: str, levels_correct: list[tuple[int, bool]], prefix: str = "x") -> list[Response]:
    return [
        Response(f"{prefix}{family}{i}", family, correct, LEVEL_DIFFICULTY[level])
        for i, (level, correct) in enumerate(levels_correct)
    ]


# The same cases through Naya Shehar's scorer on the phone
# (frontend/mobile/src/game/shehar/assessment/scoring/abilities.ts eap),
# so the server and the game agree on the interim model.
PARITY = [
    ([], 0.0, 0.9995),
    ([(1, True), (2, True), (3, False), (2, True)], 0.3396, 0.7602),
    ([(2, True), (3, True), (4, True), (4, False), (3, True)], 1.1019, 0.7076),
    ([(2, False), (1, False), (1, True), (1, False)], -1.1180, 0.7334),
]


@pytest.mark.parametrize(("levels_correct", "theta", "sd"), PARITY)
def test_eap_matches_the_game_scorer(levels_correct: list[tuple[int, bool]], theta: float, sd: float) -> None:
    t, s = eap((LEVEL_DIFFICULTY[level], ok) for level, ok in levels_correct)
    assert t == pytest.approx(theta, abs=1e-4) and s == pytest.approx(sd, abs=1e-4)


def test_more_right_answers_and_harder_items_give_a_higher_score() -> None:
    weak = score(answers("NUM", [(1, False), (2, False), (1, True), (1, False)]))
    mid = score(answers("NUM", [(2, True), (3, False), (2, True), (3, False)]))
    strong = score(answers("NUM", [(3, True), (4, True), (4, True), (4, False)]))
    values = [s.families["numerical"].theta for s in (weak, mid, strong)]
    assert values == sorted(values) and values[0] < 0 < values[2]


def test_only_the_first_attempt_counts_and_a_skip_is_missing_data() -> None:  # FR-27
    base = answers("LOG", [(2, True), (2, True), (2, True)])
    retried = [
        *base,
        Response("retry", "LOG", False, 0.0, attempt=1),
        Response("retry", "LOG", True, 0.0, attempt=2),
    ]
    skipped = Response("skip", "LOG", False, 0.0, skipped=True)
    s = score([*retried, skipped])
    # The retry's second try is ignored, and the skip is not counted at all.
    assert s.families["logic"].items == 4 and s.families["logic"].correct == 3
    again = score([*retried, Response("retry", "LOG", True, 0.0)])  # the same item played again later
    assert again.families["logic"].correct == 3


def test_a_family_needs_enough_items_and_unknown_families_are_ignored() -> None:
    s = score([*answers("PLN", [(2, True)] * 3), *answers("XYZ", [(2, True)] * 6)])
    assert s.families == {}
    assert s.theta() == {name: None for name in abilities.FAMILY_NAMES.values()}
    measured = score(answers("PLN", [(2, True)] * abilities.MIN_ITEMS))
    assert set(measured.families) == {"planning"}
    assert measured.theta()["planning"] == measured.families["planning"].theta


def test_nominal_difficulty_from_either_game() -> None:
    assert [nominal_difficulty(level) for level in (1, 2, 3, 4)] == [-1.5, -0.5, 0.5, 1.5]
    assert nominal_difficulty(None, 1) == -1.5 and nominal_difficulty(None, 6) == 1.5  # Valley's 1-6
    assert nominal_difficulty(None, 3.5) == 0.0
    assert nominal_difficulty(9, 99) == 0.0 and nominal_difficulty(True, None) == 0.0


def test_scores_are_finite_and_rounded() -> None:
    s = score(answers("SPA", [(4, True)] * 12)).families["spatial"]
    assert math.isfinite(s.theta) and s.theta < 4 and s.sd > 0
    assert s.theta == round(s.theta, 4)
