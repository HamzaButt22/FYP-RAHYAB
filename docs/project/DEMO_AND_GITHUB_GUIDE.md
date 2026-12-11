# Rahyaab: laptop setup, GitHub and demo guide

This guide is for a developer or an AI assistant preparing a **local demonstration** of the main Rahyaab application and the separate G4 Skill Labs prototype. It describes what to run, where to run it, and what to verify. It is not proof that every feature works. Windows PowerShell commands are shown one line at a time; open each terminal in the stated folder. Substitute your own repository path.

For the full Android installation and Windows build troubleshooting, also read [NEW_DEVICE_SETUP.md](NEW_DEVICE_SETUP.md). The root [README](../../README.md) describes the repository. The standalone game's own instructions are in [archive/games/G4-skill-labs/README.md](../../archive/games/G4-skill-labs/README.md).

## 1. What is being demonstrated

| Part | Folder | Purpose | Runs with |
| --- | --- | --- | --- |
| Student app | `frontend/mobile` | Onboarding, student journey, games, paths and results | Android development build, Metro and local API |
| API and scoring | `backend/api`, `backend/scoring` | Student and staff operations, scoring and results | Local Docker stack |
| Teacher dashboard | `frontend/dashboard` | Staff sign-in, classes and student progress | Browser, Vite and local API |
| G4 Skill Labs | `archive/games/G4-skill-labs` | Separate post-assessment game prototype with ten labs | Expo Go or a suitable development build, and its own Metro |
| Documents and design | `docs`, `design` | Requirements, architecture, screen designs and research | Files and browser |

G4 is **standalone**: opening it does not demonstrate integration with the student app or real student results. Its sample profiles and class quest are demo content. Feature descriptions in README files can be older than the running code; check the current branch and actually exercise a feature before claiming it is complete.

### Supervisor presentation order

1. Explain the aim: students play a four-week career exploration journey, then receive suggested paths with reasons. The teacher dashboard and family report are separate views.
2. Show the student app's welcome, join and consent screens, then a synthetic student's home and representative gameplay. Explain that the game lab's four-week shortcut is simulated.
3. Show results and the teacher dashboard only if the local API, synthetic account and developer-operated sign-in are ready. If they are not, state the blocker rather than using an existing student profile.
4. Switch to G4 in Expo Go. Explain that it is a separate prototype; show profile matching, one or two contrasting labs, a level and feedback. Use the longer checklist in section 5 to explore the rest.
5. State what was tested, what was not demonstrated, and any known outstanding security alerts. A running prototype or passing tests do not establish that the product is ready for real students.

## 2. Get the laptop ready

Install Git, Node.js 24, pnpm 12, Python 3.13 and `uv`, Docker Desktop, JDK 17, and Android Studio with the Android SDK, platform tools and an emulator with Google Play. The main app needs its own development build; Expo Go alone cannot run its native modules. See [NEW_DEVICE_SETUP.md](NEW_DEVICE_SETUP.md) for installation details, environment variables, CMake and Windows long-path settings. Allow time and disk space for SDKs, the first Android build and Docker images.

For a new checkout, choose an empty parent folder and run:

```powershell
git clone https://github.com/HamzaButt22/FYP-RAHYAB.git
cd FYP-RAHYAB
git status --short --branch
```

If the work is still on a feature branch, cloning `main` alone will not contain it. Fetch and switch to the branch after the developer has pushed it:

```powershell
git fetch origin
git switch --track origin/BRANCH_NAME
```

Replace `BRANCH_NAME` with the actual branch. Do not create a second clone over an existing folder.

## 3. Before pushing or updating a checkout

**The developer performs Git commits and pushes.** The AI can inspect and explain, but the project instructions prohibit it from committing, pushing, or changing Git settings. Never add real student data, exports, `.env` files, keys, credentials, `.demo/`, dependency folders, build output or personal assistant settings. Do not force-push, discard changes, reset a database, or resolve a conflict blindly.

At the repository root:

```powershell
git status --short --branch
git remote -v
git fetch origin
git log --oneline --decorate -5
git diff --stat
git diff
```

Check untracked file names in `git status` and inspect their contents before staging. `git diff` does not show untracked files. Review `git status --ignored` only if useful; do not add ignored files with force. For the current handoff, G4 changes include `src/theme/games/` and deletion of the old `gamePalettes.ts`, so stage additions **and** deletions. The exact files may change as work continues.

### Push new work for review

The example below is for a new G4/documentation change, not a command to repeat after it was already merged. Start from an up-to-date `main`, create a new feature branch, and review exactly what changed. Never switch branches with uncommitted work that would be overwritten:

```powershell
git status --short --branch
git fetch origin
git switch main
git pull --ff-only origin main
git switch -c feature/describe-your-change
```

Stage only the intended files; the following example is limited to G4 and this guide:

