"""Interim interest scorer, rules engine and top-3 recommendation (FR-45, FR-46, FR-51, FR-56)."""

import json
import random
from pathlib import Path
from urllib.parse import urlparse

import pytest

from rahyaab_scoring import congruence, interests, recommend, rules
from rahyaab_scoring.interests import PAIRS, Choice

FRAMEWORKS = Path(__file__).resolve().parents[3] / "design" / "game" / "frameworks"
STREAMS = json.loads((FRAMEWORKS / "streams.json").read_text(encoding="utf-8"))
SCORING = json.loads((FRAMEWORKS / "scoring.json").read_text(encoding="utf-8"))
SCHEDULE = json.loads((FRAMEWORKS / "pairs.json").read_text(encoding="utf-8"))["target_schedule"]
ORDER = "RIASEC"


def play(prefer: str, rounds: int = 2) -> list[Choice]:
    """Every pair `rounds` times; the type earlier in `prefer` always wins."""
    out = []
    for _ in range(rounds):
        for pair in PAIRS:
            a, b = pair.split("-")
            out.append(Choice(pair, a if prefer.index(a) < prefer.index(b) else b))
    return out


# ------------------------------------------------------------------------------------------ interests
def test_winning_types_score_higher_and_se_shrinks_with_play() -> None:
    few = interests.score(play("IRCSEA", rounds=1))
    many = interests.score(play("IRCSEA", rounds=3))
    assert many.theta["I"] > many.theta["R"] > many.theta["A"]
    assert many.se["I"] < few.se["I"]
    assert many.coverage == 1.0 and few.coverage == 0.5


def test_malformed_choices_are_ignored_and_pairs_are_order_free() -> None:
    s = interests.score([Choice("S-R", "R"), Choice("R-R", "R"), Choice("R-X", "R"), Choice("R-S", "A")])
    assert s.choices == 1 and s.comparisons["R"] == 1 and s.comparisons["S"] == 1
    assert interests.canonical_pair("S-R") == "R-S" and interests.canonical_pair("Q-R") is None


# ------------------------------------------------------------------------------------------ rules
def test_doors_follow_the_gates_with_sources() -> None:
    eng = {d.to: d for d in rules.doors_for("pre_engineering", STREAMS).doors}
    assert eng["engineering"].state == "open" and eng["engineering"].verification == "primary"
    assert eng["engineering"].sources  # a primary gate always names its source
    assert eng["medicine"].state == "closed" and eng["medicine"].route == "additional_subject"


def test_unverified_gates_are_never_stated_as_rules() -> None:
    # No door rests only on an unverified gate since IBCC was read (streams 1.5.0), so mark one unverified here.
    gates = [
        g | {"verification": "unverified"} if g["id"] == "engineering_marks" else g for g in STREAMS["gates"]
    ]
    (door,) = [
        d
        for d in rules.doors_for("pre_engineering", STREAMS | {"gates": gates}).doors
        if d.to == "engineering"
    ]
    assert door.check_with_board and door.state == "extra_step" and door.verification == "unverified"
    (verified,) = rules.doors_for("a_level", STREAMS).doors
    assert not verified.check_with_board and verified.verification == "primary"


def test_biology_requirement_uses_the_current_group() -> None:
    def medicine(group: str | None) -> rules.Door:
        return next(d for d in rules.doors_for("pre_medical", STREAMS, group).doors if d.to == "medicine")

    assert medicine("science_biology").state == "open" and medicine("science_biology").note is None
    assert medicine("science_computer").state == "extra_step"
    assert medicine("science_computer").route == "switch_group_window"
    assert medicine(None).state == "open" and medicine(None).note == "needs_biology_at_matric"


def test_the_profile_group_ids_count_for_biology() -> None:
    # The profile stores a class 9-10 student's Matric group as the class-8 path id (streams.json).
    matric_ids = {p["id"] for p in STREAMS["by_class"]["8"]["paths"]}
    assert {"matric_science_bio", "matric_science_cs", "matric_humanities", "matric_technical"} <= matric_ids
    assert rules.has_biology("matric_science_bio") is True
    assert rules.has_biology("matric_science_cs") is False
    assert rules.has_biology("matric_humanities") is False
    assert rules.has_biology("matric_technical") is None  # varies by board: nothing is assumed


