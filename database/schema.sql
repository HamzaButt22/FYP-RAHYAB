-- Rahyaab PostgreSQL 16 schema, version 1.14 (draft; the ERD in docs/architecture/diagrams/erd/ shows the same tables).
-- v1.1 (2026-11-05): student.age_band and student.situation; self-consent; route and help flags (FR-99..104).
-- v1.2 (2026-11-05): research_demographics (opt-in, separate role); staff password reset tokens.
-- v1.3 (2026-11-07, review fixes): consent slips; item keyed by content version; quarantine linked to the
--   student; trait_estimate versioned; content packs per class mode; shared auth state (OTP, MFA, sessions,
--   re-link codes, rate limits); integrity checks; model kinds per mode; FK indexes; explicit roles and grants.
-- v1.4 (2026-11-11, review fixes): age assurance from school records (consent_slip.kind and verified_age_band,
--   student.age_verified, flag 'age_mismatch'); slips exist before they are recorded; licences (pilot,
--   institution, individual) gate class-code joins.
-- v1.5 (2026-11-14): nicknames unique within a class (case-insensitive), so teachers can tell students
--   apart; blocked_device for phones an admin has blocked; class and claim codes stored as HMAC.
-- v1.6 (2026-11-14): removing a student archives them (student.archived_at) so a mistake can be undone;
--   never-consented archived profiles are deleted 30 days after archiving.
-- v1.7 (2026-11-15): school_file keeps a sealed copy of each school-file password (AES-256-GCM, key derived
--   from CODE_PEPPER outside the database), so a lost password can be given again; deleted after 400 days.
-- v1.8 (2026-11-17): staff sign-in (FR-71, FR-106): staff_user.mfa_last_step stops a code being used twice;
--   staff_session.mfa_pending_secret holds a new authenticator key until its first code is entered;
--   password_reset.purpose tells an invite link from a reset link; email_outbox queues staff emails.
-- v1.9 (2026-11-18): consent_slip.teacher_visibility records the teacher box on Forms A and C; a claimed
--   slip with it ticked gives the student a 'teacher_visibility' consent (FR-78: staff see only those).
--   The jobs worker may read sitting and game_run and write flag (automatic flags, FR-73).
-- v1.10 (2026-11-18): teachers print consent forms from the dashboard, so the API may INSERT the sealed copy of
--   each file's password into school_file; it still cannot read, change or delete it.
-- v1.11 (2026-12-09): student_course, the student's own course list (FR-111, RFC-0006): course id and status
--   only, plus who confirmed it on the dashboard and when. No certificates or provider accounts (ADR-0011).
-- v1.12 (2026-12-10): school_course, courses a school with an active licence adds for its own students (FR-115).
-- v1.13 (2026-12-10): consent method 'parent_link', the family OK for a student with no class (RFC-0004).
-- v1.14 (2026-12-13): career.title_ur and summary_ur dropped; stream names are English only (ADR-0016, AUDIT-1-009).
--   School content only, no student data; removing one only hides it (removed_at), so My courses keeps its title.
-- The migrations live in backend/api/migrations (Alembic): 0001 applies this file to an empty database and
-- later revisions bring older databases up to date. This file is always the complete current design.
-- Conventions: snake_case; UUID keys (UUIDv7 for events); timestamptz in UTC; no personal data
-- outside guardian_contact, consent_slip (form serial only) and staff_user; every FK has an index.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------ identity and consent
CREATE TABLE school (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(name) <= 120),
  district    text NOT NULL,
  type        text NOT NULL CHECK (type IN ('govt', 'private', 'chain')),
  board       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE school_class (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        uuid NOT NULL REFERENCES school (id) ON DELETE CASCADE,
  grade            smallint NOT NULL CHECK (grade BETWEEN 8 AND 12),
  section          text NOT NULL CHECK (length(section) <= 8),
  code_hash        text NOT NULL UNIQUE,              -- HMAC-SHA256 of the class code (key: CODE_PEPPER)
  code_expires_at  timestamptz NOT NULL,
  UNIQUE (school_id, grade, section)
);
CREATE INDEX ON school_class (school_id);

