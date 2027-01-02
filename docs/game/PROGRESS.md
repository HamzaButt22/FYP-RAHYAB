# Game progress, resume, restart and skip

How the app knows how far a student is in each game, and when a result may be made. Requirements: FR-116 to FR-119. Code: `frontend/mobile/src/game/status.ts` and `gameActions.ts` on the phone, `backend/api/src/rahyaab_api/completion.py` on the server. Diagram: `docs/university/fyp1-diagrams/rahyaab-game-lifecycle.svg`.

## Progress

Progress is measured from each game's own save, never guessed.

| Game | What counts | Units |
|---|---|---|
| Valley Explorer | 8 stops and the closing reflection | 9 |
| Apna Mela | 15 stall visits and 20 cards | 35 |
| Naya Shehar | every step of its four scored weeks (30 + 29 + 30 + 29) | 118 |

- Percent = done / total, rounded down. An unfinished game shows 99% at most. A completed game always shows 100%.
- "All games" = the average of the three, rounded down. It is 100% only when all three are.
- Status: not started, in progress, skipped, completed.

The phone and the server use the same rule. The phone sends its numbers after the family's OK (`PUT /v1/me/games`). Before that, progress stays on the phone and the teacher's page only says how many students are waiting.

## The controls

| Control | Where | What it does |
|---|---|---|
| Home | Inside every game, and its menu | Saves and opens the student's Home screen. Nothing is lost |
| Resume | Home, and the activities screen | Opens the game at the exact place it was left, also after the app was closed |
| Restart | Home, the activities screen and the in-game menu | Asks first. Yes resets that game only; No changes nothing |
| Skip | Home and the in-game menu | Marks the game Skipped, keeps its progress, moves to the next game. Resume takes the skip back |

- Resume skips the finger warm-up and opens the saved place. Story scenes in Apna Mela and Naya Shehar open on the same line.
- When every game is finished or skipped and something is still missing, the app opens the page that shows what is left.
- A completed game can't be restarted or skipped.
- Restart doesn't delete what was already uploaded (events are append-only, ADR-0005). It starts a new attempt, and the server leaves older answers of that game out of the result.
- A skipped game is never evidence for a result.

## When a result is made

All three games must be completed, and the server must hold answers from each of them. If not, `POST /v1/results/compute` answers 409 `games_incomplete` with the games that are left, and the app shows "Your activities are not completed yet. Complete the remaining games to receive your recommendation." The check is in the API, so a changed app can't get round it.

Students who finished on an older app version have no progress rows. For them, four completed weeks count as before, so nobody loses a result.

## Limits

- An unfinished game's exact place is kept on the phone only. On a new phone, completed games come back from the server; an unfinished one starts again.