def test_paths_without_gates_have_no_doors_and_are_never_removed() -> None:
    assert rules.doors_for("tech_vocational", STREAMS).doors == ()


# ------------------------------------------------------------------------------------------ top-3
def context(weeks: int = 4) -> recommend.Context:
    return recommend.Context(grade=9, weeks_played=weeks)


def test_top3_cards_are_complete() -> None:  # FR-46, FR-53
    r = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING)
    assert r.mode == "inter" and len(r.ranked) == 3
    assert len({c["stream_id"] for c in r.ranked}) == 3
    fits = [c["fit"] for c in r.ranked]
    assert fits == sorted(fits, reverse=True)
    for card in r.ranked:
        assert card["fit_band"] in {"strong", "good", "worth_a_look"}
        assert 2 <= len(card["reasons"]) <= 3
        assert len(card["plan_b"]) >= 1 and card["stream_id"] not in card["plan_b"]
    assert r.provisional and r.confidence in {"medium", "low"}  # never "high" before the pilot


def test_an_investigative_realistic_student_gets_science_paths() -> None:
    r = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING)
    assert r.ranked[0]["stream_id"] in {"pre_engineering", "pre_medical", "ics", "general_science"}
    assert any(x["code"] == "interest_match" for x in r.ranked[0]["reasons"])


def test_reasons_come_only_from_stored_contributions() -> None:  # FR-56
    r = recommend.recommend(play("SAECRI"), context(), STREAMS, SCORING)
    for card in r.ranked:
        codes = {x["code"] for x in card["reasons"]}
        if "ability_support" in codes:
            assert "ability" in r.contributions[card["stream_id"]]
        assert "ability_support" not in codes  # no task results yet, so no ability claims


def test_too_little_play_gives_no_ranking() -> None:  # FR-51
    with pytest.raises(recommend.InsufficientEvidence) as e:
        recommend.recommend(play("IRCSEA", rounds=1)[:5], context(), STREAMS, SCORING)
    assert e.value.reason == "low_coverage"


def test_after_the_extra_week_the_result_always_opens_with_low_confidence() -> None:  # FR-51
    r = recommend.recommend(play("IRCSEA", rounds=1)[:5], context(weeks=5), STREAMS, SCORING)
    assert len(r.ranked) == 3 and r.confidence == "low"


def test_a_flat_profile_is_not_ranked_by_interest() -> None:
    flat = [Choice(p, p.split("-")[i % 2]) for i, p in enumerate(PAIRS * 2)]
    with pytest.raises(recommend.InsufficientEvidence):
        recommend.recommend(flat, context(), STREAMS, SCORING)


def flipped(prefer: str, flips: int) -> list[Choice]:
    """Round 1 follows `prefer`; round 2 answers the first `flips` of FLIP_ORDER the other way."""
    first = play(prefer, rounds=1)
    changed = set(FLIP_ORDER[:flips])
    second = [Choice(c.pair, other(c) if c.pair in changed else c.picked) for c in first]
    return first + second


FLIP_ORDER = [PAIRS[i] for i in (0, 5, 9, 12, 14, 1, 6, 10)]


def other(c: Choice) -> str:
    return next(t for t in c.pair.split("-") if t != c.picked)


def random_tapper(seed: int) -> list[Choice]:
    """The game's own 30-slot schedule (pairs.json), each answer a coin flip."""
    rng = random.Random(seed)
    return [Choice(f"{s['left']}-{s['right']}", rng.choice((s["left"], s["right"]))) for s in SCHEDULE]