CREATE TABLE student (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id        uuid REFERENCES school_class (id) ON DELETE SET NULL,   -- null on the individual path
  nickname        text NOT NULL CHECK (length(nickname) BETWEEN 2 AND 20),
  grade           smallint NOT NULL CHECK (grade BETWEEN 8 AND 12),
  board           text,
  current_group   text,
  district        text,                               -- optional; library 'near you' only, never scored
  age_band        text NOT NULL CHECK (age_band IN ('13-15', '16-17', '18-19', '20-24', '25+')),  -- never the birth year
  age_verified    boolean NOT NULL DEFAULT false,     -- true when the band came from the school's admission register
                                                      -- (via a recorded consent slip), not from the student's own answer
  situation       text CHECK (situation IN ('repeating_class', 'private_candidate', 'returning_learner',
                                            'changed_board', 'o_a_level', 'dae', 'madrassa_or_foreign')),
  marks           jsonb CHECK (marks IS NULL OR (jsonb_typeof(marks) = 'object' AND pg_column_size(marks) <= 512)),
                                                      -- optional, subject -> 0..100 (keys and range checked in the API)
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_active_at  timestamptz NOT NULL DEFAULT now(),
  class_checked_at timestamptz,                       -- last class check-in (FR-101); null: never, the join date counts
  -- Taken off the class list by an admin or teacher (admin.py student-remove); restorable (student-restore).
  archived_at     timestamptz,
  archived_reason text CHECK (archived_reason IN ('left', 'stranger', 'misuse', 'other')),
  CONSTRAINT student_archived_check CHECK ((archived_at IS NULL) = (archived_reason IS NULL))
);
CREATE INDEX ON student (class_id);
-- One nickname per class, ignoring case: two "Ali_10"s on one class list would confuse the teacher.
-- Archived students free their nickname; restoring checks it is still free.
CREATE UNIQUE INDEX student_class_nickname_key ON student (class_id, lower(nickname))
  WHERE class_id IS NOT NULL AND archived_at IS NULL;
CREATE INDEX ON student (last_active_at);           -- retention job

-- Licences (ADR-0015). A class code works only while its school holds an active pilot or institution licence;
-- individual subscriptions (post-MVP) attach to one student. No payment or card data is ever stored here:
-- institutions pay by invoice, individuals through the app store's billing.
CREATE TABLE licence (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL CHECK (kind IN ('pilot', 'institution', 'individual')),
  school_id   uuid REFERENCES school (id) ON DELETE CASCADE,
  student_id  uuid REFERENCES student (id) ON DELETE CASCADE,
  seats       integer CHECK (seats IS NULL OR seats > 0),   -- null = unlimited (pilot)
  starts_at   timestamptz NOT NULL DEFAULT now(),
  ends_at     timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT licence_period_check CHECK (ends_at > starts_at),
  CONSTRAINT licence_holder_check CHECK (
    (kind = 'individual' AND student_id IS NOT NULL AND school_id IS NULL)
    OR (kind <> 'individual' AND school_id IS NOT NULL AND student_id IS NULL))
);
CREATE INDEX ON licence (school_id);
CREATE INDEX ON licence (student_id);

-- Restricted: only the guardian_rw role may read or write this table.
CREATE TABLE guardian_contact (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id            uuid NOT NULL UNIQUE REFERENCES student (id) ON DELETE CASCADE,
  phone_e164_encrypted  bytea NOT NULL,             -- AES-256-GCM envelope (DATA_GOVERNANCE.md §4)
  relation              text NOT NULL
);

-- School path (FR-05a, FR-100): each paper form carries a one-time claim code on its tear-off slip.
-- A slip row is created when the form is printed (kind: 'parent' = Form A, signed by a parent for a student
-- under 18; 'self' = Form C, signed by a student aged 18+). When the signed form comes back, the teacher
-- records it AND copies the student's age band from the school's admission register (verified_age_band).
-- Only recorded slips can be claimed. The student's own birth-year answer never grants consent by itself.
-- The paper form stays with the school.
CREATE TABLE consent_slip (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id          uuid NOT NULL REFERENCES school_class (id) ON DELETE CASCADE,
  kind              text NOT NULL DEFAULT 'parent' CHECK (kind IN ('parent', 'self')),
  form_serial       text NOT NULL CHECK (length(form_serial) <= 20),   -- printed on the paper form
  claim_code_hash   text NOT NULL UNIQUE,               -- HMAC-SHA256 of the claim code (CODE_PEPPER)
  research_opt_in   boolean NOT NULL DEFAULT false,
  teacher_visibility boolean NOT NULL DEFAULT false,   -- the teacher box was ticked on the signed form
  notice_version    text NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),  -- printed
  recorded_by       uuid,                               -- FK added below (staff_user is defined later)
  recorded_at       timestamptz,                        -- null until the signed form is back
  verified_age_band text CHECK (verified_age_band IN ('13-15', '16-17', '18-19', '20-24', '25+')),
  claimed_at        timestamptz,
  expires_at        timestamptz NOT NULL,               -- unclaimed slips expire after 60 days
  UNIQUE (class_id, form_serial),
  CONSTRAINT consent_slip_recorded_check CHECK (
    (recorded_at IS NULL) = (recorded_by IS NULL) AND (recorded_at IS NULL) = (verified_age_band IS NULL)),
  CONSTRAINT consent_slip_kind_band_check CHECK (
    verified_age_band IS NULL OR (kind = 'parent') = (verified_age_band IN ('13-15', '16-17'))),
  CONSTRAINT consent_slip_claim_check CHECK (claimed_at IS NULL OR recorded_at IS NOT NULL)
);
CREATE INDEX ON consent_slip (class_id);