```powershell
git add -A -- archive/games/G4-skill-labs docs/project/DEMO_AND_GITHUB_GUIDE.md
git diff --cached --stat
git diff --cached
git status --short
git commit -m "Upgrade Skill Labs demo and document setup (FR-29)"
```

If there are other intended modified files, stage them explicitly after reviewing them. `git add -A` at the repository root stages **all** tracked changes and all non-ignored new files, so use it only after reviewing the complete status and confirming every item belongs in the commit. Normal Git authorship comes from the developer's existing Git configuration; do not add AI co-author trailers.

After `git fetch origin`, compare the entire branch with the **current** remote main, not just the new commit:

```powershell
git log --oneline origin/main..HEAD
git diff --stat origin/main...HEAD
```

If that comparison shows unrelated commits or files, review them before pushing or opening a pull request. Ask the developer to choose whether that wider work belongs in the PR or to prepare a separate branch. PR #124 merged the earlier app work and PR #126 merged the G4 upgrade; do not repeat the old conflicted PR #125.

If the branch name is suitable and the developer approves the complete branch contents, publish it explicitly (replace `BRANCH_NAME`):

```powershell
git push -u origin HEAD:refs/heads/BRANCH_NAME
```

Open a pull request to `main` on GitHub, review its complete **Files changed** and CI results, and merge according to the team workflow. A rejected push or protected branch is a reason to inspect and coordinate, not force-push. This publishes the branch's existing commits as well as the new commit.

### Bring a clean local checkout up to date

After the PR is merged, first ensure `git status --short` is empty and any needed work is saved and committed. If it is not clean, stop and preserve the work; do not run reset or clean. Then:

```powershell
git fetch origin
git switch main
git pull --ff-only origin main
git status --short --branch
```

If fast-forward fails or switching would overwrite changes, stop and inspect the history with the developer. For an existing feature branch, switch to it and use `git pull --ff-only` only if it has the correct upstream and the working tree is clean. Updating `main` does not update other branches automatically.

### Remove stale remote branches

Only delete a branch after confirming its work is merged or already present on `main`, and that nobody still needs it. Deleting a remote branch uses `git push` and is done by the developer. The two stale CodeQL Dependabot branches were checked on 7 December 2026: the same pinned updates were present on `main`. Verify again before running:

```powershell
git push origin --delete dependabot/github_actions/github/codeql-action/analyze-4.39.5
git push origin --delete dependabot/github_actions/github/codeql-action/init-4.39.5
```

If a branch was already deleted Git will report that; do not force anything. Closing an obsolete pull request and deleting a branch do not resolve security alerts.

## 4. Start a local demo

### Terminal A: database and API

Start Docker Desktop and wait for its engine to be ready. Start the Android emulator first using Android Studio's Device Manager. From the repository root:

```powershell
adb devices
python tools/dev.py up
python tools/dev.py seed
adb reverse tcp:8000 tcp:8000
```

The seed is synthetic development data. `up` creates local configuration and secrets when missing, starts the database, applies migrations and starts the API and jobs; keep those local files private. Check `http://localhost:8000/v1/health` in a browser. If the emulator is restarted, repeat the `adb reverse` command. If several devices are attached, select the intended one with `adb -s DEVICE_SERIAL`.

For the richer synthetic class and results, after the stack is healthy, optionally run from the root:

```powershell
python tools/dev.py demo
```

The script prints the synthetic demo details. It refuses to recreate an existing demo; do not use `--fresh` unless the developer explicitly authorizes deleting the existing demo students and forms. The local demo teacher password is stored in a git-ignored private file. Have the developer enter it personally; an AI must not open, display, copy or share that file or other secrets. Staff two-step setup may also require the developer. The demo data and its output must remain synthetic and local.

### Terminal B: main Android app

From the repository root, in a separate terminal:

```powershell
cd frontend/mobile
pnpm install --frozen-lockfile
pnpm android
```

The last command builds and installs the development app and may take a long time. Repeat the native build when needed after native dependency or configuration changes. For subsequent runs, start Metro from this same folder:

```powershell
pnpm start
```

Open the installed **Rahyaab** development app in the emulator and connect to the Metro server shown in that terminal. If it asks for an existing student's PIN, do not guess it, inspect that student's data, or reset their profile. Use an authorized synthetic test profile or **Add a student** with local development data. A seeded development class code is `RYB-4K2`; available synthetic consent codes are documented in `database/seed/dev_seed.sql`. Demo-class details are printed by `python tools/dev.py demo` when created. Follow the consent and age screens as displayed; do not claim that a demonstration replaces real consent.

### Terminal C: standalone G4

From the repository root, use a different terminal and port from the main app:

```powershell
cd archive/games/G4-skill-labs
pnpm install --frozen-lockfile
pnpm exec expo start --port 8083 --localhost
```

In another terminal, with the emulator connected:

```powershell
adb reverse tcp:8083 tcp:8083
```

