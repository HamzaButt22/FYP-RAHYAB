# Rahyaab Skill Labs — Week 5+ Post-Assessment Demo (Standalone)

A standalone Expo (SDK 58) / React Native prototype demonstrating **post-assessment student retention** after the 4-week RIASEC + ICAR Blueprint unlocks.

> **Frozen (9 Dec 2026):** this copy is the 7 Dec supervisor demo. The labs now live in the main app (`frontend/mobile/src/labs/` and `src/app/labs/`); make all changes there.

It is intentionally kept separate from `frontend/mobile` so it can be demonstrated cleanly to the project supervisor for approval.

## What Is Inside

1. **Blueprint-Adaptive Hub & Growth Radar (`src/app/index.tsx`)**
   - Switch between 3 sample Week-4 student profiles (Pre-Engineering/ICS, Pre-Medical/Allied Health, Commerce/Design).
   - Live **Growth Radar** (`Logic`, `Spatial`, `Working Memory`, `Concept Mastery`, `Readiness`).
   - **Naya Shehar Town Upgrades** unlocked by completing labs + an ethical **Class 9B Cooperative Quest** (no toxic streaks or leaderboards).
2. **Pillar A — Epistemic "Try-a-Day" Career & Concept Sims**
   - *Solar Micro-Grid Lab* (Pre-Engineering / DAE: parallel current & transformer load balancing)
   - *Bug Hunter & Logic Router* (ICS / CS: fixing `IF / ELSE` branching logic against test cases)
   - *Clinic Triage Detective* (Pre-Medical / Allied Health: vitals & homeostasis care)
3. **Pillar B — CHC-Targeted Logic, IQ & Cognitive Training**
   - *Boolean & Deduction Vault* ($G_f$ Fluid Reasoning — unique-solution constraint puzzles)
   - *Spatial Blueprint & Rotation* ($G_v$ Visual-Spatial — pure rotation vs mirror flip)
   - *Train Dispatch Memory* ($G_{wm}$ Working Memory — recall under distraction)
4. **Pillar C — Visual Concept-Mastery Sandboxes**
   - *Balance Scale Algebra* (DragonBox-style visual equation solving)
   - *Reaction Recipe Lab* (Conservation of mass atom balancing)
5. **Pillar D — Life & Family Readiness**
   - *The Family Table Talk* (CASEL SEL branching parent conversation balancing Trust & Clarity)
   - *Effort & Strategy Lab* (Growth Mindset: Safe vs Stretch + strategy shift after failure)

## Upgrades (Dec 2026)

- **Saved progress:** levels, radar, town upgrades and the vibration setting are saved on the phone
  (`@react-native-async-storage/async-storage`) and survive an app reload. Saved data is checked by
  `parseSavedState` in `src/engine/progression.ts`, so a broken save can never crash the app.
- **Haptics:** a light tick on toggles and answers, a success or warning buzz on results (`expo-haptics`;
  on Android it uses `performAndroidHapticsAsync`). The hub has a **Vibration on/off** switch.
  Animations (beam tilt, shape turning) are skipped when the phone's reduce-motion setting is on.
- **Per-game look:** each lab has its own theme file in `src/theme/games/` (UI colours + SVG board colours).
  `contrast.test.ts` checks every text colour pair against WCAG AA (4.5:1).
- **Levels and badges:** every lab has 5–6 levels that open one after another, a level picker, and
  Starter / Skilled / Master badges. Ability on the Growth Radar shows as bands (Starting, Growing, Steady, Strong), never numbers.
- **Boards and mechanics:**
  - Solar Micro-Grid: SVG parallel circuit, load needle gauge, breaker trip state.
  - Bug Hunter: visitor badges routed into gates; rules can be moved up and down (first match wins).
  - Clinic Triage: bedside vitals monitor with an ECG trace.
  - Deduction Vault: vault door with one bolt per rule.
  - Spatial Blueprint: rotation, isometric cube stacks, cube nets, and a turning animation that shows why the mirror is wrong.
  - Train Dispatch: platform numbers flash one at a time, 3 up to 7 digits.
  - Balance Scale Algebra: tilting wooden beam; act on one pan at a time with +1, −1, +x, −x, ÷2, ÷3 and Undo.
  - Reaction Recipe Lab: atom clusters drawn in the before and after trays.
  - Family Table Talk: 5 household scenarios, 4 turns each, speaker faces, and a takeaway card.
  - Effort & Strategy Lab: 5 safe/stretch challenges on a hill-climb board.

## Quick Start (Laptop Web Preview or Phone Expo Go)

```powershell
cd G4-skill-labs
pnpm install
pnpm web       # Instant browser demo for supervisor
# or:
pnpm start     # Scan QR with Expo Go (SDK 58)
```

## Verification Checks

```powershell
pnpm test       # Pure TypeScript engine unit tests (node --test)
pnpm typecheck  # Strict TypeScript check
pnpm lint       # Expo ESLint check
```