-- The encrypted Excel files the admin command writes for a class (register.py). Only the password is kept,
-- sealed (AES-256-GCM, key derived from CODE_PEPPER, bound to the row id); the files stay at the school.
-- Read only by the admin command (owner role); every reveal is audit-logged. Deleted after 400 days (jobs).
CREATE TABLE school_file (
  id               uuid PRIMARY KEY,                   -- made by the admin command; part of the seal
  class_id         uuid NOT NULL REFERENCES school_class (id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('slips_and_register', 'class_list')),
  file_names       text NOT NULL CHECK (length(file_names) BETWEEN 1 AND 600),  -- school, class, forms, date
  sealed_password  bytea NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON school_file (class_id);

CREATE TABLE consent (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id      uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  type            text NOT NULL CHECK (type IN ('parent', 'assent', 'research', 'teacher_visibility', 'self')),
  method          text NOT NULL CHECK (method IN ('school_form', 'otp', 'in_app', 'self', 'parent_link')),
                                                       -- self = adult 18+; parent_link = family link (P-02)
  notice_version  text NOT NULL,
  granted_at      timestamptz NOT NULL DEFAULT now(),
  withdrawn_at    timestamptz,
  recorded_by     uuid,                                -- staff who recorded a school form (FK below)
  slip_id         uuid REFERENCES consent_slip (id) ON DELETE SET NULL, -- the paper slip it came from
  CHECK (method <> 'school_form' OR (recorded_by IS NOT NULL AND slip_id IS NOT NULL))
);
CREATE INDEX ON consent (student_id, type);
CREATE INDEX ON consent (recorded_by);
CREATE INDEX ON consent (slip_id);

CREATE TABLE device (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id   uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  device_tier  text NOT NULL CHECK (device_tier IN ('low', 'mid', 'high')),   -- coarse; no model name
  os_major     smallint NOT NULL,                     -- Android major version only
  public_key   text NOT NULL,                         -- Keystore key; refresh requests are signed with it
  ram_class    text CHECK (ram_class IN ('<=3GB', '4GB', '6GB', '>=8GB')),
  app_version  text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON device (student_id);

-- Phones an admin has blocked (admin.py device-block): they cannot join or refresh again. Only the SHA-256
-- of the public key is kept, the same digest the rate-limit keys use, so a blocked phone that never
-- joined (one that hit the join limit) can be blocked from the audit log entry alone.
CREATE TABLE blocked_device (
  key_hash    text PRIMARY KEY,
  reason      text NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
  blocked_by  text NOT NULL,                         -- 'admin-cli' now; a staff id from the dashboard later
  blocked_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refresh_token (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id    uuid NOT NULL REFERENCES device (id) ON DELETE CASCADE,
  family_id    uuid NOT NULL,                        -- reuse revokes the whole family
  token_hash   text NOT NULL UNIQUE,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  revoked_at   timestamptz
);
CREATE INDEX ON refresh_token (family_id);
CREATE INDEX ON refresh_token (device_id);

-- ------------------------------------------------------------------ content and gameplay
CREATE TABLE content_pack (
  id            text PRIMARY KEY,                    -- story-YYYY.MM.N
  class_mode    text NOT NULL CHECK (class_mode IN ('matric', 'inter', 'university', 'alevel')),
  min_app       text NOT NULL,
  sha256        text NOT NULL,
  signature     text NOT NULL,                       -- Ed25519 over the manifest
  manifest      jsonb NOT NULL,
  size_bytes    integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 20000000),
  storage_uri   text NOT NULL,                       -- served with HTTP Range support (resume on 3G)
  active        boolean NOT NULL DEFAULT false,
  activated_at  timestamptz,
  activated_by  uuid                                 -- FK added below
);
CREATE UNIQUE INDEX one_active_pack ON content_pack (class_mode) WHERE active;

CREATE TABLE item (
  id               text NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('planner_option', 'choice', 'reaction', 'task_item', 'value_dilemma')),
  construct        text NOT NULL,
  pair             text,                             -- e.g. R-S for forced-choice items
  content_version  text NOT NULL REFERENCES content_pack (id),
  params           jsonb NOT NULL DEFAULT '{}'::jsonb, -- TIRT loadings/thresholds, GRM a/b_k, Rasch b
  PRIMARY KEY (id, content_version)                   -- recalibrated items coexist with old ones (ADR-0005)
);
CREATE INDEX ON item (content_version);

CREATE TABLE sitting (
  id           uuid PRIMARY KEY,
  student_id   uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  device_id    uuid NOT NULL REFERENCES device (id) ON DELETE CASCADE,
  started_at   timestamptz NOT NULL,                  -- created by the run_start event (RFC-0002)
  ended_at     timestamptz,
  calibration  jsonb
);
CREATE INDEX ON sitting (student_id);
CREATE INDEX ON sitting (device_id);

CREATE TABLE game_run (
  id               uuid PRIMARY KEY,
  sitting_id       uuid NOT NULL REFERENCES sitting (id) ON DELETE CASCADE,
  week             smallint NOT NULL CHECK (week BETWEEN 0 AND 4),
  story_version    text NOT NULL,
  content_version  text NOT NULL REFERENCES content_pack (id),
  practice         boolean NOT NULL DEFAULT false,
  completed        boolean NOT NULL DEFAULT false,
  flags            jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX ON game_run (sitting_id);
CREATE INDEX ON game_run (content_version);

-- Append-only. Partitioned by month on event_id: UUIDv7 keys sort by creation time, so each month
-- is a UUID range, and event_id alone can stay the primary key (needed for ON CONFLICT dedupe, RFC-0002).
-- The API accepts only version-7 UUIDs whose embedded time is within [now - 60 days, now + 1 day]; others
-- (dead or reset phone clocks, tampering) go to quarantine with reason 'clock', so the default partition
-- stays empty in normal operation. A monthly maintenance task (run as rahyaab_owner) creates the next two partitions
-- (bounds = the first and last millisecond of the month as a 48-bit hex prefix, zero-filled) and drops
-- partitions older than 12 months; the retention job also deletes default-partition rows older than 12 months.
-- (run_id, seq) uniqueness and per-run monotonic time are enforced by the API before insert (a unique index
-- on a partitioned table must include the partition key); duplicates are rejected with reason 'sequence'.
CREATE TABLE raw_event (
  event_id      uuid NOT NULL,                       -- UUIDv7 from the device
  run_id        uuid NOT NULL REFERENCES game_run (id) ON DELETE CASCADE,
  seq           integer NOT NULL CHECK (seq >= 0),
  type          text NOT NULL,
  monotonic_ms  double precision NOT NULL CHECK (monotonic_ms >= 0),
  item_id       text,                                -- with content_version, checked against item by the API
  a11y_mode     boolean NOT NULL DEFAULT false,
  data          jsonb NOT NULL CHECK (pg_column_size(data) <= 1024),
  received_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id),
  CHECK (substr(event_id::text, 15, 1) = '7')         -- UUID version 7 (PG 16 has no uuid_extract_version)
) PARTITION BY RANGE (event_id);
CREATE INDEX ON raw_event (run_id, seq);
-- 2026-11-01T00:00Z = 0x01A19467E800 ms; 2026-12-01T00:00Z = 0x01A22EE6B000 ms (UUIDv7 48-bit time prefix)
CREATE TABLE raw_event_2026_11 PARTITION OF raw_event
  FOR VALUES FROM ('01a19467-e800-0000-0000-000000000000') TO ('01a22ee6-b000-0000-0000-000000000000');
CREATE TABLE raw_event_default PARTITION OF raw_event DEFAULT;

-- Rejected events (RFC-0002). Linked to the student so erasure and consent withdrawal remove them too;
-- deleted after 30 days by the retention job. Insert with ON CONFLICT (event_id) DO NOTHING.
CREATE TABLE quarantine (
  event_id     uuid PRIMARY KEY,
  student_id   uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  run_id       uuid,                                 -- may not exist yet (order-dependent rejection)
  reason       text NOT NULL CHECK (reason IN ('schema', 'unknown_run', 'sequence', 'monotonic', 'size',
                                               'unknown_version', 'unknown_item', 'clock', 'consent')),
  payload      jsonb NOT NULL CHECK (pg_column_size(payload) <= 2048),
  received_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON quarantine (student_id);
CREATE INDEX ON quarantine (received_at);

-- ------------------------------------------------------------------ results and library
CREATE TABLE model_version (
  id               text PRIMARY KEY,                 -- e.g. m3-congruence-2026.11.0
  kind             text NOT NULL CHECK (kind IN ('irt', 'ability', 'values', 'congruence', 'ranker', 'rules', 'explainer')),
  class_mode       text NOT NULL CHECK (class_mode IN ('matric', 'inter', 'university', 'alevel')),  -- one row per mode
  artifact_uri     text NOT NULL,
  artifact_sha256  text NOT NULL,
  eval_report_uri  text,                             -- required before activation (checked in the API)
  image_digest     text,                             -- scorer container image used to build it
  lockfile_sha256  text,                             -- dependency lockfile hash (RFC-0003 reproducibility)
  active           boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_model ON model_version (kind, class_mode) WHERE active;

CREATE TABLE trait_estimate (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id     uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  construct      text NOT NULL,                      -- R..C, SPA ABS NUM LOG PLN VRB, six work values
  theta          double precision,                   -- null when not measured (FR-98)
  se             double precision,
  band           text,
  model_version  text NOT NULL REFERENCES model_version (id),
  content_version text NOT NULL,
  input_hash     text NOT NULL,                      -- same canonical ScoringInput hash as the recommendation
  computed_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, input_hash, construct)
);
CREATE INDEX ON trait_estimate (student_id, computed_at DESC);
CREATE INDEX ON trait_estimate (model_version);

-- Exactly 3 path cards with distinct stream ids and valid fit bands.
CREATE FUNCTION ranked_ok(r jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_typeof(r) = 'array'
     AND jsonb_array_length(r) = 3
     AND (SELECT count(DISTINCT e->>'stream_id') FROM jsonb_array_elements(r) e) = 3
     AND (SELECT bool_and(e->>'fit_band' IN ('strong', 'good', 'worth_a_look')) FROM jsonb_array_elements(r) e)
$$;

CREATE TABLE recommendation (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id       uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  mode             text NOT NULL CHECK (mode IN ('matric', 'inter', 'university', 'alevel')),
  ranked           jsonb NOT NULL,                   -- exactly 3 path cards
  features         jsonb NOT NULL,
  contributions    jsonb NOT NULL,
  rules_applied    jsonb NOT NULL,
  confidence       text NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  model_version    text NOT NULL REFERENCES model_version (id),   -- the M3 model
  model_versions   jsonb NOT NULL,                   -- every model used: {irt, ability, values, m3, rules, explainer}
  content_version  text NOT NULL,
  input_hash       text NOT NULL,                    -- sha256 of the canonical ScoringInput (RFC-0003)
  supersedes       uuid REFERENCES recommendation (id),   -- the result this one replaces (newest = latest)
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, input_hash),
  CHECK (ranked_ok(ranked))
);
CREATE INDEX ON recommendation (student_id, created_at DESC);
CREATE INDEX ON recommendation (model_version);

CREATE TABLE share_link (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash         text NOT NULL UNIQUE,           -- sha256 of the 128-bit token
  student_id         uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  recommendation_id  uuid REFERENCES recommendation (id) ON DELETE CASCADE,
  scope              text NOT NULL CHECK (scope IN ('report', 'consent')),
  show_task_strengths boolean NOT NULL DEFAULT true,
  expires_at         timestamptz NOT NULL,
  revoked_at         timestamptz,
  views              integer NOT NULL DEFAULT 0,
  CHECK ((scope = 'report') = (recommendation_id IS NOT NULL))
);
CREATE INDEX ON share_link (student_id);
CREATE INDEX ON share_link (recommendation_id);
CREATE INDEX ON share_link (expires_at);

CREATE TABLE stream (
  id                 text PRIMARY KEY,
  level              text NOT NULL CHECK (level IN ('matric', 'inter', 'university', 'alevel')),
  names              jsonb NOT NULL,                 -- {en} (ADR-0016)
  riasec_profile     double precision[6] NOT NULL,
  ability_support    jsonb NOT NULL,
  subjects_by_board  jsonb NOT NULL,
  entry_tests        jsonb NOT NULL DEFAULT '[]'::jsonb,
  doors              jsonb NOT NULL DEFAULT '[]'::jsonb,
  plan_b             jsonb NOT NULL DEFAULT '[]'::jsonb,
  sources            jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_verified      date NOT NULL
);

CREATE TABLE eligibility_rule (
  id              text PRIMARY KEY,
  stream_id       text NOT NULL REFERENCES stream (id) ON DELETE CASCADE,
  board           text NOT NULL,
  condition       jsonb NOT NULL,                    -- JSON Logic, evaluated without eval()
  effect          text NOT NULL CHECK (effect IN ('closed', 'extra_step')),
  source_url      text NOT NULL,
  effective_from  date NOT NULL,
  effective_to    date,
  last_verified   date NOT NULL
);
CREATE INDEX ON eligibility_rule (stream_id);

CREATE TABLE career (
  onet_code    text PRIMARY KEY,
  title_en     text NOT NULL,
  pk_route     text,
  attribution  text NOT NULL,
  fetched_at   timestamptz NOT NULL
);

CREATE TABLE stream_career (
  stream_id  text NOT NULL REFERENCES stream (id) ON DELETE CASCADE,
  onet_code  text NOT NULL REFERENCES career (onet_code) ON DELETE CASCADE,
  PRIMARY KEY (stream_id, onet_code)
);
CREATE INDEX ON stream_career (onet_code);

CREATE TABLE saved_item (
  student_id  uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('stream', 'career')),
  ref_id      text NOT NULL,
  saved_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, kind, ref_id)              -- ref_id is a stream id or an O*NET code, checked by the API
);

