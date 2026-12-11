# RFC-0006: Course suggestions, progress and learning checks

| | |
|---|---|
| **Status** | Accepted in part, 9 Dec 2026 (FR-111 to FR-114 built). Changes from the draft: Skill Lab progress and learning-check answers stay on the phone (no upload); My courses uses its own small API, not game events; quizzes exist for Pre-Medical and Pre-Engineering only and are drafts until a subject teacher reviews them |
| **Author(s)** | Hamza Butt |
| **Reviewers** | Zahid, Daniyal, supervisor (changes scope) |
| **Created / decided** | 2026-12-09 / — |
| **Requirements** | Proposed FR-109 to FR-114 (added to the SRS when accepted); NFR-03 (sources and dates); ADR-0007, ADR-0011 |

## Summary

After the results, Rahyaab suggests real courses for each of the student's paths: free first, "start now" before "for later", with the reason shown. The student can save a course and mark it started or finished.

Rahyaab cannot see inside other sites, so it does **not** claim to track outside progress. Instead it:
- records what the student says;
- records what a teacher (school path) or parent (individual path) confirms;
- measures **what the student actually knows and can do** with its own short checks at three depths, plus practical tasks built on the Skill Labs and free simulations.

The same design works for online and physical courses.

Research and sources: `docs/research/reports/Course recommendations Pakistan.md`.

## Motivation

- Students asked "what do I do next?" after seeing their paths. The Blueprint's last slide has no concrete next step.
- The supervisor asked for course suggestions from credible government, NGO, university and global sources, with progress tracking and tests of understanding and practical skill.
- Research (9 Dec 2026) found that:
  - no provider gives third parties access to a learner's progress (Khan Academy closed its API in 2020; British Council has no tracking);
  - certificates and badges carry real names, which the nickname-only design forbids (ADR-0011).

## Proposal

### 1. Course data (FR-109)

**File:** `design/game/frameworks/courses.json`, bundled into the app like `careers.json`, so it works offline. Each course has:

| Field | Example | Notes |
|---|---|---|
| `id`, `title`, `provider`, `provider_type` | `khan_pk`, …, `nonprofit` | `government`, `university`, `ngo`, `nonprofit`, `company` |
| `summary` | one Grade 6 sentence | Shown on the card |
| `paths` | `["pre_medical", "medicine"]` | Path ids from `streams.json`; CI checks they exist |
| `start` | `now` or `later` | `later` = after Matric, after Inter, or at 18 |
| `min_age`, `min_class` | `13`, `8` | `null` when not stated by the provider |
| `cost` | `free`, `free_learn_paid_certificate`, `paid`, `unknown` | Paid and unknown are never ranked first; unknown (fee not published) never passes "Free only" |
| `cost_note` | "PKR 80,000 listed for 2026" | When `paid` or `unknown` |
| `mode`, `cities` | `online`, `physical`, `both`; `["Lahore"]` | |
| `language` | `["en", "ur"]` | |
| `for` | `everyone` or `girls` | Shown as a label, never used to filter (no gender is collected) |
| `practical` | `true` for labs and simulations | Drives the "Try it" badge |
| `teacher_tools` | `khan_class`, `code_org_section` or `null` | Tells a school what it can use to watch progress |
| `url` | provider page | Plain link, no tracking parameters |
| `verification`, `source`, `source_url`, `last_verified`, `check_with` | as in `streams.json` | `tools/check_courses.py` fails CI when a rule breaks |

### 2. Personal suggestions and "why" (FR-110)

Suggestions are worked out **on the phone** for each student (`frontend/mobile/src/library/courses.ts`), from data the phone already has. Two students in the same stream get different lists. Nothing new leaves the phone, and it works offline.

**Profile tags on each course** (checked by `tools/check_courses.py`):
- `types`: the interest types it suits;
- `level`: 1 beginner, 2 intermediate, 3 university level;
- `style`: self-paced, team or classroom;
- `certificate`: true only when the provider says so;
- `after`: good courses to do first.

**Rules:**

| Input | From | Effect |
|---|---|---|
| Top 3 ranked paths | Result | Only courses for these paths; +3, +2, +1 by path rank |
| Class (and an age estimate of class + 5) | Profile | Course needs a higher class or age, or is `start: later` → shown under "Later" |
| Two strongest interest types | Result (`top_interests`) | +1 for each type the course suits |
| Work values | Value moments | +0.5 when the course fits: independence → self-paced; relationships → team or classroom; support → classroom or teacher tools; recognition → certificate; achievement → practical |
| Finished courses | My courses (FR-111) | Not suggested again; a course that lists one in `after` gets +1.5 ("next step") |
| Level | Class | −2 when the course is above the class's level (beginner up to class 9, intermediate in class 10) |
| Cost | Course | +1 free, +0.5 free to learn with a paid certificate, 0 paid |
| The student's own filters | Choices on the phone | "Free only" removes paid; "Online only" removes physical-only |

