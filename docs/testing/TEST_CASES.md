# Test cases and acceptance criteria

The concrete cases for the strategy in [`TEST_STRATEGY.md`](TEST_STRATEGY.md).

**Case IDs:**
- **TC-<area>-NN** is a case. Each one names the requirement it proves and the SRS test level it belongs to (T-UNIT, T-INT and so on).
- Automated tests carry the case ID in their name, for example `test_tc_sync_03_duplicate_batch`. That way CI results trace back to this file.

**Columns:**
- **Type:** A = automated, M = manual.
- **P (priority):** 1 = must pass for the release, 2 = should, 3 = nice to have.

## 1. Acceptance criteria for the R1 stories (Gherkin)

```gherkin
Feature: Join and consent (US-02, FR-03–06, NFR-45)
  Scenario: Valid class code, consent already recorded by the school
    Given a class "9-B" with code "RYB-4K2" and roster consent recorded
    When a student enters "RYB-4K2", a name, roll number 10 and birth year 2011
    Then a profile is created with the name encrypted and no phone or email fields
    And the consent state is "granted"
    And the prologue starts

  Scenario: Consent pending
    Given a valid code without recorded consent
    When the student finishes onboarding
    Then Hudhud says "Waiting for your family's OK"
    And play is saved only on the phone
    And no event is sent to the server
    And local events are purged after 30 days without consent

Feature: Play offline without losing anything (US-10, FR-35, FR-36, NFR-31)
  Scenario: A full week in airplane mode
    Given airplane mode is on
    When the student plays Week 1 to the Sunday diary
    And the app is force-closed 5 times at random moments
    Then on relaunch the story resumes at the last choice
    And when the phone goes online every event is accepted exactly once

Feature: Results with reasons (US-11–14, FR-45, FR-46, FR-56)
  Scenario: Blueprint after Week 4
    Given Week 4 is complete and the evidence rule is met
    When the student opens the letter
    Then exactly 3 paths are shown, each with a fit band, 2–3 reasons, doors and at least one Plan B
    And "Why this?" lists the choices, tasks and rules behind the first path
    And the disclaimer "a starting point, not a verdict" is shown

  Scenario: Not enough evidence
    Given pair coverage is below 80%
    When the student asks for results
    Then the app says that one more week is needed, and shows no ranking

Feature: Share with family (US-15, US-16, FR-66, FR-67)
  Scenario: Create and revoke a link
    Given a stored recommendation
    When the student creates a family link and sends it on WhatsApp
    Then the parent sees the report in 3 s or less on 3G
    And when the student revokes the link, the page returns "410 Gone"

Feature: Is your group right for you? (FR-99)
  Scenario: A better fit is behind a closed door
    Given a class 9 student in Science (Computer) with medium confidence
    And Pre-Medical out-fits every open path by at least delta_route
    When the Blueprint opens
    Then "Stay and do well where you are" and the top open paths are shown first
    And a card lists the routes to Pre-Medical, each with its cost, rule source and date
    And "Talk to your family" and "Ask your teacher" are offered

Feature: Guided field help (FR-102, NFR-74)
  Scenario: Wrong class code format
    Given the join screen
    When the student types "RYB-4K" and leaves the field
    Then the field says "Codes have 6 letters and numbers, like RYB-4K2."
    And the message can be read aloud
  Scenario: Unknown code
    When a well-formed code that does not exist is submitted
    Then the student sees the same message as for an expired code, with help to fix it

Feature: Read aloud (FR-96)
  Scenario: English voice missing
    Given no English text-to-speech voice on the phone
    When the student taps the speaker on a scene line
    Then a one-time hint explains how to install the voice
    And no audio or text is sent to any server
```

## 2. Test cases

### 2.1 Onboarding, identity and consent

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-ONB-01 | Removed 16 Nov 2026 (English only, ADR-0016) | — | — | FR-01 (removed) | — | — | — |
| TC-ONB-02 | No identifying fields | Inspect S-03 to S-06 and the join request body | No name, phone, email or photo fields; request matches `JoinRequest` | NFR-44 | T-PRIV | A | 1 |
| TC-ONB-03 | Invalid class code | Enter `RYB-XXX` | Plain error with a fix; no profile created | FR-03 | T-INT | A | 1 |
| TC-ONB-04 | Join rate limits | (a) 11 joins in 15 min with the same device public key; (b) 5 wrong claim codes in an hour from one device, then a classmate's good code; 30 wrong claim codes in one class from many devices; (c) 40 devices joining one valid code from one IP | (a) 11th → `429` with `Retry-After`; (b) claim codes for that class pause for the hour (generic `404`, teacher notified through the audit log) while joins **without** a claim code still work, so one student cannot block a class; (c) all 40 succeed (the per-IP ceiling is 300) | NFR-40, NFR-67 | T-INT | A | 1 |
| TC-ONB-05 | Age gate | Class 7; a birth month and year giving age 12 years 11 months today; the same input one month later | Neutral stop screen and nothing stored for the first two; the third joins. No fixed year limit in the code | FR-04 | T-UNIT | A | 1 |
| TC-ONB-06 | Consent gate on upload | Pending consent → `POST /events:batch` | `403 consent_required`; 0 rows stored | NFR-45 | T-INT-01 | A | 1 |
| TC-ONB-07 | Purge without consent | Pending consent; move the clock forward 15 days | Local events deleted | FR-05 | T-UNIT | A | 1 |
| TC-ONB-08 | Profiles on a shared phone | Create profiles A and B with PINs; switch | Each profile sees only its own data | FR-07 | T-E2E | A | 1 |
| TC-ONB-09 | Re-link to a new phone | Teacher issues a re-link code → use it on phone 2 (or on the same phone after a forgotten PIN) | Profile restored; tokens on phone 1 revoked; the code works once, for 24 hours, and only from staff who can see the student | FR-12 | T-INT, T-E2E | A | 2 |
| TC-ONB-10 | Refresh token reuse | Use an old refresh token again (a) after its replacement has been used, or (b) more than 2 minutes after it was used | `401`; the whole token family revoked | ADR-0011 | T-INT | A | 1 |
| TC-ONB-11 | Lost refresh response | Refresh, drop the response, retry at once with the same token and the same device key | `200` with a new pair; the undelivered pair is revoked; the phone carries on (no re-link) | ADR-0011 | T-INT | A | 1 |
| TC-ONB-12 | PIN lockout | Profile with a PIN: 10 wrong PINs, then the right one; restart the app between tries | Locked after the 10th; the right PIN no longer opens it; the count survives a restart; only the PIN's salted hash is stored | FR-07, ADR-0011 | T-UNIT, T-E2E | A | 1 |
| TC-ONB-13 | Sign out on a shared phone | Profile B signs out (a) online, (b) offline with unsent events | (a) B's saved games, settings, PIN, outbox rows and token are removed; A's are untouched; (b) refused until the events are sent | FR-07 | T-UNIT, T-E2E | A | 1 |

### 2.2 Game loop and tasks

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-GAME-01 | Planner picks | Open the Week 1 planner | 6 options in random positions; exactly 3 can be locked; `plan_committed` logged | FR-18 | T-UNIT | A | 1 |
| TC-GAME-02 | Pair coverage | Run golden playthroughs of all 4 weeks | Each pair ≥ 2, each type ≥ 10 (`pairs.json`) | FR-19, FR-20 | T-PAR-02 | A | 1 |
| TC-GAME-03 | No timer, no wrong feedback | Inspect every task screen | No countdown, no "wrong", no score | FR-17 | T-CONT | M | 1 |
| TC-GAME-04 | Staircase | Answer level-2 items correctly twice | Next item is level 3; levels stay within 1–4 | FR-28 | T-UNIT | A | 1 |
| TC-GAME-05 | First attempt only | Replay a task | Replay tagged `practice`; score unchanged | FR-27 | T-UNIT | A | 1 |
| TC-GAME-06 | Ask a friend | Tap "Ask a friend to help" | Item recorded as missing, not wrong | FR-27, FR-98 | T-UNIT | A | 1 |
| TC-GAME-07 | Calibration block | Start the first task of a sitting | 7 valid intervals stored, or the `calibrated=false` flag | FR-21 | T-UNIT | A | 2 |
| TC-GAME-08 | Planning task parity | Same seed in TS and `power_grid.py` | Identical puzzles and outcomes | FR-26 | T-PAR-01 | A | 1 |
| TC-GAME-09 | Letter readability | Mean SE moves 0.60 → 0.45 → 0.55 | Readable share goes 0.62 → 0.85 → 0.69, and can go down | FR-94 | T-UNIT | A | 1 |
| TC-GAME-10 | Break nudge | Play for 20 minutes without stopping | Break suggestion shown once | NFR-63 | T-E2E | A | 2 |
| TC-GAME-11 | Value moment | Play weeks 1-4: before each week's last game the week's dilemmas appear (6 in all, each value offered twice), in a random side order; leave half-way and come back; change a pick; compare a student with value picks and one without | One `value_choice` per pick (dilemma_id, picked, side); only unanswered dilemmas come back; the last pick counts; Results and the Blueprint name a value only when it was picked every time it was offered (at most two, in words, offline too); the ranked paths are identical with and without value picks | FR-92 | T-UNIT, T-INT | A | 1 |
| TC-GAME-12 | This week on Home | Open Home at the start of a week, after one game, and after the last week | Each game of the week with its banner and "Next", "Done" or "Later" (icon and word, not colour alone); after the last week, "Your games" with all done | FR-13 | T-UNIT | A | 2 |

### 2.3 Telemetry and sync (RFC-0002)

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-SYNC-01 | Commit before advancing | Kill the app right after a choice | On relaunch the event is in the outbox and the story resumes after that choice | FR-35 | T-REL | A | 1 |
| TC-SYNC-02 | Batch upload | 750 queued events, go online | Two batches (500 + 250); all acknowledged | FR-36 | T-INT-02 | A | 1 |
| TC-SYNC-03 | Duplicate batch | Send the same batch twice | 2nd response lists every event as `duplicates`; 0 new rows | NFR-35 | T-INT-03 | A | 1 |
| TC-SYNC-04 | Schema reject | An event with an unknown field | That event in `rejected` (`schema`) and in quarantine; others accepted | FR-39 | T-INT | A | 1 |
| TC-SYNC-05 | Monotonic time | `monotonic_ms` goes backwards within a run | Rejected `monotonic` | FR-39 | T-INT | A | 1 |
| TC-SYNC-06 | Gzip bomb | 1 MB gzip that expands to 100 MB | `413`; the server stays healthy | NFR-67 | T-SEC | A | 1 |
| TC-SYNC-07 | Fault campaign | 100 kills / airplane toggles / low-storage runs | 0 events lost | NFR-31 | T-REL-01 | A | 1 |