-- ------------------------------------------------------------------ staff and operations
CREATE TABLE staff_user (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id             uuid REFERENCES school (id),
  email                 text NOT NULL UNIQUE,
  password_hash         text NOT NULL,               -- argon2id
  mfa_secret_encrypted  bytea,                       -- null until TOTP enrolment is finished (first login)
  mfa_last_step         bigint,                      -- the last 30-second step a code was used for (no replay)
  role                  text NOT NULL CHECK (role IN ('teacher', 'counsellor', 'school_admin', 'admin', 'researcher')),
  disabled_at           timestamptz,
  failed_logins         smallint NOT NULL DEFAULT 0,
  locked_until          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  CHECK (role IN ('admin', 'researcher') OR school_id IS NOT NULL)
);
CREATE INDEX ON staff_user (school_id);

ALTER TABLE consent_slip ADD FOREIGN KEY (recorded_by) REFERENCES staff_user (id);
ALTER TABLE consent ADD FOREIGN KEY (recorded_by) REFERENCES staff_user (id) ON DELETE SET NULL;
CREATE INDEX ON consent_slip (recorded_by);
ALTER TABLE content_pack ADD FOREIGN KEY (activated_by) REFERENCES staff_user (id);

CREATE TABLE staff_class (
  staff_id  uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  class_id  uuid NOT NULL REFERENCES school_class (id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id, class_id)
);
CREATE INDEX ON staff_class (class_id);

