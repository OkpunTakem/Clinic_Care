# Changelog — identity-service (identity-svc, ClinicCare M9)

All notable changes to this service. Format: Keep a Changelog.

## [Unreleased]
### Changed
- Clarified the least-privilege boundary for Appointment validation: the existing Admin `CHECK_IN` / `ADD_WALK_IN` claims support only PatientService's status-only validation endpoint and do not add `get` or `search`. Expanded migration 019 rollback/re-upgrade instructions to restore its trigger/backfill and remove the filename ledger row while preserving catalogue and grant-recomputation safeguards. No permission migration or grant behavior changed. Validation: Identity `users.test.js` 30/30 and `git diff --check` passed.
- Approved OD-M2-18: the default ADMIN bundle now grants only `VIEW_QUEUE`, `CHECK_IN`, and `ADD_WALK_IN` for Appointment Service; it continues to exclude `VIEW_CALENDAR`, `CALL_NEXT`, and `CANCEL_QUEUE_ENTRY`. Migration 019 backfills existing Admin accounts and supports legacy inserts while respecting explicit denials; affected tokens must be renewed. Updated Identity security and migration documentation. Validation: `users.test.js` 30/30 passed, including idempotent backfill and default-insert coverage.
- User-approved PatientService scope: ADMIN now receives the `deactivate` action code only, enabling the separate Admin correction workflow without patient search/read access. Migration 018 updates the legacy default-profile trigger and existing Admin grants while preserving explicit denials; affected tokens must be renewed. Resolved the matching Identity open decision and documented the permission boundary. Validation: Identity `users.test.js` 29/29 passed, including profile grants, explicit denial, and migration backfill.
- Identity MFA test reliability: the wrong-code/no-account-lock test now has a 30-second per-test timeout because it performs repeated bcrypt cost-12 logins and consistently takes about 20 seconds on this runner. Functional assertions are unchanged. Validation: Identity suite 122/122 passed; the full workspace suite passed with 822 tests and one unrelated Maternity migration integration test skipped. That Maternity test subsequently passed separately against a disposable database.

### Added
- Backup & recovery monitor APIs (FR-ADM-08/11, NFR-REL-04): `GET /api/v1/backup/status` summarizes the posture — last successful/failed runs, RPO summary (target 60 min, `breached` past target or with no success), last verified backup and the most recent restore drill (RTO target 120 min). `GET /api/v1/backup/runs` and `GET /api/v1/backup/drills` page the histories; `POST /api/v1/backup/drills` (Admin, audited `RESTORE_DRILL_RECORDED`) records a Backup & Restore Drill with a **server-derived** `rtoMet` (`durationMinutes` ≤ 120). The backup agent reports each run via `POST /api/v1/internal/backups` (X-Internal-Token, audited `BACKUP_RECORDED`); destinations are validated labels only — never URIs, paths or credentials (AGENTS.md 5.1). Migration 017 adds `backup_runs` and `restore_drills`; the OpenAPI contract documents all five operations. Tests: new `test/backup.test.js` (7 cases); suite 122/122 green.
### Security / Fixed
- Rebuilt password recovery around opaque challenge IDs, server-keyed six-digit OTP verification, delivery-before-challenge activation, per-user challenge serialization, public account-independent responses, post-commit attempt auditing, and trusted server configuration. Added migration 015 for delivery activation, one-active-challenge enforcement, and 2048-character avatar storage; aligned recovery OpenAPI and avatar validation.