def test_tc_score_13_repeated_pairs_measure_consistency() -> None:  # FR-43
    assert interests.score(play("IRCSEA")).agreement == 1.0
    assert interests.score(flipped("IRCSEA", 5)).agreement == pytest.approx(10 / 15)
    assert interests.score(play("IRCSEA", rounds=1)).agreement is None  # nothing repeated: unknown
    s = interests.score(play("IRCSEA", rounds=1) + play("IRCSEA", rounds=1)[:7])
    assert s.repeated_pairs == 7 and s.agreement is None  # too few repeats to judge
    with pytest.raises(recommend.InsufficientEvidence) as e:
        recommend.recommend(flipped("IRCSEA", 7), context(), STREAMS, SCORING)  # 8 of 15 the same: a coin
    assert e.value.reason == "inconsistent_choices"


def test_tc_score_14_random_tapping_is_not_ranked_and_never_looks_sure() -> None:  # FR-51, NFR-60
    ranked_early, opened = 0, []
    for seed in range(300):
        picks = random_tapper(seed)
        try:
            recommend.recommend(picks, context(), STREAMS, SCORING)
            ranked_early += 1
        except recommend.InsufficientEvidence as e:
            assert e.reason in {"no_clear_pattern", "inconsistent_choices"}
        opened.append(recommend.recommend(picks, context(weeks=5), STREAMS, SCORING))
    assert ranked_early / 300 <= 0.15  # was 100% with the 0.15 minimum alone
    assert sum(r.confidence == "medium" for r in opened) / 300 <= 0.03  # was 98% "fairly sure"
    assert sum(r.ranked[0]["fit_band"] == "strong" for r in opened) / 300 <= 0.03  # was 70% "strong"


def test_tc_score_15_a_clear_consistent_student_is_fairly_sure() -> None:  # FR-43: not the other way round
    clear = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING)
    assert clear.confidence == "medium" and clear.ranked[0]["fit_band"] == "strong"
    wobbly = recommend.recommend(flipped("IRCSEA", 5), context(), STREAMS, SCORING)  # ranked, but 10 of 15
    assert wobbly.confidence == "low"
    # Low confidence: never "strong".
    assert {c["fit_band"] for c in wobbly.ranked} <= {"good", "worth_a_look"}


def test_an_extra_week_result_on_thin_evidence_is_only_worth_a_look() -> None:  # FR-51
    for picks in (play("IRCSEA", rounds=1)[:5], [], random_tapper(1)):
        r = recommend.recommend(picks, context(weeks=5), STREAMS, SCORING)
        assert r.confidence == "low" and {c["fit_band"] for c in r.ranked} == {"worth_a_look"}


def test_the_cut_offs_in_code_match_scoring_json() -> None:
    rules_ = SCORING["confidence"]["interim_rules"]
    assert rules_["rank"]["min_differentiation"] == recommend.RANK_MIN_DIFFERENTIATION
    assert rules_["rank"]["min_agreement"] == recommend.RANK_MIN_AGREEMENT
    assert rules_["medium"]["min_differentiation"] == recommend.MEDIUM_MIN_DIFFERENTIATION
    assert rules_["medium"]["min_agreement"] == recommend.MEDIUM_MIN_AGREEMENT
    assert rules_["min_repeated_pairs"] == interests.MIN_REPEATED_PAIRS


def test_same_inputs_same_hash_and_order_does_not_matter() -> None:  # V7
    a = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING)
    b = recommend.recommend(list(reversed(play("IRCSEA"))), context(), STREAMS, SCORING)
    c = recommend.recommend(play("SAECRI"), context(), STREAMS, SCORING)
    assert a.input_hash == b.input_hash != c.input_hash
    assert a.ranked == b.ranked