Open the matching SDK-compatible Expo Go on the emulator and connect to `exp://127.0.0.1:8083`, or use the project URL printed by Expo. Metro for the main app and G4 must use different ports; do not stop an unfamiliar process to free a port. If Expo Go reports an SDK incompatibility, follow Expo's displayed instructions or use a matching development build. To preview on the laptop instead, run `pnpm web` from `archive/games/G4-skill-labs`; web appearance and haptics are not a substitute for Android testing.

### Terminal D: teacher dashboard, optional

From the repository root:

```powershell
cd frontend/dashboard
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL Vite prints, normally `http://localhost:5173`. The API must be running. Use only the synthetic demo teacher and class. If credentials or a two-step code are required, hand control to the developer. Never use real students for a demo without an appropriate separate process.

## 5. Demo script and evidence

Record the date, branch and commit (`git status --short --branch`, `git log -1 --oneline`) and whether there are local modifications. Show the emulator and narrate actual interactions. Screenshots should contain only synthetic or nonsensitive data. Do not claim a feature was demonstrated if the flow was blocked.

**Main app:** Show the welcome and join screens, then join with a synthetic local profile. Show consent handling, home, the week journey and available game experiences. When possible play representative parts of Valley Explorer, Apna Mela and Naya Shehar, then show Explore, paths, and results. Results may require completing the relevant journey and a working API. In a development build the Game lab has a **Demo: play four weeks** shortcut; explain that it simulates progress and is not a normal student's play-through. Test pause/resume and navigation if time allows. Show the teacher dashboard and a synthetic class only after the developer signs in.

**G4:** Show the hub and switch between its sample profiles; observe the recommendations. Show the radar, town upgrades and level cards. Demonstrate representative interactions: power loads and check the breaker in Solar; edit and run rules in Bug Hunter; select checks and care in Triage; solve the logic and spatial puzzles; recall a sequence in Dispatch; manipulate the scale in Algebra; balance atoms in Reaction Recipe; choose dialogue in Family Talk; and try Safe or Stretch in Effort & Strategy. Show the level picker, feedback and a saved-progress reload when feasible. Physical haptics need a real phone. Say explicitly which levels and devices were actually tested.

**Report:** Separate implemented, observed working, tested only automatically, blocked, and not yet inspected. Include commands, pass/fail/skip counts, warnings, devices, errors and next steps. Avoid a percentage complete unless there is a defined and measured basis for it. Do not assert all files or all games are complete based only on passing unit tests.

## 6. Checks and troubleshooting

Run these from their respective folders; install dependencies first. A passing command does not prove end-to-end behavior.

```powershell
cd frontend/mobile
pnpm lint
pnpm typecheck
pnpm test
```

```powershell
cd archive/games/G4-skill-labs
pnpm lint
pnpm typecheck
pnpm test
```

```powershell
cd frontend/dashboard
pnpm test
pnpm build
```

```powershell
cd backend/api
uv sync
uv run pytest -q
```

Each `cd` above starts from the repository root in a fresh terminal. Read the test summary: skipped database tests are not passes. To run the wider project checks, consult `python tools/dev.py` and the test documentation; some checks require the running stack and additional tools.

| Symptom | Check |
| --- | --- |
| Docker connection error | Start Docker Desktop, wait for the engine, then retry `python tools/dev.py up`. |
| App says offline | Check API health and run `adb reverse tcp:8000 tcp:8000` for the correct emulator. |
| Metro port busy | Inspect the owner and use a free port; do not terminate someone else's server. |
| Dev build opens to its server chooser | Enter the main Metro URL printed by its terminal; G4 uses its separate port. |
| Android build fails on Windows | See long-path, CMake and SDK guidance in [NEW_DEVICE_SETUP.md](NEW_DEVICE_SETUP.md). |
| Existing profile requests PIN | Use a separate authorized synthetic profile; do not guess or reset existing data. |
| `pnpm install --frozen-lockfile` fails | Inspect the lockfile and tool version; do not silently update dependencies. |

To stop a Metro or Vite server you started, press Ctrl+C in its terminal. To stop the local stack while keeping its data, run `python tools/dev.py down` from the repository root. Never run the reset or fresh-demo commands without explicit authorization.

## 7. Prompt to give an AI assistant

> Read `AGENTS.md` and `docs/project/DEMO_AND_GITHUB_GUIDE.md`. Inspect Git status and report the branch and uncommitted changes without changing Git. Using only synthetic local demo data, set up and demonstrate the current main Rahyaab mobile app and teacher dashboard, then the standalone G4 Skill Labs on an Android emulator. Start only the services needed; use separate Metro ports. Never inspect secrets, real student data or an existing student's profile. Ask me to enter any required credentials or PIN. Show the screens and describe what each interaction does. Run the relevant checks, report failures, warnings and skipped tests, and clearly distinguish what you observed from what remains untested or blocked. Do not commit, push, reset or delete anything.
