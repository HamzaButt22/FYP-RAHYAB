-- Synthetic development data only. Never load into staging or production. Safe to run more than once.
-- Load it with `python tools/dev.py seed`: the codes are stored as keyed hashes (HMAC with the local CODE_PEPPER
-- from infra/docker/.env), which dev.py computes and passes in as psql variables (:'h_...').
-- Class codes (development only): RYB-4K2 (class 9-A), RYB-7Q9 (class 10-B).
-- Consent-slip claim codes (development only):
--   DEVA-2222  class 9-A, Form A (parent), recorded, school register says 13-15
--   DEVA-3333  class 9-A, Form A (parent), printed but NOT recorded yet (cannot be claimed)
--   DEVS-4444  class 10-B, Form C (adult self-consent), recorded, school register says 18-19
-- Real codes are made only by the admin command (python -m rahyaab_api.admin; random, no look-alike letters).
-- These are fixed and easy to type on purpose, so everyone tests with the same ones.
INSERT INTO school (id, name, district, type, board)
VALUES ('00000000-0000-4000-8000-000000000001', 'Demo Model School', 'Rawalpindi', 'govt', 'FBISE')
ON CONFLICT (id) DO NOTHING;

INSERT INTO school_class (id, school_id, grade, section, code_hash, code_expires_at) VALUES
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 9, 'A',
   :'h_class_9a', now() + interval '90 days'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 10, 'B',
   :'h_class_10b', now() + interval '90 days')
ON CONFLICT (id) DO UPDATE SET code_hash = EXCLUDED.code_hash, code_expires_at = EXCLUDED.code_expires_at;

-- A free pilot licence, so the class codes work (ADR-0015).
INSERT INTO licence (id, kind, school_id, ends_at)
VALUES ('00000000-0000-4000-8000-000000000201', 'pilot', '00000000-0000-4000-8000-000000000001', now() + interval '1 year')
ON CONFLICT (id) DO UPDATE SET ends_at = EXCLUDED.ends_at;

-- A teacher who records consent slips (no password: staff login is not built yet).
INSERT INTO staff_user (id, school_id, email, password_hash, role)
VALUES ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001',
        'teacher@demo.invalid', '!', 'teacher')
ON CONFLICT (id) DO NOTHING;

INSERT INTO consent_slip (id, class_id, kind, form_serial, claim_code_hash, research_opt_in, notice_version,
                          recorded_by, recorded_at, verified_age_band, expires_at) VALUES
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000101', 'parent', 'DEV-0001',
   :'h_slip_2222', true, '2026-11', '00000000-0000-4000-8000-000000000301', now(), '13-15',
   now() + interval '60 days'),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000101', 'parent', 'DEV-0002',
   :'h_slip_3333', false, '2026-11', NULL, NULL, NULL, now() + interval '60 days'),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000102', 'self', 'DEV-0003',
   :'h_slip_4444', false, '2026-11', '00000000-0000-4000-8000-000000000301', now(), '18-19',
   now() + interval '60 days')
ON CONFLICT (id) DO UPDATE SET claim_code_hash = EXCLUDED.claim_code_hash;