### 2.4 Scoring and results (RFC-0003)

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-SCORE-01 | Reproducible | Compute twice with the same versions | Same `input_hash`, bit-identical result | FR-40, FR-47 | T-PAR-04 | A | 1 |
| TC-SCORE-02 | TS vs Python baseline | 200 golden profiles | Same top-3 and bands | FR-49 | T-PAR-03 | A | 1 |
| TC-SCORE-03 | Gender excluded | Flip gender in the audit dataset | Recommendation unchanged | FR-48 | T-FAIR-02 | A | 1 |
| TC-SCORE-04 | Eligibility gate | Matric group without Biology → Pre-Medical | Door shown as closed with its rule source; not ranked as open | FR-45 | T-UNIT | A | 1 |
| TC-SCORE-05 | Insufficient evidence | Coverage 70% | `409 insufficient_evidence` | FR-51 | T-INT | A | 1 |
| TC-SCORE-06 | Low confidence | Interest SE 0.6 | Confidence "low" with an "ask an adult" prompt | NFR-60 | T-UNIT | A | 1 |
| TC-SCORE-07 | Unmeasured tasks | Spatial not measured (TalkBack) | Weights renormalised; Blueprint says "We used your choices more than tasks" | FR-98 | T-UNIT | A | 1 |
| TC-SCORE-08 | Compute latency | 100 synchronous `POST /results/compute` calls on staging, each for a new `input_hash` (no cached result) | p95 ≤ 2 s from request to response, which is sent after the result is stored. (TC-PERF-03's 800 ms target covers `GET /results/latest` and batches, not compute.) | NFR-10 | T-PERF-03 | A | 2 |
| TC-SCORE-10 | Degenerate inputs | A run where every task attempt failed; one with 0 completed tasks; one with no reactions; one with all choices on one side; property test with random empty, NaN, negative and out-of-range values | No NaN, Infinity or crash anywhere; an empty family is "not measured", never the best or worst score; quality flag set where expected (lessons from the prototype review, `docs/project/REVIEW_LOG.md` pack 09) | FR-40–43 | T-UNIT | A | 1 |
| TC-SCORE-09 | Model activation rule | Activate a ranker without an evaluation report | The admin command refuses (`no_eval_report`); still inactive; the same id twice → `exists` | FR-82 | T-INT | A | 1 |
| TC-SCORE-21 | Model swap and rollback | Activate version 1 (with a report), then version 2, then version 1 again; turn off the active ranker and compute a new result | Only one active version per kind and class mode; each swap names the one it replaced and is audited (`model.activate`); with no active version a new result → `503 model_inactive`, old results keep their version | FR-82 | T-INT | A | 1 |
| TC-SCORE-22 | Blueprint slides | Open a new result after 4 weeks (online and offline), then open Results again; an older result without the interest order | 5 slides: the letter opens with "Based on 4 weeks of play" and how sure we are, who you are becoming (the top type's name and the two strongest types in words, no numbers), the 3 paths with bands, Plan B paths not already in the top 3, next steps with "starting points, not limits"; Skip and Back work; the second time Results goes straight to the cards; the older result skips the interest slide | FR-52, FR-54 | T-UNIT | A | 1 |
| TC-SCORE-23 | M1 fallback and parameter file | Score with no M1 parameter file; with a valid file; with a file that has a wrong schema, a non-positive-definite prior, a missing pair or reversed tap cuts | No file: m1-counts, identical to `interests.score`, ready only at ≥ 80% pair coverage; valid file: loads and round-trips; broken file: `ValueError`, never a silent fall back | FR-40 | T-UNIT | A | 1 |
| TC-SCORE-24 | M1 calibrated interest scores | Play every pair twice with one fixed preference order, with and without reaction taps; score with the MAP and the EAP estimator | MAP gives the exact preference order and is the posterior mode; EAP agrees on the top and bottom type and stays within .25 of MAP; "loved it" taps raise their type, "meh" taps lower it; SEs below the prior's 1; every result marked provisional | FR-40, FR-43 | T-UNIT | A | 2 |
| TC-SCORE-25 | M1 readiness | Score 14 and 15 valid choices; 20 choices on a single pair; 18 taps covering all six types (min_choices 15) | Ready only with ≥ min_choices valid answers that touch all six types: 14 not ready, 15 ready, single pair not ready, 18 taps ready | FR-51 | T-UNIT | A | 2 |
| TC-SCORE-26 | M2 calibrated ability scores | Score puzzle answers with no M2 file; with identity parameters (a = 1, nominal levels); with a calibrated spatial family; with fewer than min_items first attempts; with invalid files | No file: the interim scorer; identity parameters reproduce it exactly; only covered families change (numerical stays nominal); a sharper family gives a narrower posterior; nominal b maps onto the calibrated spread and is clamped; too few items: family not reported; invalid file: `ValueError` | FR-27, FR-40, FR-98 | T-UNIT | A | 2 |
| TC-LIB-01 | Career pages | Open a stream page, then one of its jobs, offline; compare the bundled careers.json with the framework copy | The stream page lists the jobs it can lead to; the career page shows the O*NET title and description, the interest types it suits, the Pakistani paths that lead there (each opens its stream page with entry tests) and O*NET's CC BY 4.0 credit with the licence link; no US pay or outlook; works offline; the app never calls O*NET | FR-61, FR-65 | T-UNIT | A | 1 |
| TC-SCORE-27 | Plan B for health paths | Rank a medical or allied health path (FSc Pre-Medical, allied health after Matric, Medicine, Nursing and allied health) with DAE or B.Tech just below the top 3; rank any path for a Pre-Medical student | Plan B is never DAE or B.Tech for a health path or a Pre-Medical student; a health route is chosen when one is free (allied health, BSN, Pharmacy, General Science); other paths keep the most similar Plan B (Pre-Engineering may still get DAE); TypeScript and Python agree (golden profiles) | FR-46 | T-UNIT | A | 1 |
| TC-SCORE-28 | Calibrated M1 scorer in live results | Compute a result from 30 choices plus 12 reaction taps (meh, okay, loved) over 4 weeks; the same without taps; with too few taps; with no M1 parameter file; after re-activating m1-counts in the model registry | With taps the result and its six interest estimates are stored under `m1-tirt-map-2026.12.0` and still say provisional; every other case gives the m1-counts result with the same hash as before; re-activating m1-counts is the rollback | FR-43, FR-45, FR-82 | T-UNIT, T-INT | A | 1 |
| TC-LIB-02 | Games card in Explore | Open Explore in a pilot build (Skill Labs off) | A card shows the three live games in play order (Valley Explorer, Apna Mela, Naya Shehar) with their banners and opens Home; the Skill Labs card and routes stay hidden | FR-14, FR-113 | T-UNIT | A | 1 |
| TC-LIB-03 | Similar paths for a Matric student | A class 9 or 10 student (not O Level) opens FSc Pre-Medical, Pre-Engineering, ICS and an A Level page | "Similar paths to compare" never lists an A Level bundle; an O Level student, or a student whose class is not known, still sees them | FR-60, FR-65 | T-UNIT | A | 1 |

### 2.5 Sharing and parent pages (RFC-0004)

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-SHARE-01 | Token strength and storage | Create a link; inspect the database | Token is 22 base62 characters; only a SHA-256 hash is stored | FR-66 | T-SEC | A | 1 |
| TC-SHARE-02 | Expiry and revoke | Revoke, or move the clock forward 31 days | `410 Gone` | FR-66 | T-SEC-05 | A | 1 |
| TC-SHARE-03 | Guessing | 1,000 random tokens from one IP | Rate limited after 30 per minute; 0 hits | NFR-67 | T-SEC | A | 1 |
| TC-SHARE-04 | Page weight | Load P-01 on 3G throttling | ≤ 150 KB; usable in ≤ 3 s | FR-67 | T-PERF | A | 1 |
| TC-SHARE-05 | Headers | Fetch P-01 | `noindex`, strict CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` | NFR-69 | T-SEC | A | 1 |
| TC-SHARE-06 | Stored result only | Change the model version, then open an old link | Shows the stored result; no recomputation | RFC-0004 | T-INT | A | 2 |
| TC-SHARE-07 | Neutral preview | Paste the link in WhatsApp | Open Graph preview has no child data | RFC-0004 | T-PRIV | M | 1 |
| TC-SHARE-08 | Several children on one parent phone | Open two children's links one after the other; capture traffic with mitmproxy as in TC-PRIV-01 | Each page shows only its own child; the page offers no saving and parent.js never uses browser storage; no request body, URL or header carries another child's token, nickname or id | FR-105 | T-PRIV | A | 2 |
| TC-SHARE-09 | Links only for your own result, after consent | Make a link to another student's result, to an unknown result, with `scope: consent`, without consent, without a token | `404`, `404`, `422` (parent consent by phone is post-MVP), `403 consent_required`, `401` | FR-66, NFR-42 | T-SEC-05 | A | 1 |
| TC-SHARE-10 | The report in plain English | Open a report link | The nickname, every top path by name with its fit band, reasons in words, Plan B, talk-together questions, "a starting point, not a verdict"; no numeric fit; a cost or entry figure only with its source and date, otherwise "Ask the school"; the view is counted | FR-67, FR-68, FR-54 | T-INT | A | 1 |
| TC-SHARE-11 | Share with family in the app (S-14) | Open the Family tab with no result, without consent, offline, after 20 links today, with a server error, then with a result and consent | "Play first", "Your family's OK first" (with a link to S-04), "No internet", "Try again tomorrow", "Something went wrong" (each from an `errors[]` or problem code, never server text); with both, "Make a link" shows the link once with Copy and Send | FR-66, NFR-42 | T-UNIT | A | 1 |
| TC-SHARE-12 | The student's list of links | List links that are active, expired and turned off | Each shows its state, days left (active only) and how many times it was opened; active links first and only they can be turned off | FR-66 | T-UNIT | A | 1 |
| TC-SHARE-13 | One name for each path | Compare the path and Plan B names on the results screen (S-10b), the stream page (S-13) and the parent page (P-01) | Every surface uses the same name from `streams.json` | FR-67 | T-UNIT | A | 1 |
| TC-SHARE-14 | Remove ended links | One active, one turned-off and one expired link; another student's turned-off link; tap "Remove ended links" | `DELETE /share-links/ended` removes 2; only the active link is listed and still opens; the other student's list is unchanged; again removes 0; no token gives `401` | FR-66 | T-INT | A | 2 |

### 2.6 Dashboard and admin

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-DASH-01 | Staff MFA | Log in with the right password and a wrong TOTP | `401`; lockout with backoff after 5 tries | FR-71, NFR-40 | T-INT | A | 1 |
| TC-DASH-02 | Own classes only | Teacher A requests a class of teacher B | `404` | FR-78, NFR-42 | T-SEC-05 | A | 1 |
| TC-DASH-03 | Consented students only | Roster with one non-consented student | That student not listed | FR-78 | T-INT | A | 1 |
| TC-DASH-04 | Small-cell suppression | Class distribution with one band of 3 students | Rule (FR-75, k = 5): any cell with 1–4 students shows "< 5"; if exactly one cell in a row or column is hidden, the next-smallest cell is hidden too, so it cannot be worked out from the total; totals are shown only when ≥ 5 | FR-75 | T-UNIT | A | 1 |
| TC-DASH-05 | CSV export | Export the roster | UTF-8 BOM; no guardian contact; audit entry written | FR-77, FR-83 | T-INT | A | 1 |
| TC-DASH-06 | CSRF | Make a change (mark a flag handled; later: add a note) without `X-CSRF-Token` | `403`; nothing changes | NFR-69 | T-SEC | A | 1 |
| TC-DASH-07 | Roster content | Students who finished 4 weeks, 2 weeks and none; page with `limit=2` | Weeks done, top path by name, confidence, consent-form number, open flags; never a numeric fit; sorted by nickname with a working cursor; a bad cursor or `limit=101` → `422`; audit entry | FR-72, FR-54, FR-83 | T-INT | A | 1 |
| TC-DASH-08 | Student summary | Open a consented student's summary, then one without teacher-visibility consent | Top paths with fit bands, strongest interests in order without numbers, consent method; audit entry; the other → `404` | FR-74, FR-78 | T-INT | A | 1 |
| TC-DASH-09 | Automatic flags | A student who joined 8 days ago and never played; run the jobs twice; mark the flag handled; let the student play | One `not_started` flag (not two); handled flag leaves the list and is not raised again for 14 days; a flag whose reason is gone closes itself | FR-73 | T-INT | A | 1 |
| TC-DASH-10 | Consent forms list | Print 4 forms; record 3 (two with the teacher box); two students join; let one form expire | Statuses printed / recorded / claimed / expired by form number; the nickname only for a claimed form with the teacher box; no claim codes in the response; another class → `404`; researcher → `403`; audit entry | FR-05a, FR-78 | T-INT | A | 1 |
| TC-DASH-11 | Record a returned form | Record a form with band and boxes; record it again; use an adult band on Form A; an unknown number; no CSRF; a teacher of another class | `200`, then a student can join with its claim code and gets the consents ticked on the form; again → `409 already_recorded`; wrong band → `422` on `age_band`; unknown → `404`; no CSRF → `403`; other class → `404`; audit names the teacher | FR-05a, FR-06, FR-100 | T-INT | A | 1 |
| TC-DASH-12 | Print new forms | Print 3 Form A forms, then 2 more, then 1 Form C; a count of 0 or 61; no CSRF | Two encrypted .xlsx files that open only with the one returned password; numbering A-0001…A-0003, then A-0004, C-0001; a sealed copy of the password opens to the same value; `Cache-Control: no-store`; the API role can insert but not read `school_file`; bad count → `422`; no CSRF → `403` | FR-05a, NFR-36 | T-INT | A | 1 |
| TC-DASH-13 | Staff sign-in in a browser | A new teacher signs in on the dashboard: email and password, shows the authenticator key, types the 6-digit code | The classes page opens; the session cookie is `__Host-`, `Secure`, `HttpOnly`, `SameSite=Strict`; the page itself never sees it | FR-71, NFR-40, NFR-69 | T-E2E | A | 1 |
| TC-DASH-14 | Classes, roster and consent forms in a browser | Signed in, open the class list, then the class roster, then its consent forms | The class shows its enrolled and Blueprint counts; the roster names each student's top path exactly as `streams.json` does, with no numbers; the forms list shows each form number with its status and the nickname only for a claimed form | FR-72, FR-05a, FR-54, FR-67 | T-E2E | A | 1 |
| TC-DASH-15 | A page you may not open says so | A teacher opens a school-admin page (school, plan, school courses); any other refused page; a network error | "This page is for school admins only." with a link back to the classes (no retry); "You don't have access to this page."; only a real network error says to check the internet | FR-72, NFR-15 | T-UNIT | A | 1 |
| TC-RES-01 | Panel labelling in a browser | A teacher opens Panel labelling, picks the same path twice, then three different paths, goes back and reloads | Profiles show no name and no gender, with a notice while the set is synthetic; the same path twice → "Choose three different paths."; saving moves to the next profile; the saved ranking comes back; a reload opens at the first profile not ranked; no serious axe problems | FR-79 | T-E2E | A | 1 |
| TC-RES-02 | Panel labels on the server | A counsellor saves a top 3, then changes it; send an unknown vignette, the same path twice, a path not offered for that class, only two paths, no CSRF | `201` each time and the second ranking replaces the first; the vignette list has no gender or nickname; bad input → `422` on `vignette_id` or `ranked_streams`; no CSRF → `403` | FR-79 | T-INT | A | 1 |
| TC-RES-03 | Who may label and export | Call the vignettes and the export as researcher, school admin, platform admin, counsellor, and signed out | Vignettes: counsellors and teachers only; export: researchers only; others `403`; signed out `401`; both `Cache-Control: no-store` | FR-79, FR-85, NFR-42 | T-SEC-05 | A | 1 |
| TC-ADM-01 | Content pack signature | Upload a pack with a bad signature | `422`; not activated | RFC-0001 | T-INT | A | 1 |
| TC-ADM-02 | Mid-week pack change | Activate a new pack while a student is mid-week | The week finishes on the old pack | RFC-0001 | T-E2E | A | 2 |
| TC-ADM-03 | Who may set up a school | Call `/admin/staff` and `/admin/classes` anonymously, as a teacher, counsellor, researcher, school admin and platform admin; a school admin names another school | `401`; `403` for teacher, counsellor and researcher; `200` for the school admin (own school only; another school → `404`); a platform admin must name the school (`422` without) | FR-80, NFR-42 | T-SEC-05 | A | 1 |
| TC-ADM-04 | Invite staff | A school admin invites a teacher with two classes; the same email again; roles `admin` and `researcher`; a class of another school; no CSRF | `201`, no usable password, an invite email, the classes set, audit entry; again → `409 email_taken`; team roles → `422` on `role`; foreign class → `422` on `class_ids`; no CSRF → `403` | FR-80, FR-106 | T-INT | A | 1 |
| TC-ADM-05 | Change staff | Replace a teacher's classes; reset two-step; force a password reset; disable and enable; try each on yourself; a platform admin's account | Classes replaced; sessions end on reset and disable; the old password stops working; each change audited with the school admin's id; on yourself → `409 not_on_yourself`; team account or unknown → `404` | FR-80, FR-106 | T-INT | A | 1 |
| TC-ADM-06 | Classes and codes | Add class 9-Z9; join with its code; add it again; bad grade or section; make a new code for a class; join with the old and the new code; a class of another school | `201` with the code once (`no-store`); the list never shows codes; a student can join; again → `409 class_exists`; bad input → `422`; the old code → `404`, the new one works; foreign class → `404` | FR-80 | T-INT | A | 1 |
| TC-ADM-07 | Remove staff | A school admin removes a teacher; then themself, and someone of another school | Sign-ins end, name and email are gone, the class stays; `409` for themself, `404` for another school | FR-128 | T-INT | A | 1 |

### 2.7 Security and privacy

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-SEC-01 | MASVS L1 + PRIVACY | Run the MASTG checklist on the release APK | All applicable controls pass, or an exception is documented | NFR-36 | T-SEC-01 | M | 1 |
| TC-SEC-02 | ZAP authenticated scan | Scan staging | 0 high | NFR-37 | T-SEC-02 | A | 1 |
| TC-SEC-03 | Secrets | gitleaks over the full history | 0 findings | NFR-71 | T-SEC-03 | A | 1 |
| TC-SEC-04 | Backdoor sweep | Search the release build and routes for test logins, debug flags and dev menus; diff OpenAPI routes against the authorisation matrix | 0 found; every route mapped | NFR-66 | T-SEC | A+M | 1 |
| TC-SEC-05 | Authorisation matrix | Run every route × role (§3) | Matches the matrix exactly | NFR-42 | T-SEC-05 | A | 1 |
| TC-SEC-06 | Local storage | Pull the app's data directory on a rooted test phone | Database unreadable without the key; no tokens in plain files; `allowBackup=false` | NFR-39, NFR-72 | T-SEC-01 | M | 1 |
| TC-SEC-07 | Screen capture | Screenshot the Blueprint and Share screens | Blocked (`FLAG_SECURE`); app-switcher preview blank | NFR-72 | T-SEC | M | 1 |
| TC-SEC-08 | Cleartext | Point the app at an `http://` host | Connection refused | NFR-38 | T-SEC | A | 1 |
| TC-SEC-09 | CORS allowlist | Send a preflight and a request with `Origin: https://evil.example`, `null`, a dashboard subdomain, and the real dashboard origin | Only the exact dashboard origin gets `Access-Control-Allow-Origin` (never `*`, never reflected); credentials only for it; no CORS headers on `/p/*` | NFR-77 | T-SEC | A | 1 |
| TC-SEC-10 | Reset request is enumeration-safe | Request a reset for an existing and a non-existing email | Same 202 response and message; timing within ±50 ms; 4th request in an hour → 429 | FR-106, NFR-74 | T-SEC | A | 1 |
| TC-SEC-11 | Reset token rules | Use a token twice; use one after 31 min; reset successfully | 2nd use and expired token → the same generic 400; success revokes all sessions and other tokens; next login still asks for MFA; audit entry and notice email | FR-106 | T-INT | A | 1 |
| TC-SEC-12 | SQL injection (automated gate) | Schemathesis sends `' OR 1=1--`, `; DROP TABLE` and time-based payloads in every string and query parameter on staging. (A manual sqlmap run is part of the pentest, TC-SEC-01 style, with a signed note) | All rejected with `422` or stored as plain text; no SQL errors, delays or extra rows; tables intact | NFR-37 | T-SEC | A | 1 |
| TC-SEC-13 | Stored and reflected XSS | Save a teacher note and a nickname containing `<script>`, `<img onerror>` and `javascript:` URLs; open the dashboard and the parent page | Shown as plain text; nothing runs; no CSP violations | NFR-37, NFR-69 | T-SEC | A | 1 |
| TC-SEC-14 | Mass assignment | `PATCH` own profile with extra fields `role`, `school_id`, `consent_state`, `id` | `422` (unknown fields rejected); nothing changes in the database | NFR-42 | T-SEC-05 | A | 1 |
| TC-SEC-15 | Content-pack integrity | Install packs that are unsigned, wrongly signed, contain `../` paths (zip-slip), or expand past the size cap (zip bomb) | All refused before extraction; the current pack stays active; event logged | NFR-37 | T-SEC | A | 1 |
| TC-SEC-16 | SSRF and egress | From the jobs container, try to reach a private IP, `169.254.169.254`, a redirecting URL and a non-allowlisted host | All blocked by the egress allowlist and the resolved-IP check; nothing fetched; audit entry | NFR-37 | T-SEC | A | 1 |
| TC-SEC-17 | Session cookie | Log in to the dashboard on staging; inspect `Set-Cookie`; reuse the cookie after logout and after 31 idle minutes | `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, no `Domain`; a new session id after MFA; both reuses → 401 | NFR-40, NFR-69 | T-SEC | A | 1 |
| TC-SEC-18 | Device-bound refresh | Copy a refresh token to a second emulator and refresh with a different key | `401`; the token family is revoked; the first device must re-link | NFR-39 | T-SEC | A | 1 |
| TC-SEC-19 | Consent claim codes | Claim a slip twice; claim a printed but unrecorded slip; claim after 60 days; claim another class's slip | Second claim, unrecorded and expired slips → the same generic error; no consent created; audit shows who recorded each slip | FR-05 | T-INT | A | 1 |
| TC-SEC-20 | Staff sign-in needs both factors | Sign in with a wrong password and with an unknown email; use the challenge id as a session cookie; enter a wrong code | Wrong email and wrong password give the same `401 sign_in_failed` and body; the challenge id is never a session; a wrong code → `401 mfa_failed`; no cookie until the code is right | FR-71 | T-INT | A | 1 |
| TC-SEC-21 | Code replay and lockout | Use one authenticator code twice; enter 5 wrong passwords in a row | The second use of a code → `401`; after 5 wrong passwords → `429` with `Retry-After`, and the account stays locked for 15 minutes (doubling, at most a day) even after the rate-limit window; a good sign-in resets the count | NFR-40 | T-INT | A | 1 |
| TC-SEC-22 | CSRF on staff changes | Sign out without `X-CSRF-Token`, with a wrong one, then with the one from `GET /auth/staff/me` | First two → `403 csrf_failed`, nothing changes; the third → `204`, the session is revoked and the cookie no longer works | NFR-69 | T-INT | A | 1 |
| TC-SEC-23 | Admins never see or set passwords | `staff-add`, `staff-reset`, `staff-disable`, `staff-mfa-reset` from the admin command | A new account has no usable password until its owner uses the emailed invite (72 h); a forced reset stops the old password and ends every session; reset links and invites work once; each change is audit-logged; the authenticator key is stored only envelope-encrypted under the master key file | FR-106, FR-80 | T-INT | A | 1 |
| TC-PRIV-01 | Data inventory | mitmproxy trace of a full week on a test phone | Only the documented fields leave the phone, and only to our API | NFR-44, NFR-47 | T-PRIV-01 | M | 1 |
| TC-PRIV-02 | Export de-identification | Run the research export | No UUIDs that can be linked back, no nicknames, no free text; k-anonymity check ≥ 5 on quasi-identifiers | FR-85 | T-PRIV-02 | A | 1 |
| TC-PRIV-03 | Retention and deletion | Delete-my-data; run the jobs with the clock moved forward | All of the student's rows gone within 30 days; aggregates kept | NFR-46 | T-PRIV-03 | A | 1 |

### 2.8 Accessibility and localisation

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-A11Y-01 | TalkBack walkthrough | Onboarding → a week → Blueprint → share | Every control is announced with role and state; focus order follows reading order | NFR-25 | T-A11Y | M | 1 |
| TC-A11Y-02 | Switch Access | The same flow with two-switch scanning | Completed with no drag | NFR-65, FR-98 | T-A11Y | M | 1 |
| TC-A11Y-03 | 200% font | System font at 200% | No clipped text | NFR-22 | T-A11Y | A | 1 |
| TC-A11Y-04 | High contrast | Turn on high contrast | All text ≥ 7:1; borders and focus ≥ 3:1 | NFR-64 | T-A11Y | A | 1 |
| TC-A11Y-05 | Read aloud | Tap the speaker on a scene line, the letter and a task instruction | Reads the text in English; highlights the sentence; a second tap stops it | FR-96 | T-A11Y | M | 1 |
| TC-A11Y-06 | Not colour alone | Greyscale screenshots of the Blueprint and the scene | Dil and Duniya, bands and doors are still distinguishable | NFR-24 | T-A11Y | A | 1 |
| TC-A11Y-07 | Parent page | axe-core on P-01; 320 px wide; 200% zoom | 0 serious or critical; no horizontal scroll | NFR-22 | T-A11Y | A | 1 |
| TC-A11Y-08 | Dashboard screens | axe-core on sign-in (D-01), the classes list (D-02), a roster (D-03) and consent forms (D-11) | 0 serious or critical | NFR-22, NFR-25 | T-E2E | A | 1 |
| TC-L10N-01 | Key completeness | i18n lint | 100% of strings come from `en.json`; no hard-coded strings | NFR-27 | T-L10N | A | 1 |
| TC-L10N-02 | Removed 16 Nov 2026 (English only, ADR-0016) | — | — | NFR-27 | — | — | — |

### 2.9 Performance and devices

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-PERF-01 | Cold start | 20 cold starts on the RLD (`adb shell am start -W`) | TTID p90 ≤ 3 s; TTFD ≤ 5 s | NFR-04 | T-PERF-01 | A | 1 |
| TC-PERF-02 | Frames in tasks | Flashlight during the spatial task | ≥ 95% of frames on time | NFR-06 | T-PERF-02 | A | 1 |
| TC-PERF-03 | API load | Locust profile `peak_250`: 250 simulated app sessions (one virtual user = one session, think time 3 min between scene batches) on staging with 5,000 seeded students | `/events:batch` and `GET /results/latest` p95 ≤ 800 ms, p99 ≤ 2 s; compute per TC-SCORE-08; errors < 0.5%; CPU < 70% | NFR-09, NFR-57 | T-PERF-03 | A | 2 |
| TC-PERF-04 | Download size | Play AAB size report | ≤ 35 MB | NFR-11 | T-PERF | A | 1 |
| TC-DEV-01 | Device matrix | Smoke test on every T-DEV device, in light and dark | Pass | NFR-14–18 | T-DEV | M | 1 |

### 2.10 Operations

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-OPS-01 | Restore drill | Restore last night's encrypted backup to a clean VM | API passes smoke tests; RPO ≤ 24 h; RTO ≤ 4 h | NFR-34, NFR-58 | T-REL | M | 1 |
| TC-OPS-02 | Rollback | Deploy a broken image to staging | The health check fails and the previous image is restored automatically | `CI_CD.md` §4 | T-REL | A | 2 |

### 2.11 Edge cases and exceptions (`docs/project/EDGE_CASES.md`)

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-EDGE-01 | Class 9 early, good fit | Class 9 in Science-Computer; fit is strong | Group fit "good"; no route card shown automatically; "See other routes" available | FR-99 | T-UNIT | A | 1 |
| TC-EDGE-02 | Class 9, best path behind a closed door | Class 9 Computer; Pre-Medical out-fits the best open path by ≥ δ_route; medium confidence; inside the switch window | The route card shows: switch now (window open), re-take class 9, and the alternative route. Each has a cost, a source and a date. "Stay and do well" is shown first | FR-99 | T-UNIT | A | 1 |
| TC-EDGE-03 | Anti-push rule | Same as TC-EDGE-02 with **low** confidence | Routes hidden behind "See other routes"; no automatic card | FR-99 | T-UNIT | A | 1 |
| TC-EDGE-04 | Window closed | Class 10 Computer; Pre-Medical fits best | No "switch now" option. Routes: re-take class 9, additional subject (where the board allows), alternatives | FR-99 | T-UNIT | A | 1 |
| TC-EDGE-05 | Teacher flag | TC-EDGE-02 with teacher visibility consented | A `route_question` flag appears on the roster; no free text | FR-99 | T-INT | A | 2 |
| TC-EDGE-06 | Under 13 | Birth year making the student 12 | Neutral stop screen; nothing stored, nothing sent | FR-04, FR-100 | T-E2E | A | 1 |
| TC-EDGE-07 | Adult self-consent | Age 19, class 12, with a Form C slip recorded by the school as 18–19 | No parent-consent wait; a consent record of type `self` (method `school_form`); family sharing optional | FR-100 | T-INT | A | 1 |
| TC-AGE-01 | Self-declared adult | Class 10 student enters a 2000 birth year, no claim code | Joins with consent `pending`; band stored as provisional (`age_verified = false`); no consent row; nothing uploads | FR-100 | T-INT | A | 1 |
| TC-AGE-02 | Recorded adult form | Form C recorded with 18–19 from the register | Consent `self`, band 18–19, verified | FR-100 | T-INT | A | 1 |
| TC-AGE-03 | Register wins | Form A recorded as 16–17; student claims to be 26 | Parent consent (not self); band 16–17; `age_mismatch` flag with both bands | FR-100 | T-INT | A | 1 |
| TC-AGE-04 | Form and age must match | Record Form C with 16–17, or Form A with 18–19 | Refused by the database (`consent_slip_kind_band_check`) | FR-100 | T-INT | A | 1 |
| TC-LIC-01 | No active licence | School without a licence, then an expired one, then an active one | `403 school_access_inactive` twice, then `201` | FR-107 | T-INT | A | 1 |
| TC-LIC-02 | Seats | Institution licence with 2 seats; 3 joins without claim codes, then 3 with recorded slips | All 3 plain joins succeed (no seat used); slip joins 201, 201, then `403`; 2 consents in total | FR-107 | T-INT | A | 1 |
| TC-LIC-03 | School plan page | School admin opens Plan (D-13): institution licence with 5 seats, 2 consented and 1 unconsented student; then a pilot; then an expired licence; then none. A teacher, and another school's id | Shows "Institution", 2 of 5 seats used, the end date and days left; pilot shows "No seat limit"; expired shows "Ended"; none shows "No plan"; teacher `403`, other school `404`; `no-store` | FR-107 | T-INT | A | 1 |
| TC-CON-01 | Claim later | Join without a slip (claims to be 26); a Form A recorded as 16–17 comes back; claim it | `200 granted`; band 16–17, verified; `age_mismatch` flag | FR-05a, FR-100 | T-INT | A | 1 |
| TC-CON-02 | Already consented | A consented student claims a second slip | `200 granted`; the second slip is not used up | FR-05a | T-INT | A | 1 |
| TC-CON-03 | Bad claims after joining | Unknown, unrecorded and another class's claim codes | The same generic `404` each time | FR-05a, NFR-74 | T-INT | A | 1 |
| TC-CON-04 | Claim needs a valid token | No token, a garbage token, a deleted student's token | `401` each time | ADR-0011 | T-INT | A | 1 |
| TC-SCORE-11 | No clear interests | A student with all six interest scores equal | No interest term in any path's fit; the app shows "no clear interest pattern yet" | FR-51 | T-UNIT | A | 1 |
| TC-SCORE-13 | Repeated-pair consistency | Every pair answered twice the same way; 5 of 15 answered differently; 7 of 15 answered differently | Agreement 1.0, then 0.67 (ranked, low confidence, no "strong" band), then `409 insufficient_evidence` with `inconsistent_choices` | FR-43, FR-51 | T-UNIT | A | 1 |
| TC-SCORE-14 | Random tapping | 300 plays of the 30-slot schedule, every answer a coin flip | At most 15% ranked before the extra week; after it, at most 3% "medium" and at most 3% "strong" (was 100%, 98% and 70%) | FR-51, NFR-60 | T-UNIT | A | 1 |
| TC-SCORE-15 | Clear student is fairly sure | A student who answers every pair consistently, one type always first | Confidence "medium", top band "strong"; an extra-week result on thin evidence shows only "worth a look" | FR-43, FR-51 | T-UNIT | A | 1 |
| TC-SCORE-12 | Shape, not level | Raise every interest score by the same amount | The interest match does not change; an artistic-social profile ranks FA Humanities first, a realistic one ranks technical paths first | FR-44 | T-UNIT | A | 1 |
| TC-SCORE-16 | Puzzles count in the result | Play logic and number puzzles in scored weeks (one student mostly right, one mostly wrong), and puzzles in accessible mode; compute | `tasks_measured` lists the families played, `model_versions.m2` set, ability estimates stored in `trait_estimate`; the strong student's ability terms are all higher; accessible-mode puzzles never scored; fewer than 4 puzzles in a family = not measured; only the first try at each puzzle counts; weak puzzles never give an "ability support" reason; a strong family is named in the reason ("Your shape and space puzzles went well") | FR-44, FR-56, FR-98 | T-UNIT, T-INT | A | 1 |
| TC-SCORE-17 | Optional marks | Enter marks on S-05 (0-100, up to 2 decimals), change them, clear them; send 101, -1, text, true, an unknown subject; compute after entering good science marks | Saved, replaced as a set, cleared by an empty set; each bad value `422` with a `marks.*` field error; the next result has a `marks` contribution for paths whose subjects are entered (scoring.json `marks_subjects`), a "your marks" reason only at 60% or more, and marks never close a door | FR-08, FR-44, FR-45 | T-UNIT, T-INT | A | 1 |
| TC-SCORE-18 | Class 8 gets Matric groups | A class 8 student plays 4 weeks; compute | `mode` = `matric`; the top 3 are class 8 Matric groups only, Plan B too; a science-minded student's first card is a Science group; each card says where the group leads ("Leads to: FSc Pre-Medical, ...") | FR-50 | T-UNIT, T-INT | A | 1 |
| TC-SCORE-19 | Class 11-12 gets university fields | A class 11 or 12 student plays 4 weeks; compute | `mode` = `university`; the top 3 are class 11-12 fields only; a science-minded student sees engineering, computer science or natural sciences, an artistic one none of the first two; each card shows "You need" and "Entry tests" only when streams.json lists them; class 9-10 results are `inter` | FR-50 | T-UNIT, T-INT | A | 1 |
| TC-SCORE-20 | Board-only Matric groups | A class 8 student plays 4 weeks on each board; a class 9 student picks a board-only group | Punjab's 4 Matric-Tech groups (Health Sciences, Agriculture Sciences, Fashion Designing, Computer Science: PCTB M-49-03/PCTB/2025, BISE Lahore syllabus 2025-27) only on PUNJAB; the Matric-Tech trade group only on FBISE (FDE prospectus 2026-27) and AJK (DCRD scheme 2025); never on another or unknown board, also not as Plan B; PATCH /me/profile refuses them off their board with `not_on_your_board`, also when only the board changes; groups without Biology close Pre-Medical, Biology (Tech) says "check with your school"; Explore lists each group's subjects per board with the source (Science and Humanities: Punjab, KP, Sindh, AJK) | FR-50, FR-60, FR-99 | T-UNIT, T-INT | A | 1 |
| TC-LIC-03 | Store purchase (post-MVP) | Valid, forged and refunded store purchase tokens | Only the valid one creates an `individual` licence; a refund ends it | FR-108 | T-INT | C | post-MVP |
| TC-COURSE-01 | Course ranking | Results with top paths Pre-Medical, ICS, ICom | Each path's courses: start now before later, free before paid, online before physical; every course has a source and a date under 12 months (`tools/check_courses.py`) | FR-109, FR-110 | T-UNIT | B | proposed |
| TC-COURSE-02 | Filters and labels | "Free only" and "Online only" on; a computing student | No paid or physical-only courses; a girls-only course is labelled, not hidden | FR-110 | T-UNIT | B | proposed |
| TC-COURSE-03 | Courses offline | Airplane mode, open a path page | Courses show from the bundled courses.json; links open in the browser with no tracking parameters | FR-110, FR-65 | T-UNIT | B | proposed |
| TC-COURSE-04 | Save and mark a course | Save, start and finish a course offline, then online with consent; an unknown course id; a student without consent | Kept on the phone first and sent when online (`my_courses:<id>`, cleared with the profile); the API stores id, status and time only; unknown id gives 422 `errors.courses.unknown`; without consent 403 `consent_required` and nothing stored (`test_courses_api.py`, `myCourses.test.ts`) | FR-111 | T-INT | B | 1 |
| TC-COURSE-05 | Teacher confirms | Teacher of the class confirms a started course on D-04; a saved course; a teacher of another class | Confirmation stored with who and when, audit row `dash.course_confirm`; the phone shows "Your teacher confirmed this"; a saved course gives 409; another class gives 404 and no audit row | FR-111 | T-INT | B | 1 |
| TC-COURSE-06 | Confirmation kept, after-check offered | Student finishes a course confirmed as started; the course covers a topic with a learning check | `confirmed_status` stays "started" until the teacher confirms again; the dashboard offers Confirm again; My courses offers the topic's check | FR-111, FR-112 | T-INT | B | 1 |
| TC-COURSE-07 | Personal suggestions | Two Pre-Medical students: class 11, Investigative and Realistic, independence; class 9, Social and Artistic, relationships. A class 11 computing student who finished Python for Everybody | Different first courses; university-level courses are "later" for class 9; the finished course is not shown and its next step (CS50 AI) moves up with a "next step" reason; reasons list path, interests, values and cost | FR-110 | T-UNIT | A | proposed |
| TC-CHECK-01 | Depth scoring | Answers with 3 right at remember, 2 at understand, 0 at apply | Bars show the share right per depth; text in words; not used in the path fit | FR-112 | T-UNIT | B | 1 |
| TC-CHECK-02 | Too few items | A check with 1 apply item | No apply bar is shown | FR-112 | T-UNIT | B | 1 |
| TC-CHECK-03 | Change since the first try | A topic checked twice | One plain sentence compares with the first try ("you can use it now", "grew", "same", "look again"); never a grade, never sent to the server | FR-112 | T-UNIT | B | 1 |
| TC-CHECK-04 | Quiz packs | `checks/pre_medical.json`, `checks/pre_engineering.json` | 4 topics each, 3 items per depth, answer in range, topic in the map; status "draft" until a subject teacher reviews them (`tools/check_concepts.py`) | FR-112 | T-UNIT | B | 1 |
| TC-TOPIC-01 | Topic map has sources | `concepts.json` (35 topics, 6 groups) | Every topic has a source, a date, at least one course and known lab and path ids; topics without a readable syllabus are "reported" with who to check with (`tools/check_concepts.py`, in CI) | FR-114 | T-UNIT | B | 1 |
| TC-TOPIC-02 | Topics on the path page | Open Pre-Medical, then ICS | Each path lists its own topics; topics with a quiz show "Check yourself"; "reported" topics show the not-checked note | FR-114 | T-UNIT | B | 1 |
| TC-TOPIC-03 | Labs for your paths | Results with top paths Pre-Engineering and ICS | The Skill Labs hub lists the labs linked to those paths' topics first, marked "Fits your paths" | FR-113, FR-114 | T-UNIT | B | 1 |
| TC-TOPIC-04 | Topic and check text | `en.json` | Every topic, check and My courses label exists | FR-112, FR-114 | T-UNIT | B | 1 |
| TC-LAB-02 | Skill Labs in the app | Open Skill Labs from Explore; clear a level; restart the app | Everyone starts at the same baseline (no sample students or class quest); the hub is a plain list (Practicals, Thinking skills, Talk and mindset) with "n of m done" per lab; a first clear is kept per student on the phone only (`labs:<id>`) | FR-113 | T-UNIT | B | 1 |
| TC-LAB-03 | Lab maths | Noisy straight-line data; one x value; 9.6 against 9.8; two students | Best-fit gradient and intercept within 0.05 and 0.15; no line from one x; % difference 2.04; rounding to a meter's step and to 3 significant figures; noise repeatable per student and different between students (`labs/kit/science.ts`) | FR-113 | T-UNIT | B | 1 |
| TC-LAB-04 | Circuits bench: Ohm's law | Colour bands of 100, 470, 2200 Ω; meters in the right and wrong places; 4 or 5 readings; answers 214, 150 and 0.216 | Four-band code is right; the resistor is within 5% of its bands; correct meters fit V = IR within 3%; ammeter across the resistor blows the fuse; voltmeter in series gives almost no current; needs 5 readings over 6 V; accepts a resistance within 5% of the graph's gradient and rejects one in kΩ or mA | FR-113 | T-UNIT | B | 1 |
| TC-LAB-05 | Circuits bench: series and parallel | Two resistors; predictions right, series wrong, parallel wrong | Series adds; parallel is below the smaller resistor; the ohmmeter is within 1%; each wrong prediction gets its own hint; done only when both are right and both are measured | FR-113 | T-UNIT | B | 1 |
| TC-LAB-06 | Circuits bench: charging a capacitor | One student's R and C; 4, 6 or 8 readings; answers at 1.05 and 2 times RC | V reaches 63.2% of the supply at t = RC; the values repeat for the same student; needs 6 readings reaching 2 RC; accepts a time constant within 10% | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-01 | Breadboard joins | The 830-point board | Rows a–e of one column are one strip, f–j another; the channel splits them; each rail runs the length; no holes in the rail gaps (`breadboard.test.ts`) | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-02 | Divider and ammeter | A voltage divider; the DMM on A in series, then across the supply | Divider voltage right on the DMM; series current right; across the supply the fuse blows (`analog.test.ts`) | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-03 | LED and resistor | LED with 330 Ω, reversed, and with no resistor | About 9 mA and lit; reversed stays dark; no resistor burns it out | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-04 | Meter modes and supply | DMM on Ω with the supply off and on; continuity; diode test; variable supply into a short | Series and parallel resistance right, warning when live; beep on a wire; diode reads one way only; supply follows its knob and goes into current limit | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-05 | Gate chips | 74LS00/02/04/08/32/86 | Every gate follows its truth table; the 74LS04 inverts (`digital.test.ts`) | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-06 | Chip power and clashes | A chip with no power; 12 V on a chip; two outputs that disagree wired together | No output; the chip is destroyed; the clash is flagged | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-07 | Faulty chip | A box with one faulty chip | The IC tester finds it and passes the good ones; the faulty gate is wrong on the board too | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-08 | Placing parts | A 14-pin chip, a slide switch, two-lead parts; a taken hole; moving a part | The chip straddles the channel; the switch takes three holes; a taken hole is refused; a moved part keeps its shape on the board (`edit.test.ts`) | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-09 | Lab sheets are complete | Every sheet | Aim, parts box, topics and a stable level id (`sheets.test.ts`) | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-10 | Half adder check | A correct build in any layout; a missing power wire; swapped chips | Passes; each fault fails with a plain reason; the check reads what each switch does, not how it is wired | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-11 | OR from NANDs | Three NAND gates on a 74LS00 | Passes | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-12 | Truth tables | A gate built and a table written by the student | Passes only when the circuit matches the gate and the table matches the circuit | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-13 | Ohm's law on the bench | Readings from two meters; one meter on the wrong setting | R from the gradient; a reading without one meter on V and one on A is refused | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-14 | LED, resistor pairs, faulty chip sheets | 220 Ω LED with a meter in series; four series and parallel readings; naming a chip | About 14 mA passes, no meter in series is not enough; readings within 2% pass; only the bad chip passes | FR-113 | T-UNIT | B | 1 |
| TC-BENCH-15 | Ustad Tariq's Circuit Guide | Ask for a hint on an empty board; without leads; with a wire from + to 0 V; a closed switch across the supply; an LED with no resistor; a burnt LED; a gap in the loop; an LED the wrong way round; a switch that is off; a correct loop with the supply off and on | One plain hint each: first step, clip the leads, short circuit, add a resistor, why the LED burnt, open loop, turn the LED round, turn the switch on, turn the supply on, take your readings. Works offline | FR-113 | T-UNIT | B | 1 |
| TC-SCOURSE-01 | School admin manages school courses | School admin adds, lists, changes and removes a course; a teacher and a counsellor; another school's admin | Each change is audit-logged (`admin.course_add`, `_edit`, `_remove`); teachers and counsellors get 403; another school's course gives 404; no CSRF token gives 403 | FR-115 | T-INT | B | 1 |
| TC-SCOURSE-02 | Needs an active plan | The school's licence has ended | Adding or changing gives 403 `licence_inactive`; the admin still sees the list; students see nothing until renewal | FR-115, FR-107 | T-INT | B | 1 |
| TC-SCOURSE-03 | Fields checked on the server | An http link, an unknown path or topic, a long title, an unknown mode, class 3, another school's class, a 51st course | Each gives 422 with a message key; tracking codes are removed from links; the dashboard checks the same rules first | FR-115 | T-INT | B | 1 |
| TC-SCOURSE-04 | Students see their own school's courses | Two classes; a course for all, one for class A only, one removed | Class A sees two, class B one; none after the plan ends; the path page shows them under "From your school" for that path and class, also offline | FR-115 | T-INT | B | 1 |
| TC-IND-01 | Join on your own | No class code; under 13; a self-declared adult; the switch off | Profile with no class, consent pending, own grade; under 13 stops with nothing stored; an adult still needs a family OK; switch off: 404 and the button hidden | FR-03, FR-100 | T-INT | A | 1 |
| TC-IND-02 | Family link | A student on their own and a class student ask for a `consent` link; a second link | Only the student on their own gets one (class student: 422 `scope`); 7 days; only its hash stored; a new link closes the old one | FR-05 (c) | T-INT | A | 1 |
| TC-IND-03 | Family OK page | Open P-02; say yes with and without the guardian tick; say no; unknown token | Opening records nothing; yes with the tick stores `parent_link` consent, the link is used up, the relation goes to the audit log only, the phone's check and refresh say granted; no tick: 422 page and nothing stored; no: nothing stored; unknown: 410 | FR-05 (c) | T-INT, T-E2E | A | 1 |
| TC-IND-04 | Taking the OK back | After an OK, a new link, "Take back my OK" | Consents withdrawn, links closed, refresh says `withdrawn`; the profile is deleted 30 days later | FR-70 | T-INT | A | 1 |
| TC-IND-05 | Research leaves individuals out | 6 students on their own with research consent | None of them is in the research export | FR-85, AGE_ASSURANCE | T-INT | A | 1 |
| TC-IND-06 | Home waiting banner fits how the student joined | A student who joined on their own and a class student, both waiting for the family's OK, open Home | On their own: "Send your family link", which opens the family link sheet; class student: "Enter the slip code" | FR-05b, FR-05a | T-UNIT | A | 1 |
| TC-GAME-PAUSE-01 | Back button pauses Naya Shehar | Android back during play; on the pause screen; on the first intro screen | Opens the pause screen; resumes; leaves with the place kept | FR-15 | T-UNIT | A | 1 |
| TC-GAME-NUM-01 | Naya Shehar number answer keeps its number | Solve a number puzzle with a unit (chairs, Rs); press "Show me" | The box shows the number with its unit ("15 chairs", "Rs 1,200") after the answer is checked; never a unit alone | FR-15 | T-UNIT | A | 1 |
| TC-GAME-VAL-01 | Valley mini-game fits a landscape phone | A big picture card on a stage about 85 dp high; no stage size yet | The card shrinks to fit the stage (never below 56 dp); before the first layout it keeps its normal size | FR-15, NFR-15 | T-UNIT | A | 1 |
| TC-GAME-VAL-02 | Valley tray only when needed | Tap, hold, drag and paint mini-games | Only drag and paint keep the tall tray, so the hold hint never covers the picture card | FR-15, NFR-15 | T-UNIT | A | 1 |
| TC-GAME-MELA-01 | Apna Mela diary answer circles fit the page | The diary page with a 1-, 2- and 3-line question | The answer row has a fixed height and the whole page fits in 488 dp, so no circle is cut off in landscape | FR-15, NFR-15 | T-UNIT | A | 1 |
| TC-SCOURSE-05 | School courses in My courses | Save a school course, start it; another school's course; the teacher confirms; the school removes it | Accepted with its title; another school's gives 422 `errors.courses.unknown`; the confirmation shows its title; after removal it stays on the list with "no longer offered"; a finished course offers the checks for the topics the school picked | FR-115, FR-111 | T-INT | B | 1 |
| TC-EDGE-08 | Over-age learner | Age 22, class 9 | Allowed; older-learner routes shown (private candidate, open schooling, technical); age stored as a band only | FR-100, FR-104 | T-UNIT | A | 1 |
| TC-EDGE-09 | Unusual combination check | Class 9 with birth year 1999 | Soft question "Is that right?"; both answers work; no error | FR-100 | T-E2E | A | 2 |
| TC-EDGE-10 | Promotion | Class 8 student with a result; class check-in changes to class 9 | Mode becomes `inter`; re-ranked without replaying (estimates < 12 months old); old result kept as history | FR-101 | T-INT | A | 1 |
| TC-EDGE-11 | Repeating a class | Situation "repeating class 9" | Mode `inter`; repeat noted; no penalty in scoring | FR-101, FR-104 | T-UNIT | A | 2 |
| TC-EDGE-12 | Family refuses consent | Consent refused | Explore works offline; nothing uploads; local play purged after 14 days; no repeated prompts | FR-05 | T-E2E | A | 1 |
| TC-EDGE-13 | O Level student | Class 9 with situation "O-Level or A-Level" (or the O Level group) | Mode `alevel`: ranked only on the A Level bundles (IBCC equivalents of Pre-Medical, Pre-Engineering, Computer Science, Humanities), no Matric fit check; other students never get the bundles | FR-104, FR-50 | T-UNIT, T-INT | A | 1 |

### 2.12 Guided validation and help (`design/specs/forms-and-errors.md`)

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-VAL-01 | Code auto-format | Type `ryb4k2` | Shows `RYB-4K2`; no error | FR-102 | T-UNIT | A | 1 |
| TC-VAL-02 | Code format error | Type `RYB-4K` and leave the field | "Codes have 6 letters and numbers, like RYB-4K2."; focus stays; a speaker button reads it | FR-102, NFR-73 | T-E2E | A | 1 |
| TC-VAL-03 | Code rejected by the server | Use a well-formed but unknown code | Generic "That code didn't work…" with help; the **same** status, message and timing as an expired code (±50 ms) | NFR-74 | T-SEC | A | 1 |
| TC-VAL-04 | Nickname is a real full name | Enter "Ayesha Khan" (and "Ayesha" alone) | "Ayesha Khan" is refused by the app and the server (`full_name`) with the hint "like Ayesha_10"; "Ayesha" alone is accepted | FR-102 | T-UNIT | A | 2 |
| TC-VAL-05 | Nickname with a phone number or email | "ali03001234567" or "a@b.com" | Blocked with "Please don't add a phone number or email" | FR-102, NFR-44 | T-UNIT | A | 1 |
| TC-VAL-06 | Bidi and zero-width characters | Nickname containing U+202E or U+200B | Characters stripped; the stored value is clean; the teacher view shows it correctly | NFR-74 | T-SEC | A | 1 |
| TC-VAL-07 | Server field errors | POST join with 3 bad fields (bypassing the client) | `422` problem+json with `errors[]`: 3 entries `{field, code, message_key}`; no input echoed | FR-102 | T-INT | A | 1 |
| TC-VAL-08 | Help after repeated failure | Fail the code twice | A help card offers "Ask your teacher" and "Join without a code" | FR-103 | T-E2E | A | 2 |
| TC-VAL-09 | Rate-limit message | 6 failed joins | "Try again in N minutes" with a countdown; no other details | NFR-74 | T-INT | A | 1 |
| TC-VAL-10 | Message quality audit | Script over all message keys | 100% follow problem + fix + example; Grade 6 or lower; read-aloud available for every key | NFR-73 | T-L10N | A | 1 |
| TC-VAL-11 | One strict staff email rule | Check `sana@ggfhs.edu.pk`, `t.ahmed+class7@school.pk`; then `user@localhost`, `a..b@school.pk`, `sana@school..pk`, `.sana@school.pk`, `sana@-school.pk`, `sana@192.168.1.10`, `sana@school.p`; spaces before or after; `x@mailinator.com` for a new account and for sign-in | Good emails pass in the API and the dashboard; malformed ones → `format`; spaces → `spaces` in the API (the dashboard trims them before sending); throwaway inboxes → `disposable` for invites only, sign-in and reset never say whether an address is allowed | FR-71, FR-80, FR-106 | T-UNIT | A | 1 |
| TC-VAL-12 | Bad staff emails get a clear 422 | POST sign-in, password reset and a school-admin invite with a malformed, spaced or throwaway email | `422` problem+json with one `errors[]` entry on `email` (`format`, `spaces` or `disposable`, key `errors.email.<code>`); the value is never echoed; the dashboard shows the email message under the form, not a general one | FR-71, FR-80, FR-106, NFR-74 | T-INT | A | 1 |

### 2.13 Performance, resilience and robustness (`TEST_STRATEGY.md` §3.1)

| ID | Title | Steps | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|---|
| TC-PERF-05 | Spike | 0 → 300 joins + batches in 60 s | Join success ≥ 99% after retries; p95 ≤ 3 s; no 5xx storm | NFR-57, NFR-75 | T-PERF | A | 1 |
| TC-PERF-06 | Soak | `peak_250` load for 8 h | Memory growth ≤ 10% per worker; p95 in the last hour within 10% of the first hour (5-minute windows); database connections stable | NFR-75 | T-PERF | A | 1 |
| TC-PERF-07 | Break-point | +25 virtual users every 5 min until failure | Break point ≥ 3× pilot peak; graceful 429/503; no corruption; report filed | NFR-75 | T-PERF | A | 1 |
| TC-PERF-08 | Volume | 20 million events, 5,000 students | Roster p95 ≤ 500 ms; rescore ≤ 1 h; partition drop ≤ 1 min | NFR-57 | T-PERF | A | 2 |
| TC-PERF-09 | Client endurance | Bot plays all 4 weeks without a restart | PSS ≤ 300 MB; frames within NFR-06; no crash | NFR-06, NFR-07 | T-PERF | A | 1 |
| TC-PERF-10 | Mutation score | mutmut on scoring | ≥ 70% killed | NFR-50 | T-UNIT | A | 3 |
| TC-MONKEY-01 | Monkey, nightly | `adb shell monkey -s <seed> --throttle 50 -v 10000` | 0 crashes or ANRs | NFR-30 | T-REL | A | 1 |
| TC-MONKEY-02 | Monkey, release | 50,000 events × 3 seeds, run twice; device, API level, build hash and seed recorded per run | 0 crashes or ANRs; 0 event loss | NFR-30, NFR-31 | T-REL | A | 1 |
| TC-MONKEY-03 | Random taps in tasks | Maestro random-tap flow inside each task | Task still completes or exits cleanly; no stuck state | NFR-30 | T-REL | A | 2 |
| TC-CHAOS-01 | Database down | Stop Postgres for 5 min under load | API returns 503 with `Retry-After`; phones keep events queued; full recovery and 0 loss after restart; alert fires | NFR-31, NFR-76 | T-REL | A | 1 |
| TC-CHAOS-02 | API worker killed | Kill one Uvicorn worker under load | The other worker serves; the container restarts; no request lost beyond retries | NFR-33, NFR-76 | T-REL | A | 1 |
| TC-CHAOS-03 | Disk full | Fill the volume to 100% | Writes fail safely (503); no corruption; alert at 80%; recovery after cleanup | NFR-76 | T-REL | M | 1 |
| TC-CHAOS-04 | Slow database | Add 500 ms latency (tc netem) | Timeouts return 503 in ≤ 10 s; no thread or connection exhaustion | NFR-76 | T-REL | A | 2 |
| TC-CHAOS-05 | Network partition | Drop the phone's network mid-batch | The batch retries; acknowledgement is idempotent; 0 duplicates | NFR-35 | T-REL | A | 1 |
| TC-CHAOS-06 | Clock skew | Phone clock +2 days or −1 year | Events accepted (the server uses its own time; monotonic order checked); consent purge not triggered falsely | FR-39 | T-REL | A | 1 |
| TC-CHAOS-07 | Restore drill | Restore the latest backup to a clean VM during a test week | RTO ≤ 4 h; RPO ≤ 24 h; the app reconnects | NFR-34 | T-REL | M | 1 |
| TC-CHAOS-08 | Revoked token mid-sync | Revoke the device token during upload | `401` → refresh, or re-link prompt; queued events kept | ADR-0011 | T-REL | A | 2 |

### 2.14 Enrolment, games, consent and sharing (FR-116 to FR-126, January 2027)

All are automated. "API" runs against PostgreSQL 16; "App" is the phone app's test runner; "Browser" is Playwright.

| ID | Title | Expected | Req | Level | Type | P |
|---|---|---|---|---|---|---|
| TC-ENR-01 | Names | Extra spaces are removed; digits, symbols and one-letter names are refused | FR-116 | API | A | 1 |
| TC-ENR-02 | Roll numbers | The same number typed in another way is one number | FR-116 | API | A | 1 |
| TC-ENR-03 | What a code shows | School, class and teacher, before joining | FR-116, FR-120 | API | A | 1 |
| TC-ENR-04 | Name storage | Encrypted in the database; the student sees it | FR-116 | API | A | 1 |
| TC-ENR-05 | Taken roll number | Refused in the same class with a field error; free in another class | FR-116 | API | A | 1 |
| TC-ENR-06 | Nickname optional | Joining works without one | FR-116 | API | A | 1 |
| TC-ENR-07 | Missing fields | Name and roll number are required in a class | FR-116 | API | A | 1 |
| TC-ENR-08 | Old and switched-off codes | Codes from before January 2027 work; a switched-off class takes nobody | FR-120 | API | A | 1 |
| TC-ENR-09 | Older students | They add the missing name once; nobody can move to another class | FR-116 | API | A | 1 |
| TC-ENR-10 | The nickname is optional in a class: an empty one is not sent | An empty nickname is not sent; the phone uses the server's rules; the greeting uses nickname, else first name; only students without a name are asked | FR-116 | App | A | 1 |
| TC-ENR-11 | Name and roll number follow the server rules | An empty nickname is not sent; the phone uses the server's rules; the greeting uses nickname, else first name; only students without a name are asked | FR-116 | App | A | 1 |
| TC-ENR-12 | The app greets with the nickname, else the first name, never the automatic label | An empty nickname is not sent; the phone uses the server's rules; the greeting uses nickname, else first name; only students without a name are asked | FR-116 | App | A | 1 |
| TC-ENR-13 | Only a class student with no name or roll number is asked for them | An empty nickname is not sent; the phone uses the server's rules; the greeting uses nickname, else first name; only students without a name are asked | FR-116 | App | A | 1 |
| TC-PROG-01 | Percent rule | 100 only for a completed game | FR-117 | API | A | 1 |
| TC-PROG-02 | Progress is saved and read back | Read back; never goes backwards without a restart; a restart resets one game; nonsense is refused; own progress only, after consent | FR-117 | API | A | 1 |
| TC-PROG-03 | Progress never goes backwards without a restart | Read back; never goes backwards without a restart; a restart resets one game; nonsense is refused; own progress only, after consent | FR-117 | API | A | 1 |
| TC-PROG-04 | A restart resets only that game | Read back; never goes backwards without a restart; a restart resets one game; nonsense is refused; own progress only, after consent | FR-117 | API | A | 1 |
| TC-PROG-05 | Nonsense is refused | Read back; never goes backwards without a restart; a restart resets one game; nonsense is refused; own progress only, after consent | FR-117 | API | A | 1 |
| TC-PROG-06 | Each student has their own progress and needs consent | Read back; never goes backwards without a restart; a restart resets one game; nonsense is refused; own progress only, after consent | FR-117 | API | A | 1 |
| TC-PROG-07 | No result until every game is completed | `409 games_incomplete`; saying "completed" without answers is not enough | FR-119 | API | A | 1 |
| TC-PROG-08 | Saying completed without answers is not enough | `409 games_incomplete`; saying "completed" without answers is not enough | FR-119 | API | A | 1 |
| TC-PROG-09 | After a restart only the new attempt counts | Only the new attempt counts; finished students from before keep their result | FR-117, FR-119 | API | A | 1 |
| TC-PROG-10 | Finishing weeks again after a restart is not extra play | Only the new attempt counts; finished students from before keep their result | FR-117, FR-119 | API | A | 1 |
| TC-PROG-11 | Valley Explorer counts its finished stops and the reflection, from its own save | Valley 9, Mela 35 and Shehar 118 steps, counted from real play; practice counts nothing | FR-117 | App | A | 1 |
| TC-PROG-12 | Apna Mela counts real visits and answers, played through its own rules | Valley 9, Mela 35 and Shehar 118 steps, counted from real play; practice counts nothing | FR-117 | App | A | 1 |
| TC-PROG-13 | Naya Shehar counts the steps of its scored weeks; the practice week counts nothing | Valley 9, Mela 35 and Shehar 118 steps, counted from real play; practice counts nothing | FR-117 | App | A | 1 |
| TC-PROG-14 | A finished game is always 100%, an unfinished one 99% at most | 99% at most while unfinished; students never mix; a restart clears one game only | FR-117 | App | A | 1 |
| TC-PROG-15 | Two students on one phone never see each other's progress | 99% at most while unfinished; students never mix; a restart clears one game only | FR-117 | App | A | 1 |
| TC-PROG-16 | Restart clears one game only: its save, steps, choices and puzzles; the rest is untouched | 99% at most while unfinished; students never mix; a restart clears one game only | FR-117 | App | A | 1 |
| TC-PROG-17 | Skip moves to the next game, keeps the progress and never counts as completed | Skip keeps progress and never completes; a finished game cannot be skipped; a chosen game plays its next step | FR-118 | App | A | 1 |
| TC-PROG-18 | A finished game cannot be skipped; every game skipped leaves nothing to play | Skip keeps progress and never completes; a finished game cannot be skipped; a chosen game plays its next step | FR-118 | App | A | 1 |
| TC-PROG-19 | A chosen game plays its own next step; the week is recorded once all its games are done | Skip keeps progress and never completes; a finished game cannot be skipped; a chosen game plays its next step | FR-118 | App | A | 1 |
| TC-PROG-20 | Progress from the app before this update keeps every finished step | Old progress is kept; finished games come back on a new phone; "not completed" is never shown as a result | FR-117, FR-119 | App | A | 1 |
| TC-PROG-21 | On a new phone finished games come back; an unfinished one begins as a new attempt | Old progress is kept; finished games come back on a new phone; "not completed" is never shown as a result | FR-117, FR-119 | App | A | 1 |
| TC-PROG-22 | The server saying "not completed" is shown as that, never as a result | Old progress is kept; finished games come back on a new phone; "not completed" is never shown as a result | FR-117, FR-119 | App | A | 1 |
| TC-PROG-23 | Resume without a warm-up | A game with a saved place opens there at once | FR-117 | App | A | 1 |
| TC-PROG-24 | All games finished or skipped | What is left is shown, even with the practice story unplayed | FR-119 | App | A | 1 |
| TC-PROG-25 | Naya Shehar opens a story scene on the line it was left on, after the app is closed | Naya Shehar and Apna Mela open on the same line after the app is closed | FR-117 | App | A | 1 |
| TC-PROG-27 | Home on every Valley Explorer page | The traveller page, stop introductions, journal and last questions show Home and the game menu | FR-117 | App | A | 1 |
| TC-PROG-26 | Apna Mela opens a story scene on the line it was left on; another scene begins at its first line | Naya Shehar and Apna Mela open on the same line after the app is closed | FR-117 | App | A | 1 |
| TC-CLS-01 | A teacher sees rotates and switches off the code | The teacher sees, changes and switches off the code; another teacher's class answers 404 | FR-120 | API | A | 1 |
| TC-CLS-02 | Another teachers class does not exist | The teacher sees, changes and switches off the code; another teacher's class answers 404 | FR-120 | API | A | 1 |
| TC-CLS-03 | Teachers add classes only when the school allows it | Teachers add classes only if allowed; changes need the CSRF token; staff correct a name and roll number | FR-120, FR-116 | API | A | 1 |
| TC-CLS-04 | Changes need the csrf token | Teachers add classes only if allowed; changes need the CSRF token; staff correct a name and roll number | FR-120, FR-116 | API | A | 1 |
| TC-CLS-05 | Staff correct a name and roll number | Teachers add classes only if allowed; changes need the CSRF token; staff correct a name and roll number | FR-120, FR-116 | API | A | 1 |
| TC-CLS-06 | Progress for the teacher | The same numbers the app saved | FR-117 | API | A | 1 |
| TC-DCON-01 | Parent contact | Encrypted; only a hint is shown | FR-122 | API | A | 1 |
| TC-DCON-02 | A class request makes one private link each | One private link per student | FR-121 | API | A | 1 |
| TC-DCON-03 | The link opens the form at once | The form shows who is asking and about whom; opening it changes nothing | FR-121 | API | A | 1 |
| TC-DCON-04 | A parent approves and the teacher sees it | Approve reaches the teacher; a no stays on record when asked again | FR-121, FR-124 | API | A | 1 |
| TC-DCON-05 | A no stays on record when the school asks again | Approve reaches the teacher; a no stays on record when asked again | FR-121, FR-124 | API | A | 1 |
| TC-DCON-06 | Wrong old and repeated codes fail (report links; the test is TC-OTP-01) | Wrong, old and used codes fail; the number of codes is limited | FR-122 | API | A | 1 |
| TC-DCON-07 | The number of codes is limited (report links; the test is TC-OTP-02) | Wrong, old and used codes fail; the number of codes is limited | FR-122 | API | A | 1 |
| TC-DCON-08 | One familys pass does not open anothers link (report links; the test is TC-OTP-03) | One family's code does not open another link; revoked, expired and replaced links stop | FR-121 | API | A | 1 |
| TC-DCON-09 | Revoked expired and replaced links stop | One family's code does not open another link; revoked, expired and replaced links stop | FR-121 | API | A | 1 |
| TC-DCON-10 | Taking an OK back | Recorded; sharing stops | FR-124 | API | A | 1 |
| TC-DCON-11 | Without a provider nothing claims to be sent | Without a provider nothing claims to be sent; failures are retried, then reported | FR-123 | API | A | 1 |
| TC-DCON-12 | Failures are retried then reported | Without a provider nothing claims to be sent; failures are retried, then reported | FR-123 | API | A | 1 |
| TC-DCON-13 | The consent form on a small phone | Opens at once without a code; fits 320 px; no serious accessibility problem | FR-121 | E2E | A | 1 |
| TC-DCON-14 | A parent fixes a mistake and approves once | The page says what to fix; the link stops after the answer | FR-121 | E2E | A | 1 |
| TC-OTP-01 | Wrong, old and repeated codes | Fail for a report link | FR-122, FR-126 | API | A | 1 |
| TC-OTP-02 | Number of codes | Limited per link and per address | FR-122 | API | A | 1 |
| TC-OTP-03 | One link's pass | Opens no other link | FR-122 | API | A | 1 |
| TC-VAL-13 | Wrong or used email addresses | A clear message in a pop-up and under the box; nothing is sent | FR-122, FR-128 | E2E | A | 1 |
| TC-ML-01 | The original ranking | 240 made-up students get the same order, fit and hashes as before the class stages | FR-50, FR-127 | Unit | A | 1 |
| TC-ML-02 | Trained parameters and Pearson weights | File fingerprints and the weights 0.55, 0.35, 0.10 are unchanged | FR-50 | Unit | A | 1 |
| TC-ML-03 | Every class uses the trained model | Taps change the interests in classes 8 to 12, and the order is the original one | FR-127 | Unit | A | 1 |
| TC-STAGE-01 | Each class gets its own guidance | Classes 8 to 12; new and returning students; no degree or university from class 11 (`test_stages.py`, `test_stages_api.py`) | FR-127 | Unit, API | A | 1 |
| TC-CRASH-01 | Screens and storage that fail | A message and a way on; answers kept (`crashes.test.ts`, `safe.test.ts`, `crash.spec.ts`) | FR-129 | Unit, E2E | A | 1 |
| TC-SHARE-15 | Teacher approval | Reviewed, approved, then opened by the parent with a code | FR-125, FR-126 | API | A | 1 |
| TC-SHARE-16 | Automatic approval shares at once | Shared at once; never for unfinished games | FR-125 | API | A | 1 |
| TC-SHARE-17 | Automatic approval never shares unfinished games | Shared at once; never for unfinished games | FR-125 | API | A | 1 |
| TC-SHARE-18 | A game restarted after the result blocks approval | A game restarted after the result blocks approval; a rejected result never reaches the parent | FR-125 | API | A | 1 |
| TC-SHARE-19 | A rejected result is kept from the parent | A game restarted after the result blocks approval; a rejected result never reaches the parent | FR-125 | API | A | 1 |
| TC-SHARE-20 | Links can be stopped and sent again | Links stop and can be sent again; without a contact it is approved but not shared | FR-126 | API | A | 1 |
| TC-SHARE-21 | No contact means approved but not shared | Links stop and can be sent again; without a contact it is approved but not shared | FR-126 | API | A | 1 |
| TC-SHARE-22 | Message text | Names nobody | FR-123 | API | A | 1 |
| TC-CACHE-01 | Hits until the version changes or time passes | Used until something changes; every change shows at once; progress is never old | NFR-09 | API | A | 1 |
| TC-CACHE-02 | Every change shows at once | Used until something changes; every change shows at once; progress is never old | NFR-09 | API | A | 1 |
| TC-CACHE-03 | Progress is never stale | Used until something changes; every change shows at once; progress is never old | NFR-09 | API | A | 1 |
| TC-CACHE-04 | Cache and access | A cached list is still refused to others | NFR-42 | API | A | 1 |
| TC-DASH-16 | Every class page has an address that reads back | Page addresses; nickname for a student without a name; only channels that can send are ticked; contact rules match the API; every status has words | FR-120 to FR-126 | Dashboard | A | 1 |
| TC-DASH-17 | A student without a name shows the nickname | Page addresses; nickname for a student without a name; only channels that can send are ticked; contact rules match the API; every status has words | FR-120 to FR-126 | Dashboard | A | 1 |
| TC-DASH-18 | Only channels that can send are ticked | Page addresses; nickname for a student without a name; only channels that can send are ticked; contact rules match the API; every status has words | FR-120 to FR-126 | Dashboard | A | 1 |
| TC-DASH-19 | A parent contact follows the API rules | Page addresses; nickname for a student without a name; only channels that can send are ticked; contact rules match the API; every status has words | FR-120 to FR-126 | Dashboard | A | 1 |
| TC-DASH-20 | Every status the API can send has words | Page addresses; nickname for a student without a name; only channels that can send are ticked; contact rules match the API; every status has words | FR-120 to FR-126 | Dashboard | A | 1 |
| TC-SEC-24 | Dashboard methods | The API lets the dashboard use every method its routes have (a missing `PUT` blocked saving a parent contact) | NFR-69 | API | A | 1 |
| TC-JOURNEY-01 | The whole journey in a browser | Class and code, join, refused joins, contact, request, code, approval, progress, skip, restart, no early result, teacher approval, parent report, stopped link, automatic approval, a parent's no, new code | FR-116 to FR-126 | Browser | A | 1 |

## 3. Authorisation matrix (T-SEC-05)

Each cell is the expected status for a request with a valid token of that kind. The test suite generates one test per cell from `docs/api/openapi.yaml`.

| Route | Anonymous | Student (own) | Student (other's object) | Parent link | Teacher (own class) | Teacher (other class) | Admin | Researcher |
|---|---|---|---|---|---|---|---|---|
| `POST /auth/student/join` | 201 | — | — | — | — | — | — | — |
| `GET /me/profile` | 401 | 200 | — | 401 | 401 | 401 | 401 | 401 |
| `POST /events:batch` | 401 | 200 / 403 (no consent) | 200, with each event for another student's run listed in `rejected` (the request itself succeeds) | 401 | 401 | 401 | 401 | 401 |
| `GET /results/{id}/why` | 401 | 200 | 404 | 401 | 401 | 401 | 401 | 401 |
| `DELETE /share-links/{id}` | 401 | 204 | 404 | 401 | 401 | 401 | 401 | 401 |
| `GET /p/{token}` | 200 if valid, else 404 / 410 | — | — | 200 | — | — | — | — |
| `GET /dash/classes/{id}/roster` | 401 | 401 | — | 401 | 200 | 404 | 200 | 403 |
| `GET /dash/students/{id}/summary` | 401 | 401 | — | 401 | 200 (consented) / 404 | 404 | 200 (audited) | 403 |
| `GET /dash/classes/{id}/students` and `/progress`, `/results`, `/code` | 401 | 401 | — | 401 | 200 | 404 | 200 | 403 |
| `PUT /me/games` | 401 | 200 / 403 (no consent) | — | 401 | 401 | 401 | 401 | 401 |
| `POST /admin/models/{id}:activate` | 401 | 401 | — | 401 | 403 | 403 | 200 / 409 | 403 |
| `GET /research/export` | 401 | 401 | — | 401 | 403 | 403 | 403 | 200 (audited) |
