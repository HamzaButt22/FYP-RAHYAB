# Rahyaab Skill Labs — Week 5+ Post-Assessment Demo (Standalone)

A standalone Expo (SDK 58) / React Native prototype demonstrating **post-assessment student retention** after the 4-week RIASEC + ICAR Blueprint unlocks.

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
