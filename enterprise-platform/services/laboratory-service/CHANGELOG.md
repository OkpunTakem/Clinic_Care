# Changelog — laboratory-service (laboratory-svc, Module M4)

All notable changes to this service are documented here (Keep a Changelog).

## [Unreleased]
### Changed
- Corrected key-management guidance to match OD-LAB-010: replacing `LAB_PHI_ENCRYPTION_KEY` makes existing encrypted PHI unreadable because there is no old-key fallback and re-encryption is not implemented. Removed the unsupported rotation-script procedure and instructed operators to retain the current key until a tested process is approved. Documentation-only; validation by implementation/runbook comparison and `git diff --check`.
- Corrected the operations configuration reference to match runtime settings: `LAB_PHI_ENCRYPTION_KEY` is a required 32-byte hex/Base64 key, `JWKS_URL` points to Identity, and `JWT_SECRET` is for local tests only. Host-run mapping is documented in the platform README; no secret placeholder was added to `.env.example`. Documentation reviewed against `src/config.js` and `src/crypto/secret-box.js`; `git diff --check` passed.
- `lab.result.validated.v1` is now also delivered to clinical-svc (`POST {CLINICAL_SVC_URL}/api/v1/internal/events`, FR-CLN-08)
  besides the Notification Service. New optional env var `CLINICAL_SVC_URL` (empty → not sent there). An event with several
  consumers is PUBLISHED only once every configured consumer accepted it; a retry resends to all (consumers deduplicate by eventId).
### Security
- Existing `GET /api/lab-requests` (`listLabRequests`), `GET /api/lab-requests/{id}` (`getLabRequest`), `PUT /api/lab-requests/{id}/status` (`updateLabRequestStatus`), `/result` (`enterLabResult`), `/validate` (`validateLabResult`), `/report` (`getLabReport`), and test-catalogue operations (`listTests`, `createTest`, `getTest`, `updateTest`, `deactivateTest`) now veto matching signed `deniedPermissions` action codes before existing role checks. Missing claims default to empty; PHI filtering and role mappings remain unchanged (NFR-SEC-02, SRS-SEC-12).
- When present, signed `permissions` must include the route action before the unchanged role and PHI-filtering checks; absence preserves legacy role-based access.
### Added
- Service on the platform conventions: Express MVC layering, response envelopes, English/French messages, health probes,
  OpenAPI 3.0.3 contract at `/docs/openapi.json` with Swagger UI at `/docs`, Dockerfile (port 3004).
- Migrations 001–003 (schema `laboratory_svc`): `test_catalogue` (code unique among active tests), `lab_request` with the
  status machine enforced by trigger (forbidden transitions, frozen AVAILABLE / CANCELLED rows, no deletes), outbox and inbox.
- PHI encryption at rest (SRS-SEC-06): clinical notes, results, report URLs and validation notes are sealed with AES-256-GCM
  (`LAB_PHI_ENCRYPTION_KEY`) before they reach the database.
- Test catalogue (FR-LAB-06): `GET/POST /api/v1/test-catalogue`, `GET/PUT /api/v1/test-catalogue/{id}`,
  `PUT /api/v1/test-catalogue/{id}/deactivate` — Admin manages, lab staff and doctors read.
- Intake (FR-LAB-01, SRS-INT-28): `POST /api/v1/internal/events` consumes `lab.request.created.v1`, idempotently, and
  snapshots the test's reference range (OD-LAB-003 Option 2).
- Worklist and detail (INT-LAB-01, SRS-BRL-04): STAT first; doctors see released results only; admin sees no PHI;
  cancelled hidden by default (OD-LAB-004 Option 1); PHI reads audited.
- Status (INT-LAB-02, FR-LAB-02): specimen receipt (server time), start processing, cancellation with a reason.
- Outbox dispatcher: audit entries to identity-svc; `lab.result.validated.v1` to the Notification Service when configured.

- Migration 004: `result_notes` (lab notes on the result, kept apart from the doctor's order notes).
- Result entry (INT-LAB-03, FR-LAB-03): `PUT /api/v1/lab-requests/{id}/result` — value and/or file URL, flag against the
  reference-range snapshot (CRITICAL_LOW / CRITICAL_HIGH), correction before validation, first entry starts processing
  (OD-LAB-005). Out of range without confirmation → warning, nothing saved; with confirmation → saved and audited as
  `LAB_RESULT_OUT_OF_RANGE_OVERRIDE` (SRS-ERR-06).
- Validation and release (INT-LAB-04, SRS-BRL-04): `PUT /api/v1/lab-requests/{id}/validate` — VALIDATED then AVAILABLE in
  one transaction, `lab.result.validated.v1` queued in the same commit (identifiers only).
- Printable report (FR-LAB-05, OD-LAB-002): `GET /api/v1/lab-requests/{id}/report` — server-side HTML, escaped, not cached,
  validator name from identity-svc when reachable, audited.
