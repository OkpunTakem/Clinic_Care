# Changelog - PatientService

All notable changes to **PatientService** will be documented in this file.

## [Unreleased]
### Changed
- Added a minimal active-patient validation operation for Appointment check-in/walk-in, authorized only by a signed `CHECK_IN` or `ADD_WALK_IN` claim plus ADMIN/NURSE role. It returns only `{ active: true }`, audits the check, and does not grant Admin the existing general `get` action. Corrected Appointment's staff lookup contract and documented the narrow boundary in the API, OpenAPI, and security docs. Validation: PatientService API suite 14/14, including successful validation and denied general Admin reads.
- Test-only: removed unused `buildTestApp()` setup from the history-provider error-propagation test, resolving the workspace ESLint `no-unused-vars` failure without changing test behavior. Validation: clean `npm ci`, focused test 4/4, and full `npm run lint` passed. Install reported deprecated-package warnings and 9 moderate audit vulnerabilities; dependency remediation remains follow-up work.
- Documented the two approved frontend integrations: Nurse manual JSON submission for the existing offline-registration batch endpoint and Admin-only patient deactivation with a required reason. This does not add offline capture, local queue/replay, or PatientService runtime behavior; the Identity permission grant is tracked in Identity migration 018. Validation: focused frontend workflow/Admin-entry tests passed 13/13.
- P1 runtime behavior: replaced in-process event emission with a metadata-only HTTP outbox adapter; events without an approved consumer are persisted as `UNROUTED` by migration 006. History providers now report unavailable categories explicitly and propagate unexpected errors. OTP delivery is disabled in all environments until provider/content approval, returning 503 without creating or logging codes. Decisions recorded: user-approved interim behavior for `OD-05`, `OD-08`, and `DEC-PAT-08`; consumer/provider approvals remain open. Validation: PatientService 66/66, migration/outbox integration 6/6 on a disposable `_test` database (removed after use).
- Added `/health/live` and database-backed `/health/ready`; `/health` remains a compatibility liveness alias. Readiness failures return 503 without exposing database details. Updated the canonical OpenAPI contract, README/runbook, and production Compose probe. Validation: PatientService 67/67, platform contract suite passed, and Compose configuration rendered; no runtime stack restart was performed.
### Fixed
- Corrected the OpenAPI contract to match mounted staff routes: `PUT` updates patients, `PATCH /{patientId}/deactivate` deactivates them, and offline registration and the explicit physical-deletion rejection are documented. This makes the gateway route/OpenAPI comparison complete; no runtime behavior changed.
- Test-only: `@jridgewell/trace-mapping@0.3.31` is pinned as a devDependency. It is a declared dependency of `@vitest/mocker@5.1.2` that npm's resolver silently drops from the install tree, which made `vitest` fail at startup (`ERR_MODULE_NOT_FOUND`) after the workspace lock was regenerated. The pin matches the version `@vitest/mocker` itself requests.
- CI runs the PatientService unit, API, view, and security suites on pull requests and before production deployment; a failed test job prevents deployment.
- Production deployment refuses a run whose commit is no longer the tip of `main`: the deploy job checks freshness before building images or running the migration, so a run superseded while queued cannot deploy older code over a newer release. Deployment behaviour only; no API, schema or runtime configuration change.
- A failed release can be resumed only by re-running its own run, and only while the deployment host still records that release in `.clinic-care-release` (or `.clinic-care-release.previous`, for a release displaced by a successor that has not become healthy) and confirms PatientService is stopped. The marker is written before any other host mutation and cleared only after the production stack starts, so it survives exactly the failures a re-run may resume; a different release, a missing marker, a running PatientService, or an inconclusive `docker compose ps` all refuse the re-run. A new dispatch cannot bypass the freshness check.
- The release marker is written to a temporary file and swapped in; the prior value is rotated to `.clinic-care-release.previous` only after the new one is in place, so a failed write leaves the validated marker untouched.
- The start step uses `docker compose up -d --wait`, so markers are cleared only once every health-checked service, PatientService included, reports healthy; a container that is running but unhealthy keeps its release resumable.
- A rerun of a run that is still the tip of `main` no longer goes through the ownership gate, so a retry after a test-job or image-build failure stays possible. The runbook now states the migration 005 image-compatibility rule, the state PatientService can be in depending on where the run failed, and that a failure which never reached the host needs no recovery route.
- The re-run gate now inspects `vars.PROD_APP_DIR || 'clinic-care-prod'`, the directory the deployment steps use, and propagates `docker compose ps` failures instead of reading an empty result as "PatientService is stopped".
- Runbook: restored the pre-cutover prerequisites (no startup migrations; every `patient_db`/`patient_auth_db` consumer stopped or replaced) with a link to the migration 005 cutover procedure, and recovery now requires establishing whether 005 committed before choosing a route. Manual startup requires `patient_svc`/`patient_auth_svc` and a `005_rename_service_schemas.sql` history row first.
- The deployment freshness check now bounds its GitHub API call (10s connect, 30s total) so a hung request fails the run instead of stalling the deploy job.
### Database
- Documented migration 005's two-schema production cutover, required stop/order, and rollback/forward-recovery procedure.
- Made migration 001 skip already-provisioned extension/schemas, allowing the schema-scoped migrator to run without database-level `CREATE` privileges.
### Fixed
- Added a standalone `package-lock.json` so Docker builds install the same dependency versions every time; its Dockerfile already ran `npm ci --omit=dev`, which failed without a lockfile and stopped `docker compose up --build` for the whole platform. No API, schema or runtime configuration change.
### Security
- Production staff API requests verify IdentityService RS256 access tokens against injected public key material and require the shared `cliniccare-staff-apis` audience; patient portal tokens remain in their separate HS256 realm.
- Patient portal registration and OTP request/verification return 503 in every environment until an approved notification sender is configured; no undeliverable OTP is created or logged.
- Existing staff operations `createPatient`, `searchPatients`, `getPatient`, `updatePatient`, `deactivatePatient`, `downloadPatientPhoto`, `uploadPatientPhoto`, `getPatientBarcode`, `getPatientHistory`, and offline registration now veto a matching signed `deniedPermissions` action code before the existing role policy. Missing claims remain compatible as an empty deny list; patient-realm tokens, role mappings, and patient data projections are unchanged (SRS-SEC-03).
- For these staff actions, a present signed `permissions` allow-list must include the action before role policy; omission of the claim retains legacy role-based access.
### Added
- Added PatientService to the production Compose stack behind the Gateway, with a least-privilege runtime database role and persistent photo storage.
- Added a profile-gated one-off migration container and deployment step using a separate migration role.
- Added migration 005 to rename `patient_db` to `patient_svc` and `patient_auth_db` to `patient_auth_svc` without dropping data.
- Added Swagger UI at `GET /docs` with `bearerAuth` Authorize flow and Try it out, gated by `API_DOCS_ENABLED` (AGENTS.md §7.3).
- Added `src/http/docs.js` for OpenAPI JSON and Swagger UI endpoints.
- Added complete OpenAPI 3.0.3 specification at `openapi/openapi.yaml` with all endpoints: staff patient management (`/api/v1/PatientServices`, `/{patientId}/photo`, `/{patientId}/barcode`, `/{patientId}/history`, `/offline-registrations`), patient portal auth (`/api/v1/patient-auth/register,login,otp/request,otp/verify,password/reset,refresh,logout`), patient portal profile (`/api/v1/patient-portal/me GET/PATCH, /me/photo GET/POST`).
- Added `swagger-ui-express` and `yaml` dependencies.
- Registered PatientService in API Gateway `services.json` with `routePrefixes` for `/api/v1/PatientServices`, `/api/v1/patient-auth`, `/api/v1/patient-portal`.

## - 2026-12-04
### Added
- Initialized PatientService using standard Express MVC + OpenAPI architecture.
- Added health check and sample PatientService CRUD endpoints.
- Exposed raw OpenAPI specification at `GET /api-docs.json`.