# ------------------------------------------------------------------------------------ class modes (FR-50)
@pytest.mark.parametrize(
    ("grade", "mode", "level"),
    [
        (8, "matric", "8"),
        (9, "inter", "9-10"),
        (10, "inter", "9-10"),
        (11, "university", "11-12"),
        (12, "university", "11-12"),
    ],
)
def test_tc_score_18_every_class_ranks_its_own_paths(grade: int, mode: str, level: str) -> None:
    r = recommend.recommend(play("IRCSEA"), recommend.Context(grade=grade, weeks_played=4), STREAMS, SCORING)
    ids = {p["id"] for p in STREAMS["by_class"][level]["paths"]}
    assert r.mode == mode and len(r.ranked) == 3
    assert {c["stream_id"] for c in r.ranked} <= ids  # never a path from another class
    assert all(c["plan_b"] and set(c["plan_b"]) <= ids for c in r.ranked)


def test_tc_score_18_class_8_a_science_minded_student_gets_a_science_group() -> None:
    r = recommend.recommend(play("IRCSEA"), recommend.Context(grade=8, weeks_played=4), STREAMS, SCORING)
    assert r.ranked[0]["stream_id"] in {"matric_science_bio", "matric_science_cs"}
    people = recommend.recommend(play("SAECIR"), recommend.Context(grade=8, weeks_played=4), STREAMS, SCORING)
    assert (
        people.ranked[0]["stream_id"] != r.ranked[0]["stream_id"]
    )  # the interests decide, not the list order


def test_tc_score_19_class_11_12_ranks_university_fields_by_interest() -> None:
    sci = recommend.recommend(play("IRCSEA"), recommend.Context(grade=11, weeks_played=4), STREAMS, SCORING)
    assert {"engineering", "computer_science", "natural_sciences"} & {c["stream_id"] for c in sci.ranked}
    arts = recommend.recommend(play("AESCRI"), recommend.Context(grade=12, weeks_played=4), STREAMS, SCORING)
    assert not {"engineering", "computer_science"} & {c["stream_id"] for c in arts.ranked}


@pytest.mark.parametrize("grade", [7, 13])
def test_classes_outside_8_to_12_are_not_supported(grade: int) -> None:
    with pytest.raises(recommend.NotSupported):
        recommend.recommend(play("IRCSEA"), recommend.Context(grade=grade, weeks_played=4), STREAMS, SCORING)


# ------------------------------------------------------------------------------------------ abilities
def test_measured_abilities_move_the_fit_and_give_a_reason() -> None:
    choices = play("IRCSEA")
    context = recommend.Context(grade=9, weeks_played=4)
    plain = recommend.recommend(choices, context, STREAMS, SCORING)
    strong = recommend.recommend(choices, context, STREAMS, SCORING, {"logic": 1.5, "numerical": 1.5})
    weak = recommend.recommend(choices, context, STREAMS, SCORING, {"logic": -1.5, "numerical": -1.5})

    # General Science lists numerical and logic: strong puzzle results give it a higher fit than weak ones.
    path = next(p for p in STREAMS["by_class"]["9-10"]["paths"] if p["id"] == "general_science")
    theta = interests.score(choices).theta

    def fit(ability: dict[str, float]) -> float:
        return congruence.path_fit(path["id"], theta, path["riasec"], ability, path["abilities"]).fit

    # (Not "higher than with no puzzles": without abilities the fit is interest alone, renormalised.)
    assert fit({"logic": 1.5, "numerical": 1.5}) > fit({"logic": -1.5, "numerical": -1.5})
    assert [c["stream_id"] for c in strong.ranked] != [c["stream_id"] for c in weak.ranked]
    assert any(r["code"] == "ability_support" for card in strong.ranked for r in card["reasons"])
    assert not any(r["code"] == "ability_support" for card in plain.ranked for r in card["reasons"])
    # Weak puzzle results lower the fit but are never given as a reason for a path.
    assert not any(r["code"] == "ability_support" for card in weak.ranked for r in card["reasons"])
    # The ability model is named only when it was used, so results without puzzles keep their input hash.
    assert "m2" not in plain.model_versions and strong.model_versions["m2"].startswith("m2-interim")
    assert strong.input_hash != plain.input_hash != weak.input_hash
    assert recommend.recommend(choices, context, STREAMS, SCORING, {}).input_hash == plain.input_hash