### Security
- Security policy and session management APIs (Module 9, FR-ADM-03/06, FR-IDN-04): `GET/PUT /api/v1/security/policy` expose the administrator-configurable security policy — password rules (SRS-BRL-08 baseline by default, tighten-able), the 2FA enforcement flag, and the session idle timeout (5–30 min, default 15) — with `SECURITY_POLICY_CHANGED` auditing and validation that at least one character-class rule stays on. `GET/DELETE /api/v1/security/sessions[/{id}]` list and revoke refresh sessions (own account, or any account as Admin; `SESSION_REVOKED`/`SESSIONS_REVOKED` audited). Enforcement is live: all password checks follow the configured policy, `mfaRequired` forces the TOTP challenge/enrolment flow for every account, and idle sessions are closed server-side at refresh (`SESSION_IDLE_TIMEOUT`). Migration 016 seeds the policy singleton at the exact prior behaviour and adds `refresh_tokens.last_used_at`; the OpenAPI contract documents all five operations (platform contract test green). Tests: new `test/security.test.js` (8 cases); suite 115/115 green. Note: `IDLE_TIMEOUT_SEC` config remains a documented client hint; the policy row is the enforced knob.
- High-risk grant policy (unified-portal README, access-control Scenario F): `POST /api/v1/users` and `PUT /api/v1/users/{id}` now reject any grant of privilege-management (`IDENTITY_*`) powers — including creating or promoting an administrator account — when the acting administrator does not hold the new `IDENTITY_GRANT_HIGH_RISK` permission (403 `ERR_FORBIDDEN`, localized message). The authority lives in the ADMIN bundle and a deployment can withhold it from specific administrators via `deniedPermissions`; demotions, denials and routine profile grants are unaffected. Migration 013 adds the code to the default-profile trigger and backfills existing ADMIN accounts unless explicitly denied. Tests: three new Scenario F cases; suite 107/107 green.
- Identity access-token verification now requires the configured `ACCESS_TOKEN_AUDIENCE` (`cliniccare-staff-apis` by default). Full access tokens issued at login, refresh, role switch, and after password change, as well as restricted password-change and MFA-challenge JWTs, carry that audience. Previously issued tokens without `aud` are rejected, including still-unexpired challenges. A valid refresh token can obtain a replacement access token for a regular session; users in restricted password-change or MFA-challenge flows must restart authentication.
### Added
- WhatsSMS.io integration for SMS and WhatsApp OTP/notification delivery (replaces Brevo for SMS/WhatsApp channels). Brevo retained for email only.
  - Config: `WHATSSMS_API_URL` (default `https://app.whatssms.io/api`), `WHATSSMS_API_SECRET`, `WHATSSMS_SMS_MODE` (`devices`|`credits`, default `devices`), `WHATSSMS_SIM` (default `1`), `WHATSSMS_WHATSAPP_ACCOUNT_ID`.
  - Pipeline: GitHub Actions reads the `PROD_IDENTITY_WHATSSMS_*` names from the GitHub `production` environment, then writes the corresponding `IDENTITY_WHATSSMS_*` names into the generated `.env` at deploy.
  - Docker Compose: `docker-compose.prod.yml` passes WhatsSMS env vars to identity-svc container.
  - `src/auth/password-reset.js`: `deliverOtp()` uses WhatsSMS `/send/sms` for SMS and `/send/whatsapp` for WhatsApp; Brevo remains for EMAIL channel.
  - `src/users/invitations.js`: `deliverInvitation()` uses WhatsSMS for SMS and WhatsApp channels; Brevo remains for EMAIL channel.
  - OpenAPI: `deliveryChannel` enum extended with `WHATSAPP`; forgot-password endpoints documented with WhatsSMS provider mapping.
  - Tests: `test/invitations.test.js` covers custom-provider delivery and Brevo email delivery; password reset has no dedicated test file yet.
- Forgot-password and OTP verification flow (`POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/verify-reset-code`, `POST /api/v1/auth/reset-password`, `POST /api/v1/auth/resend-reset-code`): allows users to request a 6-digit OTP via Email, SMS, or WhatsApp, verify the code within a 2-minute window (with resend support up to 3 times), and securely set a new password meeting complexity rules while revoking all existing refresh tokens.
- Migrations `012_password_reset_tokens.sql` and `013_password_reset_sessions.sql` for secure single-use OTP and session token persistence.
- maternity-svc action codes in the permission catalogue (`VIEW_PREGNANCY`, `ENROL_PREGNANCY`, `RECORD_ANC_VISIT`,
  `RECORD_LABOUR`), matching maternity-svc (`services/maternity-service/src/permissions.js`). The DOCTOR and NURSE
  profiles get them; the ADMIN and RECEPTION profiles get none, so maternity-svc refuses accounts holding only those
  profiles (FR-ANC-01). An Admin account explicitly given a Doctor or Nurse profile gets that profile's codes.
  Signed `permissions` in access tokens change at next login or refresh.
- Migration `012_maternity_permissions.sql`: extends the default-profile trigger (latest body from 011) and appends the
  codes to existing accounts holding the DOCTOR or NURSE profile, skipping denied codes. Repeat-safe. Run with or before
  the maternity-svc release that enforces the allow-list; see `docs/05-operations/migrations.md` "Rolling out 012".
  A rollback must also delete 012's row from `schema_migrations` so the re-upgrade reinstalls its trigger body.
- clinical-svc action codes in the permission catalogue (`CREATE_ENCOUNTER`, `VIEW_ENCOUNTER`, `WRITE_SOAP`, `RECORD_VITALS`,
  `MANAGE_DIAGNOSES`, `SEARCH_ICD10`, `CREATE_PRESCRIPTION`, `CREATE_LAB_REQUEST`, `CREATE_REFERRAL`, `FINALISE_ENCOUNTER`,
  `UNLOCK_ENCOUNTER`), matching clinical-svc roles. DOCTOR and NURSE profiles get theirs; the ADMIN profile gets
  `UNLOCK_ENCOUNTER` only (OD-CLN-008); RECEPTION none. Signed `permissions` in access tokens change at next login.
