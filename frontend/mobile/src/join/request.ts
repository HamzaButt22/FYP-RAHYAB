// What joining sends (POST /v1/auth/student/join, or /individual with no class code, FR-03). Pure, so it is
// tested without a phone: the server rejects unknown fields (extra = forbid), so the shape must be exact.

export type JoinFields = {
  /** null: joining on your own, with no class. */
  classCode: string | null;
  nickname: string;
  grade: number;
  birthYear: number;
  birthMonth: number;
  lang: 'en';
};

export type DeviceFields = { device_tier: string; os_major: number; app_version: string; public_key: string };

export function joinRequest(form: JoinFields, device: DeviceFields): { path: string; body: Record<string, unknown> } {
  const common = {
    grade: form.grade,
    birth_year: form.birthYear,
    birth_month: form.birthMonth,
    nickname: form.nickname,
    lang: form.lang,
    device,
  };
  return form.classCode === null
    ? { path: '/auth/student/individual', body: common }
    : { path: '/auth/student/join', body: { class_code: form.classCode, ...common } };
}
