// The labs' text lives in the app's string table under `labs.*` (ADR-0016); this keeps their short keys.
import i18n from '@/i18n';

export function t(key: string, params?: Record<string, string | number>): string {
  return (i18n.t as unknown as (k: string, o?: object) => string)(`labs.${key}`, params);
}