def test_no_ranking_before_week_four() -> None:  # FR-52
    choices = play("IRCSEA")  # clear and complete, but played in fewer than four weeks
    for weeks in (0, 1, 3):
        with pytest.raises(recommend.InsufficientEvidence) as e:
            recommend.recommend(choices, recommend.Context(grade=9, weeks_played=weeks), STREAMS, SCORING)
        assert e.value.reason == "too_few_weeks"
    assert recommend.recommend(choices, recommend.Context(grade=9, weeks_played=4), STREAMS, SCORING).ranked


def test_tc_score_16_the_ability_reason_names_the_puzzles_that_went_well() -> None:
    r = recommend.recommend(
        play("IRCSEA"),
        recommend.Context(grade=9, weeks_played=4),
        STREAMS,
        SCORING,
        {"spatial": 1.5, "planning": -1},
    )
    reasons = [x for card in r.ranked for x in card["reasons"] if x["code"] == "ability_support"]
    assert reasons and all(x["families"] and "planning" not in x["families"] for x in reasons)


# ---------------------------------------------------------------------------------------------- marks
def test_tc_score_17_marks_count_for_the_paths_that_use_those_subjects() -> None:
    choices = play("IRCSEA")
    good = {"biology": 92.0, "chemistry": 88.0, "physics": 85.0}
    r = recommend.recommend(
        choices, recommend.Context(grade=10, weeks_played=4, marks=good), STREAMS, SCORING
    )
    assert "marks" in r.contributions["pre_medical"]
    card = next((c for c in r.ranked if c["stream_id"] == "pre_medical"), None)
    if card is not None:
        assert any(x["code"] == "marks_support" for x in card["reasons"])
    plain = recommend.recommend(choices, recommend.Context(grade=10, weeks_played=4), STREAMS, SCORING)
    assert r.input_hash != plain.input_hash


def test_tc_score_17_every_marks_subject_in_scoring_json_is_a_known_subject() -> None:
    mapping = SCORING["m3_recommender"]["congruence"]["marks_subjects"]
    ids = {p["id"] for level in STREAMS["by_class"].values() for p in level["paths"]}
    mapping = {k: v for k, v in mapping.items() if not k.startswith("_")}
    assert ids <= set(mapping)  # every path of every class says which marks count (FR-50)
    assert set(mapping) <= ids
    assert all(set(v) <= set(congruence.MARKS_SUBJECTS) for v in mapping.values())


BOARD_ONLY = {p["id"]: p["boards"] for p in STREAMS["by_class"]["8"]["paths"] if p.get("boards")}
BOARDS = ("FBISE", "PUNJAB", "SINDH", "KPK", "BALOCHISTAN", "AJK", "OTHER", None)


def test_tc_score_20_board_only_matric_groups_are_suggested_only_on_their_boards() -> None:
    # Punjab: PCTB notification M-49-03/PCTB/2025 and the BISE Lahore SSC syllabus 2025-27 (4 Matric-Tech groups).
    # FBISE: FDE Matric-Tech prospectus 2026-27; AJK: DCRD revised scheme of studies IX-X (March 2025).
    assert BOARD_ONLY == {
        "matric_tech_health": ["PUNJAB"],
        "matric_tech_agriculture": ["PUNJAB"],
        "matric_tech_fashion": ["PUNJAB"],
        "matric_tech_computer": ["PUNJAB"],
        "matric_tech_trade": ["FBISE", "AJK"],
    }
    seen: dict[str, set[str]] = {}
    for prefer in ("SIRCEA", "ASECIR", "RICSAE", "ISRCEA", "AESRIC", "SAIERC", "RCIEAS", "CRIESA"):
        choices = play(prefer)
        for board in BOARDS:
            r = recommend.recommend(
                choices, recommend.Context(grade=8, weeks_played=4, board=board), STREAMS, SCORING
            )
            shown = {c["stream_id"] for c in r.ranked} | {b for c in r.ranked for b in c["plan_b"]}
            wrong = {g for g in shown & BOARD_ONLY.keys() if board not in BOARD_ONLY[g]}
            assert not wrong, (prefer, board, wrong)
            seen.setdefault(str(board), set()).update(shown & BOARD_ONLY.keys())
    assert seen["PUNJAB"] and seen["FBISE"] | seen["AJK"]  # their students can be shown them
    assert not seen["SINDH"] and not seen["KPK"] and not seen["None"]