Ties keep the file's order. The app shows the top 5 "start now" and the top 3 "later".

**Reason line:** every card lists what matched, starting with the path, for example "For Pre-Medical · Suits your Investigative and Realistic side · Self-paced, as you like · Free". Text comes from `en.json`.

**What it never uses:**
- gender (not collected);
- school or device data;
- ability to pay. A paid course is never ranked above an equally good free one.

Suggestions never change the path results.

**Later:** learning-check results (FR-112) add "practise this" suggestions. A low "I can use it" bar on a topic lifts practical courses on that topic.

**Where it shows:**
- the path page ("Courses to try");
- the career page;
- a new Blueprint slide.

### 3. My courses (FR-111)

- The student saves a course and marks it **saved**, **started** or **finished**.
- This is stored on the phone (kv, per student, like value picks) and sent as `course_status` events through the normal outbox (RFC-0002). Only course id, status and time are sent.
- **School path:** the teacher's dashboard shows counts per class and per nickname ("started 3, finished 1"). The teacher can tick **"confirmed"** (saw the certificate or knows the student attended) for a nickname and course. The confirmation is stored as who confirmed and when. No certificate is stored, uploaded or photographed.
- **Individual path (with FR-108):** the parent link page can confirm in the same way.

### 4. Learning checks: depth of understanding (FR-112)

- **A check per topic, not per outside course:** about 9 questions, 3 at each depth:

  | Depth | Plain label | Example (circuits) |
  |---|---|---|
  | Remember | "I know it" | What does a fuse do? |
  | Understand | "I get it" | Why does a thicker wire heat less? |
  | Apply | "I can use it" | This room has 3 heaters on one 10 A socket. What happens and why? |

- **Linking:** each course lists the topics it covers (`topics` in courses.json). Checks are written once per topic and reused by every course on that topic. This is how one check serves Khan, Sabaq and a TEVTA class alike.
- **Before and after:** taken when the student saves a course (before) and when they mark it finished (after). The result is shown as three bars and a sentence ("You can now use this, not just remember it"). It is never a grade, never compared with other students, and never part of the path fit score (like value moments: words, not ranking).
- **Format:**
  - items live in a content pack (RFC-0001), so they are versioned and checked in CI;
  - each item has a `depth`, a `topic`, an answer key and a one-line explanation shown after answering;
  - scoring is the share correct per depth, needing at least 2 items per depth before a bar is shown.

  Later, the same items can be calibrated with the M1 IRT work.

### 5. Practical checks (FR-113)

- **In-app labs:** the Skill Labs (`archive/games/G4-skill-labs`: algebra scale, chemical balance, solar circuit, bug hunter, logic grid, triage, dispatch memory, spatial net, family talk, mindset lab) become game modules under the game–app contract (RFC-0005).
  - Each lab level is tagged with topics.
  - Finishing a level at "apply" depth counts as a practical check for that topic.
- **Outside simulations:** a check can point to a free PhET simulation. The student runs it and then answers 3 questions that can only be answered by doing it (for example "What happened to the current when you doubled the battery?"). No data comes back from PhET; the answers are the evidence.
- **Physical courses:** a short practical task list per topic (for example first aid: recovery position, CPR rhythm) that the **trainer or teacher** ticks in the dashboard. The student cannot tick it alone.

### 6. Physical courses: what is possible

| Need | MVP (this design) | Later (needs agreements) |
|---|---|---|
| Did they attend? | Teacher or parent confirmation | A one-time batch code from the provider, typed by the student |
| Did they learn? | Rahyaab check before and after (FR-112) | The same |
| Can they do it? | Trainer-ticked task list (FR-113) | Provider's own assessment result, shared with consent |

### 7. Concept map for labs and checks (FR-114)

- **File:** `design/game/frameworks/concepts.json` lists, for each path group (pre-medical, pre-engineering, ICS, commerce, humanities, technical), 6–10 core topics from the national curriculum. Each topic names its source chapter or SLO.
- **One map feeds three things:**
  - which Skill Lab levels exist;
  - which checks are written;
  - which courses are tagged with which topics.
- **CI rule:** every topic has a source and at least one course.

## Security, privacy and accessibility

- **No new personal data.** Course status and check answers are tied to the pseudonymous student id, like game events. Real names, certificates, badge links and provider accounts are never collected (ADR-0011).
- **Outside links** open in the system browser. Nothing about the student is sent, and there are no referral codes (ADR-0007).
- **Providers' own terms:** a school that runs a Khan or Code.org class does so under that provider's terms. Rahyaab does not create those accounts.
- **Consent:**
  - course events follow the existing consent rules; nothing uploads before consent;
  - check results that leave the phone are research data only for consented students (research consent);
  - for non-consented students, checks stay on the phone.
