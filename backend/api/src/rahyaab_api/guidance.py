"""The class stage of a stored result in words, for the family report and the teacher's review.

A result stores codes and ids (rahyaab_scoring.stages); the app words them from en.json `stage.*`, this file
words the same codes about the student. Both readers must see the same facts, so a code added in stages.py is
added in both (test_stages_api.py and format.test.ts check every code). Unknown codes are left out.
"""

from __future__ import annotations

from typing import Any

from rahyaab_api.routers.results import display_names, stage_data

TITLES = {
    "explore": "Interests worth exploring",
    "subjects": "Subject groups that could suit {who}",
    "stream": "Streams that could suit {who}",
    "continue": "{who}'s stream, and interests to grow",
    "summary": "{who}'s strongest interests",
}
RELATED = {
    "explore": "Subject groups to ask about",
    "subjects": "Related interests",
    "stream": "Related interests",
}
ACADEMIC = {
    "explore": "Nothing has to be decided yet.",
    "ask_school": "Ask if the school offers this group on your board.",
    "current_group": "{who} is in this group now.",
    "group_change": "{who} would have to change group.",
    "entry_met": "{who}'s Matric group fits this stream.",
    "entry_check": "Ask the college if it takes {who}'s Matric group.",
    "science_expected": "It seems to need a Science group at Matric, but we have no official rule. "
    "Ask the college first.",
    "needs_biology": "It needs Biology at Matric, which {who}'s group does not have.",
    "group_unknown": "We do not know {who}'s Matric group, so ask the college if it fits.",
    "o_level": "Check the subjects and the IBCC rules with the school.",
    "current_stream": "{who} is in this stream now.",
    "in_stream": "{who}'s stream already covers this.",
    "alongside": "{who} can learn this next to the stream, with no need to change.",
    "stream_unknown": "We do not know {who}'s stream yet, so this is about interests only.",
    "interest_only": "Something to read about and try. Nothing has to change.",
}
CONTINUITY = {
    "same_path": "No change and no lost time.",
    "next_step": "A normal next step after Matric.",
    "no_change": "",  # the academic line already says it
    "group_change": "A change is only possible early in class 9. Later it can mean repeating the year. "
    "Ask the school for the last date.",
    "repeat_year": "Getting there could mean taking class 9 again.",
    "stream_change": "A change is only possible early in class 11, if the college agrees, and it can cost a "
    "year. Check with the college and the board first.",
}
LEVELS = {"beginner": "for beginners", "intermediate": "a step further"}
TYPES = {
    "R": "hands-on work",
    "I": "science",
    "A": "creative work",
    "S": "helping people",
    "E": "leading others",
    "C": "organising",
}


def _join(words: list[str]) -> str:
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def notes(card: dict[str, Any], who: str) -> list[str]:
    """How a suggestion sits with the student's studies. Empty for results from before the class stages."""
    lines = [
        ACADEMIC.get((card.get("academic") or {}).get("code", ""), "").format(who=who),
        CONTINUITY.get((card.get("continuity") or {}).get("code", ""), ""),
    ]
    area = next((a for a in stage_data()[0]["areas"] if a["id"] == card.get("stream_id")), None)
    if area:
        lines.insert(0, area["about"])
        if (card.get("academic") or {}).get("code") == "explore":
            lines += [f"School subjects: {_join(area['subjects'])}.", f"To try: {area['activities'][0]}."]
    for reason in card.get("reasons", []):
        if reason.get("code") == "joins":
            names = display_names()
            lines.insert(0, f"It joins {_join([names[a].lower() for a in reason['areas'] if a in names])}.")
    return [x for x in lines if x]


def title(guidance: dict[str, Any] | None, who: str) -> str:
    return TITLES.get((guidance or {}).get("stage", ""), "{who}'s paths that fit best right now").format(
        who=who
    )


def _progress(progress: dict[str, Any], who: str) -> list[str]:
    names = display_names()
    lines = []
    if progress.get("previous_group") in names:
        lines.append(f"At Matric, {who} studied {names[progress['previous_group']]}.")
    suggested = [names[i] for i in progress.get("suggested", []) if i in names]
    chosen = names.get(progress.get("chosen") or "")
    if suggested:
        lines.append(f"We suggested before: {_join(suggested)}.")
        lines.append(f"{who} is now in {chosen}." if chosen else f"We do not know what {who} chose.")
    new = [TYPES[t] for t in progress.get("interests_new", []) if t in TYPES]
    if new:
        lines.append(f"New since then: more interest in {_join(new)}.")
    return lines


def sections(guidance: dict[str, Any] | None, who: str) -> list[dict[str, Any]]:
    """Everything below the three cards: [{title, items: [{name, notes}]}]; empty sections are left out."""
    if not guidance:
        return []
    names = display_names()
    stage_doc, courses = stage_data()
    topics = {t["id"]: t["name"] for t in stage_doc["topics"]}
    by_id = {c["id"]: c for c in courses["courses"]}

    def item(card: dict[str, Any]) -> dict[str, Any]:
        return {"name": names.get(card["stream_id"], card["stream_id"]), "notes": notes(card, who)}

    def topic(pick: dict[str, Any]) -> dict[str, Any]:
        starts = [by_id[c["id"]] | {"when": c["when"]} for c in pick["courses"] if c["id"] in by_id]
        lines = [
            f"{'For later' if c['when'] == 'later' else 'Start with'}: {c['title']}." for c in starts
        ] or ["We know no checked course for this yet. Ask the school."]
        return {"name": f"{topics[pick['topic']]}, {LEVELS[pick['level']]}", "notes": lines}

    progress = _progress(guidance["progress"], who) if guidance.get("progress") else []
    found = [
        (RELATED.get(guidance["stage"], "Related fields to explore"), [item(c) for c in guidance["related"]]),
        ("Courses to try", [topic(p) for p in guidance["courses"] if p["topic"] in topics]),
        ("Other directions, to check first", [item(c) for c in guidance["alternatives"]]),
        ("Since earlier classes", [{"name": "", "notes": progress}] if progress else []),
    ]
    return [{"title": heading, "items": items} for heading, items in found if items]