def test_tc_score_20_biology_in_the_matric_tech_groups() -> None:
    for group in ("matric_tech_fashion", "matric_tech_computer", "matric_tech_trade"):
        assert rules.has_biology(group) is False, group  # no Biology in their schemes of studies
    # Biology (Tech): whether colleges count it as Matric Biology for Pre-Medical is not verified.
    assert rules.has_biology("matric_tech_health") is None
    assert rules.has_biology("matric_tech_agriculture") is None


# ------------------------------------------------------------------------------------------ situations (FR-104)
A_LEVEL_BUNDLES = {"a_level_medical", "a_level_engineering", "a_level_computing", "a_level_humanities"}


def test_tc_edge_13_an_o_level_student_gets_a_level_bundles_not_intermediate_streams() -> None:
    choices = play("ISRCEA")
    for grade in (8, 9, 10):
        r = recommend.recommend(
            choices, recommend.Context(grade=grade, weeks_played=4, situation="o_a_level"), STREAMS, SCORING
        )
        assert r.mode == "alevel"
        assert {c["stream_id"] for c in r.ranked} <= A_LEVEL_BUNDLES
        assert "current_fit" not in r.features  # no Matric group to check
    # An O Level group at class 9 is the same student, with or without the situation.
    by_group = recommend.recommend(
        choices, recommend.Context(grade=9, weeks_played=4, current_group="o_level"), STREAMS, SCORING
    )
    assert by_group.mode == "alevel"


def test_tc_edge_13_bundles_are_only_for_o_level_students_and_follow_ibcc() -> None:
    plain = recommend.recommend(play("ISRCEA"), recommend.Context(grade=9, weeks_played=4), STREAMS, SCORING)
    assert plain.mode == "inter" and not {c["stream_id"] for c in plain.ranked} & A_LEVEL_BUNDLES
    paths = {p["id"]: p for p in STREAMS["by_class"]["9-10"]["paths"]}
    for pid in A_LEVEL_BUNDLES:
        assert paths[pid]["situations"] == ["o_a_level"]
        source = urlparse(paths[pid]["subjects_by_board"]["CAMBRIDGE"]["source_url"])
        assert source.scheme == "https" and source.hostname == "ibcc.edu.pk"
    medicine = {d.to: d for d in rules.doors_for("a_level_medical", STREAMS).doors}["medicine"]
    assert medicine.state == "open"
    assert {d.to: d for d in rules.doors_for("a_level_engineering", STREAMS).doors}[
        "medicine"
    ].state == "closed"


def test_tc_edge_13_the_situation_changes_the_hash_only_when_it_is_set() -> None:
    choices = play("ISRCEA")
    base = recommend.Context(grade=11, weeks_played=4)
    a = recommend.recommend(choices, base, STREAMS, SCORING)
    b = recommend.recommend(
        choices, recommend.Context(grade=11, weeks_played=4, situation=None), STREAMS, SCORING
    )
    c = recommend.recommend(
        choices, recommend.Context(grade=11, weeks_played=4, situation="repeating_class"), STREAMS, SCORING
    )
    assert a.input_hash == b.input_hash != c.input_hash
    assert c.mode == "university"  # TC-EDGE-11: the mode follows the class; no penalty
    assert c.features["situation"] == "repeating_class" and "situation" not in a.features
    assert [x["stream_id"] for x in c.ranked] == [x["stream_id"] for x in a.ranked]


