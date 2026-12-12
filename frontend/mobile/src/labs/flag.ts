// Skill Labs and the Electronics bench (FR-113) are unfinished, so pilot builds hide them (AUDIT-1-013).
// A demo or teacher-review build turns them on with EXPO_PUBLIC_SKILL_LABS=true (read when the app is bundled).
export const SKILL_LABS = process.env.EXPO_PUBLIC_SKILL_LABS === "true";