-- A development content pack, until real packs exist (RFC-0001). Events name it as their content_version
-- (frontend/mobile/src/game/content.ts), and every item_id a module sends must be listed here, or the API
-- rejects the event as unknown_item. Never activated outside a developer's machine.
INSERT INTO content_pack (id, class_mode, min_app, sha256, signature, manifest, size_bytes, storage_uri, active)
VALUES ('dev-2026.11.0', 'matric', '0.1.0', 'dev', 'dev', '{"note": "development only"}', 1, 'dev://none', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO item (id, kind, construct, pair, content_version) VALUES
  ('sample_pick_one', 'choice', 'interests', 'R-S', 'dev-2026.11.0'),
  -- The sample Ink story (design/game/story/sample.ink); runner.test.ts checks every measured choice is here.
  ('story_prologue_saturday', 'choice', 'interests', 'R-S', 'dev-2026.11.0'),
  ('story_prologue_fair', 'choice', 'interests', 'A-C', 'dev-2026.11.0'),
  -- Valley Explorer (frontend/mobile/src/game/valley, bridge in valleyBridge.ts). One pick of several options
  -- is sent as one choice_made per option passed over, so these choice items have no single pair.
  ('valley_caravan', 'choice', 'interests', NULL, 'dev-2026.11.0'),
  ('valley_workshop', 'choice', 'interests', NULL, 'dev-2026.11.0'),
  ('valley_park_task', 'choice', 'interests', NULL, 'dev-2026.11.0'),
  ('valley_park_role', 'choice', 'interests', NULL, 'dev-2026.11.0'),
  -- Its puzzle items (the practice item of each level is never sent), by task family.
  ('valley_wo1', 'task_item', 'aptitude:PLN', NULL, 'dev-2026.11.0'),
  ('valley_wo2', 'task_item', 'aptitude:PLN', NULL, 'dev-2026.11.0'),
  ('valley_wo3', 'task_item', 'aptitude:PLN', NULL, 'dev-2026.11.0'),
  ('valley_wo4', 'task_item', 'aptitude:PLN', NULL, 'dev-2026.11.0'),
  ('valley_wo5', 'task_item', 'aptitude:PLN', NULL, 'dev-2026.11.0'),
  ('valley_wo6', 'task_item', 'aptitude:PLN', NULL, 'dev-2026.11.0'),
  ('valley_mr1', 'task_item', 'aptitude:SPA', NULL, 'dev-2026.11.0'),
  ('valley_mr2', 'task_item', 'aptitude:SPA', NULL, 'dev-2026.11.0'),
  ('valley_mr3', 'task_item', 'aptitude:SPA', NULL, 'dev-2026.11.0'),
  ('valley_mr4', 'task_item', 'aptitude:SPA', NULL, 'dev-2026.11.0'),
  ('valley_mr5', 'task_item', 'aptitude:SPA', NULL, 'dev-2026.11.0'),
  ('valley_mr6', 'task_item', 'aptitude:SPA', NULL, 'dev-2026.11.0'),
  ('valley_pg1', 'task_item', 'aptitude:ABS', NULL, 'dev-2026.11.0'),
  ('valley_pg2', 'task_item', 'aptitude:ABS', NULL, 'dev-2026.11.0'),
  ('valley_pg3', 'task_item', 'aptitude:ABS', NULL, 'dev-2026.11.0'),
  ('valley_pg4', 'task_item', 'aptitude:ABS', NULL, 'dev-2026.11.0'),
  ('valley_pg5', 'task_item', 'aptitude:ABS', NULL, 'dev-2026.11.0'),
  ('valley_pg6', 'task_item', 'aptitude:ABS', NULL, 'dev-2026.11.0'),
  ('valley_vl1', 'task_item', 'aptitude:LOG', NULL, 'dev-2026.11.0'),
  ('valley_vl2', 'task_item', 'aptitude:LOG', NULL, 'dev-2026.11.0'),
  ('valley_vl3', 'task_item', 'aptitude:LOG', NULL, 'dev-2026.11.0'),
  ('valley_vl4', 'task_item', 'aptitude:LOG', NULL, 'dev-2026.11.0'),
  ('valley_vl5', 'task_item', 'aptitude:LOG', NULL, 'dev-2026.11.0'),
  ('valley_vl6', 'task_item', 'aptitude:LOG', NULL, 'dev-2026.11.0'),
  -- Apna Mela (frontend/mobile/src/game/mela, bridge in melaBridge.ts): the stall walked to, and the answer
  -- chosen on a "What would you do?" card.
  ('mela_stall', 'choice', 'interests', NULL, 'dev-2026.11.0'),
  ('mela_what', 'choice', 'interests', NULL, 'dev-2026.11.0')
ON CONFLICT (id, content_version) DO NOTHING;