# ------------------------------------------------------------------------- audit safeguards (Phase 2)
def test_audit_m1_005_no_choices_is_never_ready() -> None:
    """score([]) gives neutral zeros; `ready` says they are not evidence (FR-51)."""
    empty = interests.score([])
    assert empty.choices == 0 and not empty.ready
    assert not interests.score(play("IRCSEA", rounds=1)[:20]).ready  # 20 < 24 choices
    assert interests.score(play("IRCSEA", rounds=2)).ready
    assert not interests.estimate([]).ready  # production path: still the count scorer (ADR-0006)
    assert interests.estimate([]).model_id == interests.MODEL_ID


def test_audit_m1_005_no_choices_gives_no_ranking_before_the_extra_week() -> None:
    with pytest.raises(recommend.InsufficientEvidence) as e:
        recommend.recommend([], context(), STREAMS, SCORING)
    assert e.value.reason == "low_coverage"


def test_audit_1_007_no_evidence_at_all_falls_back_to_the_streams_order() -> None:
    """After the extra week with no interests, abilities or marks, the order is streams.json's, never a guess."""
    r = recommend.recommend([], context(weeks=5), STREAMS, SCORING)
    again = recommend.recommend([], context(weeks=5), STREAMS, SCORING)
    offered = [
        p["id"] for p in STREAMS["by_class"]["9-10"]["paths"] if rules.offered_on(p, context(weeks=5).board)
    ]
    assert [c["stream_id"] for c in r.ranked] == offered[:3]
    assert r.ranked == again.ranked and r.input_hash == again.input_hash
    assert r.confidence == "low" and all(c["fit_band"] == "worth_a_look" for c in r.ranked)
    assert r.extras["no_evidence"] is True
    some = recommend.recommend(play("IRCSEA", rounds=1)[:5], context(weeks=5), STREAMS, SCORING)
    assert some.extras["no_evidence"] is False


@pytest.mark.parametrize("prefer", ["SIRCEA", "ISRCAE", "SAIECR", "CEISAR", "AEISCR"])
def test_audit_07_017_a_matric_student_never_gets_an_o_level_path(prefer: str) -> None:
    """P01: "A Level subject bundle (after O Level)" was Plan B (and even a card) for a Matric student."""
    o_level_only = {
        p["id"]
        for p in STREAMS["by_class"]["9-10"]["paths"]
        if any(r.startswith("O Level") for r in p.get("requires", []))
    }
    assert "a_level" in o_level_only
    for grade in (9, 10):
        r = recommend.recommend(
            play(prefer), recommend.Context(grade=grade, weeks_played=4), STREAMS, SCORING
        )
        shown = {c["stream_id"] for c in r.ranked} | {b for c in r.ranked for b in c["plan_b"]}
        assert not shown & o_level_only, (grade, shown)


# ------------------------------------------------------------------------------------------ Plan B
HEALTH_PREFERRED = {
    "pre_medical": {"nursing_diploma_early", "general_science", "a_level_medical"},
    "nursing_diploma_early": {"pre_medical", "general_science"},
    "medicine": {"nursing_allied", "pharmacy", "natural_sciences"},
    "nursing_allied": {"medicine", "pharmacy", "natural_sciences"},
}
ENGINEERING_ROUTES = {"dae", "engineering_technology"}


@pytest.mark.parametrize("path_id", sorted(HEALTH_PREFERRED))
def test_tc_score_27_health_plan_b_is_never_an_engineering_route(path_id: str) -> None:
    group = "11-12" if path_id in {"medicine", "nursing_allied"} else "9-10"
    profiles = {p["id"]: p["riasec"] for p in STREAMS["by_class"][group]["paths"]}
    # The engineering route ranks just after the top 3, so plain similarity would be tempted by it.
    eng = "dae" if group == "9-10" else "engineering_technology"
    rest = [p for p in profiles if p not in {path_id, eng}]
    ranked = [path_id, rest[0], rest[1], eng, *rest[2:]]
    (b,) = recommend._plan_b(path_id, ranked[:3], ranked, profiles)
    assert b not in ENGINEERING_ROUTES
    assert b in HEALTH_PREFERRED[path_id]