- **Teacher confirmation is audited:** who confirmed, which nickname and course, and when (NFR-37 style audit row).
- **Accessibility:**
  - questions are Grade 6 English with Listen buttons;
  - no timers;
  - labs keep their existing accessible modes;
  - every control has a label.

## Alternatives

- **Scrape provider dashboards, or use Khan's internal API:** rejected. It is fragile, against providers' terms, and needs student logins.
- **Certificate upload with OCR:** rejected. Certificates carry real names and photos of documents (ADR-0011).
- **Credly badge verification:** rejected for minors. A badge URL reveals the real name.
- **Courses filtered by gender:** rejected. Rahyaab does not collect gender, and filtering would steer students by stereotype.
- **Grades for checks:** rejected. Checks show depth for the student's own growth, not a score to rank.

## Rollout and testing

| Step | What | Tests |
|---|---|---|
| 1 | `courses.json` + `tools/check_courses.py` in CI | Script self-test; CI job |
| 2 | Personal ranking (`courses.ts`, done 9 Dec 2026) and "Courses to try" on path, career and Blueprint pages, with reason lines | TC-COURSE-01 (ranking), TC-COURSE-02 (filters and labels), TC-COURSE-03 (works offline), TC-COURSE-07 (personal) |
| 3 | My courses (kv + `course_status` events); dashboard counts and confirmation | TC-COURSE-04 to TC-COURSE-06; API tests |
| 4 | `concepts.json` and the first check pack (2 path groups) | TC-CHECK-01 (depth scoring), TC-CHECK-02 (no bar under 2 items) |
| 5 | Skill Labs as game modules, tagged by topic | Contract tests from RFC-0005 |
| 6 | Trainer task lists for physical courses | API + dashboard tests |

No feature flag is needed: each step is additive.

## Addendum: Courses from your school (FR-115, 10 Dec 2026)

Schools often have courses the bundled list cannot know: their own clubs and lab classes, a partner's course, or a platform they pay for. While its pilot or institution licence is active, a **school admin** adds such courses on the dashboard (D-14, at most 50). Teachers cannot add them, so one person answers for the links shown to children.

- **What is stored:** school content only: name, who runs it, a summary, an https link (tracking codes removed), where, cost (free, paid by the school, or paid), paths, lowest class, which classes, and topics from the topic map. No student data. Every change is audit-logged.
- **What students see:** a separate "From your school" section on the path page for their own class, never ranked with the bundled list (FR-110 never uses school data). The list is cached on the phone, so it shows offline.
- **My courses:** students can save these courses; teachers confirm them as usual. A school course's id is `school_` plus 32 hex digits. Removing a course only hides it, so a student's list keeps its title and confirmation.
- **When the plan ends:** students stop seeing the courses and the admin cannot add or change them; nothing is deleted, so a renewal brings them back.
- **Still needs the supervisor's OK** (a scope change); built so it can be shown.

## Addendum: Skill Labs v2, practicals (10 Dec 2026)

Hamza found the labs after week 4 too basic and toy-like. Skill Labs v2 rebuilds the science and computing labs as
real practicals for Class 11–12 Pre-Medical, Pre-Engineering and ICS (the 20 topics in `concepts.json`), in a lab
notebook style drawn in code (no generated images).

- **Method:** set up the apparatus, take readings (with small, repeatable noise per student), fill a table, plot
  a graph, work out the answer with units, compare with the accepted value. A wrong set-up gives a wrong reading
  and says why, not "try again". Every experiment is open, in any order.
- **Kit:** `labs/kit` (bench shell, readouts, steppers, number fields, results table, graph, lab maths). Labs use
  the app theme (light, dark, high contrast), not their own bright themes.
- **Built so far (stage 1):** the hub as a plain list, and the Circuits bench (Ohm's law, series and parallel,
  charging a capacitor), which replaces the Solar lab (`solar` → `circuits` in the topic map).
- **Planned:** Mechanics and waves, photoelectric effect, wet chemistry (titration, rates, equilibrium), molecule
  builder, microscope and food tests, genetics and body systems, code and systems studio; then the quizzes get the
  same look and practical questions, and ICS gets a quiz pack.
- **Not scored:** labs never feed path fit, so nothing here changes a result.
- **Needs a subject teacher's review** before the pilot, like the quiz packs (open question 2).

## Open questions

1. Supervisor: are the checks part of the research measures (they would need ethics approval as a new instrument), or product-only?
2. Who writes and reviews the check questions per path group? The proposal is one subject teacher per group, reviewing before the pilot.
3. **City picker for physical courses:** keep the city on the phone only (proposed), or let schools set a default city?
4. Supervisor: may work values order courses? Until now values were words only and never ranked anything (FR-92).
5. Re-check cadence for `courses.json`: every 6 months, or before each school term?