CREATE TABLE note (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id  uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  staff_id    uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  text        text NOT NULL CHECK (length(text) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON note (student_id);
CREATE INDEX ON note (staff_id);
-- Notes and resolved flags are deleted at the end of the academic year, or when the student leaves the class (max 12 months).

CREATE TABLE flag (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id   uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  type         text NOT NULL CHECK (type IN ('not_started', 'stalled', 'mixed_signals', 'low_confidence', 'quality',
                                         'route_question', 'help_requested', 'age_mismatch')),
  details      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  resolved_by  uuid REFERENCES staff_user (id) ON DELETE SET NULL
);
CREATE INDEX ON flag (student_id) WHERE resolved_at IS NULL;

CREATE TABLE audit_log (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor    text NOT NULL,                            -- staff id or 'system:<job>'
  action   text NOT NULL,
  object   text NOT NULL,
  at       timestamptz NOT NULL DEFAULT now(),
  ip_hash  text
);
CREATE INDEX ON audit_log (at);

-- Research-only demographics for the fairness audit (FR-48, T-FAIR). Opt-in with research consent only.
-- Never read by the recommender, the app or the dashboard; only the research_ro role can read it.
CREATE TABLE research_demographics (
  student_id   uuid PRIMARY KEY REFERENCES student (id) ON DELETE CASCADE,
  gender       text CHECK (gender IN ('girl', 'boy', 'another', 'prefer_not_to_say')),
  medium       text CHECK (medium IN ('urdu', 'english', 'both', 'other')),
  collected_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE password_reset (
  token_hash   text PRIMARY KEY,                     -- sha256 of a 128-bit single-use token
  staff_id     uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  purpose      text NOT NULL DEFAULT 'reset' CHECK (purpose IN ('reset', 'invite')),
  expires_at   timestamptz NOT NULL,                 -- 30 minutes (reset) or 72 hours (invite from the admin)
  used_at      timestamptz
);
CREATE INDEX ON password_reset (staff_id);

-- ------------------------------------------------------------------ shared auth state (all API workers)
-- Kept in PostgreSQL so both Uvicorn workers see the same counters and challenges; no Redis needed at pilot scale.
CREATE TABLE otp_challenge (                          -- parent consent OTP (individual path)
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_link_id uuid NOT NULL REFERENCES share_link (id) ON DELETE CASCADE,
  code_hash     text NOT NULL,                        -- sha256 of the 6-digit code
  attempts      smallint NOT NULL DEFAULT 0 CHECK (attempts <= 5),
  expires_at    timestamptz NOT NULL,                 -- 10 minutes
  used_at       timestamptz
);
CREATE INDEX ON otp_challenge (share_link_id);

CREATE TABLE relink_code (                            -- FR-12: teacher-issued code to move a profile to a new phone
  code_hash   text PRIMARY KEY,
  student_id  uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  issued_by   uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,                   -- 24 hours, single use
  used_at     timestamptz
);
CREATE INDEX ON relink_code (student_id);
CREATE INDEX ON relink_code (issued_by);

CREATE TABLE student_course (                         -- FR-111: My courses; course ids come from courses.json
  student_id        uuid NOT NULL REFERENCES student (id) ON DELETE CASCADE,
  course_id         text NOT NULL CHECK (course_id ~ '^[a-z0-9_]{1,64}$'),
  status            text NOT NULL CHECK (status IN ('saved', 'started', 'finished')),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  confirmed_by      uuid REFERENCES staff_user (id) ON DELETE SET NULL,   -- the teacher who confirmed it
  confirmed_status  text CHECK (confirmed_status IN ('started', 'finished')),  -- what they confirmed
  confirmed_at      timestamptz,
  PRIMARY KEY (student_id, course_id)
);
CREATE INDEX ON student_course (confirmed_by);

CREATE TABLE school_course (                          -- FR-115: courses from your school (school admins add them)
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- shown to apps as 'school_' + 32 hex digits
  school_id   uuid NOT NULL REFERENCES school (id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  provider    text NOT NULL CHECK (length(provider) BETWEEN 1 AND 80),
  summary     text NOT NULL DEFAULT '' CHECK (length(summary) <= 200),
  url         text CHECK (url ~ '^https://' AND length(url) <= 300),  -- tracking codes removed by the API
  mode        text NOT NULL CHECK (mode IN ('online', 'physical', 'both')),
  cost        text NOT NULL CHECK (cost IN ('free', 'school_paid', 'paid')),
  paths       text[] NOT NULL,                        -- path ids from streams.json
  class_ids   uuid[],                                 -- null = every class of the school
  topics      text[] NOT NULL DEFAULT '{}',           -- topic ids from concepts.json
  min_class   smallint CHECK (min_class BETWEEN 8 AND 12),
  created_by  uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  removed_at  timestamptz                             -- hidden from students; kept for My courses titles
);
CREATE INDEX ON school_course (school_id);

CREATE TABLE staff_session (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id      uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,
  mfa_passed_at timestamptz,                          -- null while the TOTP step is pending
  mfa_pending_secret bytea,                           -- first sign-in: the new authenticator key, sealed, until confirmed
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),   -- idle timeout 30 min
  expires_at    timestamptz NOT NULL,                 -- absolute 8 h
  revoked_at    timestamptz
);
CREATE INDEX ON staff_session (staff_id);

-- Staff emails (invite, reset link, "your password was changed"), written by the API and sent by the jobs
-- worker, so a reset request answers at once with the same timing whether or not the account exists.
-- A row is deleted as soon as it is sent; unsent rows are deleted after 3 days. Only staff addresses.
CREATE TABLE email_outbox (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_address  text NOT NULL CHECK (length(to_address) <= 254),
  template    text NOT NULL CHECK (template IN ('staff_invite', 'staff_reset', 'staff_password_changed')),
  link        text CHECK (length(link) <= 500),
  attempts    smallint NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON email_outbox (created_at);

CREATE TABLE rate_limit (                             -- fixed-window counters, keyed e.g. 'join:code:<hash>'
  key           text NOT NULL,
  window_start  timestamptz NOT NULL,
  hits          integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);
CREATE INDEX ON rate_limit (window_start);            -- old windows purged hourly

CREATE TABLE panel_label (                          -- research schema in production
  vignette_id     text NOT NULL,
  rater_id        uuid NOT NULL REFERENCES staff_user (id),
  ranked_streams  jsonb NOT NULL CHECK (jsonb_array_length(ranked_streams) = 3),
  at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vignette_id, rater_id)
);
CREATE INDEX ON panel_label (rater_id);

-- ------------------------------------------------------------------ roles (least privilege)
-- rahyaab_owner owns every object and runs migrations only. No role is a superuser at run time.
-- Passwords are set at deploy time from secrets, never here.
CREATE ROLE rahyaab_owner NOLOGIN;
CREATE ROLE api_rw      LOGIN;   -- the FastAPI service
CREATE ROLE guardian_rw LOGIN;   -- the small guardian-contact module (parent OTP path)
CREATE ROLE jobs        LOGIN;   -- retention, partitions, rescoring, O*NET refresh, backups
CREATE ROLE research_ro LOGIN;   -- de-identified research views only

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO api_rw, guardian_rw, jobs, research_ro;

-- api_rw: reads and writes application tables; append-only tables get INSERT/SELECT only.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  school, school_class, student, consent_slip, device, refresh_token, sitting, game_run, saved_item,
  share_link, staff_user, staff_class, note, flag, password_reset, otp_challenge, relink_code,
  staff_session, rate_limit
  TO api_rw;
GRANT SELECT, INSERT, UPDATE ON licence TO api_rw;      -- licences are never deleted by the API
GRANT SELECT ON blocked_device TO api_rw;               -- blocking is an admin action, never the API's
GRANT SELECT ON content_pack, item, model_version, stream, eligibility_rule, career, stream_career TO api_rw;
GRANT SELECT, INSERT ON consent, raw_event, quarantine, trait_estimate, recommendation, audit_log TO api_rw;
GRANT INSERT ON email_outbox TO api_rw;                -- the API queues staff emails; only the jobs worker reads them
GRANT UPDATE (withdrawn_at) ON consent TO api_rw;     -- withdrawal is the only change to a consent row
GRANT INSERT ON research_demographics TO api_rw;       -- write-only for the API
GRANT SELECT, INSERT, UPDATE ON panel_label TO api_rw;  -- the counsellor panel's labels (FR-79)
GRANT SELECT, INSERT, UPDATE, DELETE ON student_course TO api_rw;  -- My courses (FR-111)
GRANT SELECT, INSERT, UPDATE ON school_course TO api_rw;  -- FR-115; removing only sets removed_at
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO api_rw, jobs;

-- guardian_rw: the guardian table only.
GRANT SELECT, INSERT, UPDATE, DELETE ON guardian_contact TO guardian_rw;

-- jobs: retention deletes, rescoring and library refresh (partition DDL runs as the owner).
GRANT SELECT, DELETE ON student, raw_event, quarantine, trait_estimate, recommendation, share_link,
  note, flag, consent, consent_slip, otp_challenge, relink_code, staff_session, rate_limit, password_reset TO jobs;
GRANT INSERT ON trait_estimate, recommendation, audit_log TO jobs;
GRANT SELECT ON sitting, game_run TO jobs;              -- flags: who started, who stalled (FR-73)
GRANT INSERT, UPDATE ON flag TO jobs;                   -- raises flags and closes them when the reason is gone
GRANT SELECT, INSERT, UPDATE ON career, stream_career, model_version TO jobs;
GRANT SELECT ON licence TO jobs;
GRANT SELECT, DELETE ON school_file TO jobs;           -- the API never reads school_file
GRANT INSERT ON school_file TO api_rw;                 -- dashboard printing stores the sealed copy, write-only
GRANT SELECT, UPDATE, DELETE ON email_outbox TO jobs;  -- sends staff emails, then deletes them

-- research_ro: never reads base tables directly; it gets de-identified views in a separate schema
-- (created with the research export job) plus the opt-in demographics and panel labels.
GRANT SELECT ON research_demographics, panel_label TO research_ro;

-- Immutable rows: no role may UPDATE or DELETE these outside retention.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER recommendation_immutable BEFORE UPDATE ON recommendation
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER trait_estimate_immutable BEFORE UPDATE ON trait_estimate
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER raw_event_immutable BEFORE UPDATE ON raw_event
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
-- audit_log is kept 2 years; older rows are removed only by the owner role during a reviewed purge.