def test_tc_score_27_pre_medical_student_never_gets_an_engineering_plan_b() -> None:
    profiles = {p["id"]: p["riasec"] for p in STREAMS["by_class"]["11-12"]["paths"]}
    ranked = [
        "engineering",
        "computer_science",
        "natural_sciences",
        "engineering_technology",
        *(
            p
            for p in profiles
            if p not in {"engineering", "computer_science", "natural_sciences", "engineering_technology"}
        ),
    ]
    (b,) = recommend._plan_b("engineering", ranked[:3], ranked, profiles, current_group="pre_medical")
    assert b not in ENGINEERING_ROUTES


def test_tc_score_27_other_paths_keep_the_most_similar_plan_b() -> None:
    # A Matric student is never offered A Level bundles, so leave them out (a_level_engineering mirrors Pre-Eng).
    profiles = {
        p["id"]: p["riasec"]
        for p in STREAMS["by_class"]["9-10"]["paths"]
        if not p["id"].startswith("a_level")
    }
    ranked = [
        "pre_engineering",
        "ics",
        "icom",
        "dae",
        *(p for p in profiles if p not in {"pre_engineering", "ics", "icom", "dae"}),
    ]
    assert recommend._plan_b("pre_engineering", ranked[:3], ranked, profiles) == ["dae"]


# TC-SCORE-28: the live result uses the calibrated M1 scorer (TIRT-MAP) once taps arrive, with a safe fallback.
def taps(prefer: str, per_type: int = 2) -> list[interests.Rating]:
    """Reaction taps that agree with the preference order: loved the top two types, meh the bottom two."""
    value = {t: 2 if i < 2 else 1 if i < 4 else 0 for i, t in enumerate(prefer)}
    return [interests.Rating(t, value[t]) for _ in range(per_type) for t in ORDER]


def test_tc_score_28_choices_and_taps_use_the_calibrated_tirt_map_model() -> None:
    model = interests.packaged_model()
    assert model is not None and model.model_id.startswith("m1-tirt-map")
    result = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING, ratings=taps("IRCSEA"))
    assert result.model_versions["irt"] == model.model_id
    assert result.provisional is True  # pre-calibrated on simulated answers: still a first look
    assert result.features["interest_model"] == {"id": model.model_id, "estimator": "map", "taps": 12}
    assert result.ranked[0]["stream_id"] in {p["id"] for p in STREAMS["by_class"]["9-10"]["paths"]}
    # the same choices with different taps are different inputs, so they get a different hash
    other_taps = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING, ratings=taps("SEAIRC"))
    assert other_taps.input_hash != result.input_hash


def test_tc_score_28_without_taps_or_below_readiness_it_falls_back_to_m1_counts() -> None:
    counts = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING)
    assert counts.model_versions["irt"] == interests.MODEL_ID
    assert "interest_model" not in counts.features  # results made before TC-SCORE-28 keep their hash
    # ratings given but too few answers for the calibrated model's readiness (30 choices + 6 taps < 40)
    thin = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING, ratings=taps("IRCSEA", 1))
    assert thin.model_versions["irt"] == interests.MODEL_ID
    assert thin.input_hash == counts.input_hash  # a fallback result is exactly the m1-counts result
    no_taps = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING, ratings=[])
    assert no_taps.input_hash == counts.input_hash


def test_tc_score_28_no_parameter_file_falls_back_to_m1_counts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(interests, "packaged_model", lambda: None)
    result = recommend.recommend(play("IRCSEA"), context(), STREAMS, SCORING, ratings=taps("IRCSEA"))
    assert result.model_versions["irt"] == interests.MODEL_ID


def test_tc_score_28_every_current_m1_model_is_provisional() -> None:
    assert interests.is_provisional(interests.MODEL_ID)
    assert interests.is_provisional("m1-tirt-map-2026.12.0")
    assert not interests.is_provisional("m1-tirt-map-2027.06.0-pilot")  # a pilot recalibration would not be