- Migration `011_clinical_permissions.sql`: extends the default-profile trigger and appends the codes to existing DOCTOR,
  NURSE and ADMIN accounts, skipping denied codes. Repeat-safe. Run with or before the clinical-svc release that enforces
  the allow-list. Existing DOCTOR, NURSE and ADMIN tokens must be renewed (refresh or sign-in) once it commits, on
  identity-svc routes too. Older identity-svc code must not edit accounts after 011 (it drops clinical grants and
  denials). Rollout, verification and rollback steps: `docs/05-operations/migrations.md` ("Rolling out 011").
### Fixed
- The ADMIN profile now also grants system set-up and aggregate reporting: `READ_SCHEDULE_CONFIG`, `CONFIGURE_SCHEDULE`, `VIEW_FORMULARY`, `MANAGE_FORMULARY`, `VIEW_CATALOGUE`, `MANAGE_CATALOGUE`, `BILLING_VIEW_TARIFFS`, `BILLING_CREATE_TARIFF`, `BILLING_UPDATE_TARIFF` and the `REPORT_*` actions. Before, ADMIN held identity actions only, and the ADMIN-only actions in appointment, pharmacy, laboratory, billing and reporting could not be performed by any account. Patient-level data (appointments, queue, patient records, prescriptions, lab requests, invoices) and `VIEW_INVENTORY` (it also opens dispense-linked stock movement history) still need an explicit profile. Signed `permissions` in Admin access tokens change accordingly at next login; no API shape change.
- Migration `010_admin_setup_permissions.sql`: replaces the default-profile trigger with the extended ADMIN bundle and appends the missing codes to existing ADMIN accounts, skipping any code in the account's `denied_permissions`. Repeat-safe; run before or with the new code. Rollback recomputes accounts from profiles minus denials (see `docs/05-operations/migrations.md`); it must not subtract the codes.
- `PUT /api/v1/users/{id}` (`updateUser`): permission and denial lists are compared as sets. An order-only difference (e.g. after the 010 backfill on an Admin with a second profile) no longer blocks editing one's own name or signs the account out when another Admin edits it.
### Fixed
- `JWT_PRIVATE_KEY` written on one line with literal `\n` escapes (the documented env-file / Docker Compose form) is now turned back into a PEM. The helper in `src/config.js` matched real newlines instead of `\n`, so it left the value unchanged and the service crashed at startup with `InvalidCharacterError`. Added a regression test. No API, schema or config-name change.
- Synchronized the service lockfile with its Brevo dependency declaration so the Docker production `npm ci --omit=dev` install succeeds.

### Changed
- Added the Identity Service to the main-only EC2 image deployment with health-gated Gateway routing, a Postgres-derived DB URL, and GitHub-secret-backed RS256 and bootstrap Admin configuration.
- Production deployment now passes Brevo email settings from the GitHub `production` environment; the API key is supplied as a secret and sender/frontend values as variables.
- Removed per-account failed-login lockout in favor of Gateway throttling (10 requests per client IP per 15 minutes). Migration `010_remove_account_lockout.sql` clears legacy locks and records system audit entries.
- Brevo sender email updated from `noreply@divinewisdomorima.com` to `divinewisdomorima@gmail.com` (verified single sender in Brevo); configuration reads from `BREVO_SENDER_EMAIL` env var (`.env`, `.env.example`, `docker-compose.yml`, GitHub Actions variable `PROD_IDENTITY_BREVO_SENDER_EMAIL`).

