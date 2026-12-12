# Changelog - appointment-service

All notable changes to **appointment-service** (ClinicCare M2 — Appointment & Queue Management) are documented here.

## [Unreleased]
### Changed
- Applied verified Appointment review fixes: Nurse calendar documentation now describes the existing `patientId` check-in lookup; Admin cancellation is rejected before writes when it would cancel a linked waiting queue entry (approved OD-M2-19); check-in/walk-in call PatientService's status-only validation contract; queue streams require an expiring verified token and close at `exp`; and clients refresh on SSE `ready`. Updated the API/security/OpenAPI/decision docs and added focused regressions. The separate Nurse queue-cancel policy remains open; no broad patient-read permission was added. Validation: focused Appointment suite 95/95, including HTTP-boundary PatientService validation, cancellation, and stream-expiry tests.
- Resolved approved OD-M2-14/16/18 behavior: Cashier calendar responses now contain only date/time/type/status and do not call Patient Service; Admin calendar access is denied while queue visibility and check-in/walk-in permissions remain; only Doctors progress queues and only Nurses cancel waiting entries. The authenticated SSE stream is approved, with a ≤2-second target and manual-refresh fallback; documented its single-instance hub limitation. Updated role authorization, OpenAPI, product/security/interface/decision docs, and focused regressions. Validation: Appointment suite 339/339 and Gateway SSE/unit suite 22/22 passed.
- P1 runtime behavior: HTTP is the only supported outbox transport; async broker mode remains deferred under `OD-08`. Appointment events route only to Notification for approved trigger topics, with metadata-only payloads; events without a compatible consumer are `UNROUTED`. Notification delivery remains disabled pending `OD-05`, and Clinical/Reporting mappings remain unapproved. Updated integration/configuration/decision docs. Validation: Appointment suite 335/335 and platform contract tests 2/2.
- Appointment Service now obtains and caches Identity Service's signing keys from its JWKS endpoint in Compose instead of requiring the `APPOINTMENT_IDENTITY_JWT_PUBLIC_KEY` PEM value. Host-run development uses `APPOINTMENT_JWKS_URL` and sets `APPOINTMENT_JWT_ISSUER=identity-svc`; token issuer and audience checks are unchanged (NFR-SEC-01, SRS-SEC-03). No API contract or authorization behavior changes; no open decisions added. Validation: Compose YAML parsed, Appointment config accepted the JWKS URL/issuer, and `git diff --check` passed; tests not run.
### Security
- The existing `POST /api/appointments` (`bookAppointment`), `GET /api/appointments` (`listAppointments`), `PUT /api/appointments/{id}/checkin` (`checkInAppointment`), queue actions (`getQueue`, `streamQueue`, `addWalkIn`, `callPatient`, `cancelQueueEntry`), appointment lifecycle/history actions (`cancelAppointment`, `rescheduleAppointment`, `getAppointmentHistory`, `markNoShow`), and schedule configuration (`getScheduleConfig`, `updateScheduleConfig`) now veto matching signed `deniedPermissions` action codes before the unchanged role matrix. Missing claims remain compatible as an empty deny list; Doctor ownership and object-level checks are unchanged (NFR-SEC-02, SRS-SEC-03).
- When signed `permissions` is present, each action above must be included before the unchanged role and Doctor ownership checks; absence retains legacy role-based access.
### Changed
- **BREAKING CHANGE:** role names follow identity-svc (M9): `DOCTOR`, `NURSE`, `LABORATORY`, `PHARMACY`, `CASHIER`, `ADMIN` (were `Doctor`, `Nurse`, `Lab Tech`, `Pharmacy Tech`, `Cashier`, `Admin`). Tokens with the old names are refused (401). Migration: issue tokens from identity-svc. Permission matrix unchanged.
- Doctor lookup calls identity-svc `GET /api/v1/users/{id}` (was `/api/users/{id}`) with `X-Internal-Token` (`IDENTITY_INTERNAL_TOKEN`) instead of the caller's token; deactivated doctors count as not found.
- New config `JWT_ISSUER` (checks the `iss` claim) and `IDENTITY_INTERNAL_TOKEN`. Compose configures the Identity JWKS endpoint; `STAFF_API_AUDIENCE` must match Identity's `ACCESS_TOKEN_AUDIENCE` (`cliniccare-staff-apis` by default). Identity RS256 tokens without a matching `aud` are rejected; affected staff must refresh or sign in again. Tokens without a `name` claim show `username`.
### Added
- Neon Postgres as the hosted development database (direct endpoint, `sslmode=verify-full`); verified: all migrations applied, `/health/ready` ready, gateway requests and audited writes. Docker Compose reads `APPOINTMENT_DATABASE_URL` (falls back to the local Postgres container).
- OpenAPI 3.0.3 contract `openapi/openapi.yaml` covering every route, served as `GET /docs/openapi.json` with Swagger UI at `/docs` (Try it out, bearer Authorize) when `API_DOCS_ENABLED` (default on outside production). Contract test fails on undocumented or phantom routes.
- `GET /health/live` (process up) and `GET /health/ready` (database reachable and all migrations applied); `/health` kept as a deprecated alias of ready. Docker `HEALTHCHECK` now uses `/health/ready`.
- Structured JSON logging (`src/logger.js`, `LOG_LEVEL`): timestamp, level, service, env, correlation id; one access-log line per request with route pattern, status and duration — no query strings, bodies or tokens.
- Dependencies `yaml`, `swagger-ui-express`.
- Policy switches for open decisions, validated at startup (`configuration.md` §2): `DUPLICATE_SAME_DAY_MODE` (WARN/BLOCK), `QUEUE_NUMBER_SCOPE` (PER_DOCTOR/CLINIC_WIDE), `QUEUE_TWO_STEP_CALL`, `NOSHOW_GRACE_MINUTES`, `ENABLE_REMINDER_24H`, `ENABLE_QUEUE_CALLED_SMS`. `WALKIN_CREATE_APPOINTMENT=false`, `OFFLINE_QUEUE_WRITES_ENABLED=true` and `PER_DEPARTMENT` are refused until decided.
- Same-day duplicate check (CMP-APT-002) on booking and reschedule: `409 DUPLICATE_PATIENT_APPOINTMENT`, overridable with `confirmDuplicate: true` in WARN mode; overrides are audited.
- Two-step queue call: `CALLED` status and `PUT /api/queue/{id}/start`; `consultation_started_at` recorded and used for consultation duration.
- `appointment.reminder_due` 24h before the slot (scheduled outbox delivery, withdrawn on reschedule/cancel/no-show) and optional `queue.called`.
- Migrations `005_queue_called_status.sql`, `006_consultation_start_and_reminders.sql` (expand-only).
- Transactional outbox (SRS-INT-25..29, AGENTS.md §8.9): every event is written to `outbox_events` in the same transaction as its change and delivered by `OutboxDispatcher` — at least once, exponential backoff with jitter, `DEAD_LETTER` + error-level alert after `OUTBOX_MAX_ATTEMPTS`, `UNROUTED` when no consumer/transport is configured. Safe with several replicas.
- Consumer inbox `processed_events` (SRS-INT-28): `encounter.finalised` with an `eventId` is applied once; a rejected delivery is not recorded so it can be retried. `POST /internal/events` accepts `eventType` (and still `topic`).
- Migration `004_outbox_and_processed_events.sql` (expand-only, new tables).
- Env vars `OUTBOX_POLL_INTERVAL_MS`, `OUTBOX_MAX_ATTEMPTS`, `OUTBOX_BASE_DELAY_MS`, `OUTBOX_MAX_DELAY_MS`.
- `PUT /api/appointments/{id}/reschedule` (CMP-APT-003, [PROPOSED] route): same-doctor date/slot change with full booking validation, history + audit, `appointment.rescheduled` event. Nurse, Admin.
- `GET /api/appointments/{id}/history` (CMP-APT-003, OD-M2-17): appointment timeline. Nurse, Admin, Doctor (own only).
- `PUT /api/queue/{queueEntryId}/cancel` (CMP-APT-010, SPEC BR-APT-09): cancel a WAITING entry and resequence. Nurse only. Linked appointment unchanged (open decision recorded).
- Immutable daily `queueNumber` (CMP-APT-006) returned by check-in, walk-in and `GET /api/queue`; never reused after cancellations.
- `appointment_history` rows for BOOKED, RESCHEDULED, CANCELLED, CHECKED_IN, NO_SHOW, COMPLETED; audit rows for BOOKED, CHECKED_IN, QUEUE_CREATED, QUEUE_STARTED, QUEUE_CANCELLED, SCHEDULE_CONFIG_UPDATED in addition to the existing ones.
- Migration `003_history_queue_number_audit_context.sql` (expand-only, forward-only): `appointment_history`; `queue_entries.queue_number/patient_id/created_by/updated_at` with backfill; `audit_logs.actor_role/correlation_id`. Runs at startup before traffic.
- `migrate()` option `until` (tests only) to check migrations against older data.
### Changed
- `/health` response is now the readiness body (`{ service, status, checks }`) instead of `{ service, db }`.
- Logs are JSON lines instead of plain text.
- Published event envelope now carries `eventId` (stable across retries), `eventType`, `eventVersion` and `correlationId`; `topic` kept for compatibility. HTTP mode forwards `X-Correlation-ID`.
- Cancellation looks up the patient phone and doctor name before its transaction instead of after the response (no locks held during the calls; lookup failure still never blocks the cancel).
- Graceful shutdown waits for the outbox's current batch before closing the pool.
### Removed
- `publishInBackground` / `publishNotification` (fire-and-forget after commit), replaced by the outbox.
### Changed (earlier)
- Accepts the gateway's `X-Correlation-ID` (falls back to `X-Request-Id`), echoes it, and stores it with the actor role in audit rows (SRS-INT-24).
- Booking and schedule-config updates now run in a transaction with their audit/history rows.
### Added (port)
- Ported the M2 implementation from commit `6fd461b` (`backend/appointment-svc`) into the enterprise-platform layout, replacing the generated scaffold.
  - Endpoints (mounted at `API_PREFIX`, default `/api`; exposed publicly by the gateway as `/api/v1/...`):
    `POST /appointments` (INT-APT-01), `GET /appointments` (INT-APT-02), `PUT /appointments/{id}/checkin` (INT-APT-03),
    `GET /queue` (INT-APT-04), `GET /queue/stream` (SSE), `PUT /appointments/{id}/cancel` (INT-APT-05 [PROPOSED]),
    `PUT /appointments/{id}/no-show` (INT-APT-06 [PROPOSED]), `POST /queue/walk-in` (INT-APT-07 [PROPOSED]),
    `PUT /queue/{id}/call` (INT-APT-08 [PROPOSED]), `GET|PUT /schedule-config` (INT-APT-09/10 [PROPOSED]),
    `POST /internal/events[/encounter-finalised]` (OD-08 HTTP prototype), `GET /health`.
  - Migrations `001_initial_schema.sql`, `002_seed_default_schedule_config.sql` in private schema `appointment_svc`
    (BR-APT-01 and BR-APT-04 partial unique indexes). Applied at startup when `RUN_MIGRATIONS=true`.
  - JWT auth (HS256 `JWT_SECRET` or `JWKS_URL`), SPEC §1.4 role matrix, BR-APT-10 own-queue check.
  - 244 automated tests (Vitest + Supertest) against an isolated `appointment_svc_test` schema.
### Changed
- Imported the M2 documentation set (CC-M2-SPEC-v1.0 + CC-M2-CONS-v1.1 synthesis) into `docs/` per AGENTS.md §14; updated paths, port (3001), local DB URL and compose service name to match this repo.
- Default port `5002` → `3001`; package renamed `appointment-svc` → `appointment-service`.
### Known gaps (not yet implemented — see docs/)
- Full booking → check-in → call → complete flow not yet run end to end: needs the Patient and Identity services. Response bodies not validated against the OpenAPI schema at runtime.