### Added
- Direct Brevo transactional-email delivery for one-time account activation invitations, with a ClinicCare welcome page and activation button. Brevo is keyed by `BREVO_API_KEY`; the sender name/email come from `BREVO_SENDER_EMAIL` and `BREVO_SENDER_NAME`.
- Mandatory staff phone number for account creation. SMS invitations remain manual until `BREVO_SMS_SENDER` is configured with an approved Brevo sender; WhatsApp is visible as setup-pending and is not called.
- Admin-managed onboarding: inactive account creation with email/SMS channel choice, hashed one-use invitations with fixed 24-hour expiry, activation/password setup, delivery status and manual-link fallback.
- Multiple fixed role profiles, including narrow Reception access, unioned action permissions, Admin-controlled action denials, authenticated profile lookup, and assigned-role switching.
- Per-user identity, appointment, patient, pharmacy, billing, reporting, and laboratory allow/deny claim enforcement; append-only audit events for user, profile, permission and invitation changes.
- Frontend Admin dashboard for account provisioning, activation status, profile/action editing, invitation link fallback and audit history; login, password confirmation, bootstrap password update and TOTP onboarding.
- Migrations `006`–`009` for invitation lifecycle, role/profile grants, compatibility defaults and activation timestamps.
- Tests for invitation activation and one-use behavior, effective permissions, role claims, OpenAPI routing, and signed permission enforcement.
- Service replaced the generated scaffold with the platform structure (ES modules, Express, `pg`, `jose`, `bcryptjs`), port 3002, private schema `identity_svc`.
- Migrations `001`–`004`: enums, `users`, `refresh_tokens` (hashed, rotation chain), append-only `audit_logs` (UPDATE/DELETE/TRUNCATE blocked by triggers, SRS-SEC-10), `processed_events`.
- `POST /api/v1/auth/login` (INT-IDN-01): generic 401 for every bad login (SRS-ERR-07), Gateway 429 throttling (SRS-BRL-09), restricted password-change token after an Admin reset (SRS-SEC-09).
- `POST /api/v1/auth/refresh` (INT-IDN-02) with rotation and reuse detection; `POST /api/v1/auth/logout` (INT-IDN-03); `POST /api/v1/auth/change-password` (SRS-BRL-08).
- RS256 access tokens (`sub`, `username`, `role`, `iss`, `iat`, `exp`, `jti`) and `GET /api/v1/auth/jwks`; HS256 supported with a ≥ 256-bit secret.
- Audit entries for every login outcome, lock, refresh, logout and password change, with source IP and correlation id; no passwords or tokens.
- First Admin created at startup from `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` (must change password).
- English/French error messages (`Accept-Language`), SRS-ERR-01 envelope, JSON logs, `/health/live`, `/health/ready`, `/health`.
- OpenAPI 3.0.3 contract `openapi/openapi.yaml`, Swagger UI at `/docs` (`API_DOCS_ENABLED`); contract test.
- Tests: 45 (Vitest + Supertest against local Postgres).

### Added (batch 2)
- `GET /api/v1/users` (`listUsers`), `POST /api/v1/users` (`createUser`), `GET /api/v1/users/{id}` (`getUser`), `PUT /api/v1/users/{id}` (`updateUser`), `POST /api/v1/users/{id}/unlock` (`unlockUser`), `POST /api/v1/users/{id}/reset-password` (`resetUserPassword`) — FR-IDN-05/06, SRS-SEC-09. ADMIN only (`getUser` also with `X-Internal-Token`). Role change / deactivation revokes sessions; an Admin cannot change their own role/status or reset their own password; the last active Admin cannot be removed.
- `GET /api/v1/audit-logs` (`queryAuditLogs`) and `GET /api/v1/audit-logs/export` (`exportAuditLogs`, CSV, audited `AUDIT_EXPORT`) — FR-IDN-03, SRS-SEC-14.
- `POST /api/v1/internal/audit-logs` (`appendAuditEntry`, idempotent on `eventId` via `processed_events`) and `POST /api/v1/internal/auth/validate` (`validateToken`) — NFR-SEC-03, SRS §6.2. Not routed by the gateway.
- Config: `INTERNAL_SERVICE_TOKEN` (≥ 32 bytes); also passed through Docker Compose. OpenAPI 0.2.0. Tests: 75.

### Added (batch 3)
- Admin MFA with authenticator-app codes (FR-IDN-04), **off by default** (`MFA_METHOD=NONE`; method pending OD-02): `POST /api/v1/auth/mfa/setup` (`setupMfa`), `POST /api/v1/auth/mfa/verify` (`verifyMfa`), `POST /api/v1/users/{id}/reset-mfa` (`resetUserMfa`, ADMIN). With `MFA_METHOD=TOTP`, `POST /api/v1/auth/login` and `/auth/change-password` return `{ mfaRequired, mfaEnrolled, challengeToken, expiresIn }` for Admins instead of tokens. RFC 6238 (node:crypto, no new dependency); secrets encrypted with AES-256-GCM; codes single-use; wrong codes count towards lockout. `User` gains `mfaEnrolled`.
- Migration `005_mfa_totp.sql`: nullable `users.mfa_enrolled_at`, `users.mfa_last_step` (additive; apply before or with this code).
- Config: `MFA_ENCRYPTION_KEY` (required with TOTP, 32 bytes), `MFA_ISSUER_LABEL`, `MFA_CHALLENGE_TTL_SEC`. OpenAPI 0.3.0. Tests: 89.

### Security
- Access-token checks (`authenticate`, `/internal/auth/validate`) refuse any token carrying a `scope` other than the password-change scope, so MFA challenge tokens cannot be used as sessions.

### Fixed
- Removed the unused `legacySelectionField` assignment in user creation so the Identity Service passes the platform ESLint gate.
- The `ACCOUNT_LOCKED` audit entry could be written several times when wrong passwords arrived at once; the lock is now decided under a row lock.

### Known gaps
- SMS OTP (OD-02/05); MFA recovery codes; least-privilege DB role; signing-key rotation; published events (OD-08); PDF export.
- Layering: routes call application services directly; AGENTS.md §3 controller / validator / repository split not yet applied.
