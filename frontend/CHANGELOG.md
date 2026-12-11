# Changelog

## [Unreleased]

### Added
- Added bilingual **Appointment calendar** and **Consultation queue** screens to the Nurse, Reception and Doctor portals, calling appointment-service through the Gateway with the signed-in bearer token:
  - **Appointment calendar** (`GET /api/v1/appointments`): filter by doctor or patient, by a single clinic day or a date range, and optionally by status. The contract caps a range at 31 days, so the form refuses a longer one before any request is sent. Shows date, slot, patient, type, status and the clinical reason, which the service sends as `null` for accounts it does not share it with.
  - **Consultation queue** (`GET /api/v1/queue`): a doctor's queue for a clinic day in call order, with ticket number, position, shortened patient display name, entry type, status, check-in time and estimated wait. The queue operation has no status parameter, so that screen offers no status filter.
  - Both screens accept a manual doctor ID (validated as a UUID) or a patient ID. For a Doctor the field is optional and explained as such, because the service fills `doctorId` from the token; Nurse and Reception must enter it, because the service rejects the request otherwise and no non-admin doctor-list endpoint exists to populate a picker.
  - A non-list `data` payload, a 403 and a missing token are reported as such instead of rendering an empty table. Opening a screen directly while its operation is still `proposed` shows a warning instead of failing silently.
- Added the missing **Consultation queue** card to the Nurse portal's Appointments & queue area, so the queue screen is reachable there as well as from the Doctor and Reception portals.
- Added bilingual Maternity & ANC screens to the Nurse portal (Triage & maternity) and a new Maternity area in the Doctor portal, calling maternity-service through the Gateway (`/api/v1/maternity/*`) with the signed-in bearer token:
  - **Pregnancy records:** find the patient (registry search or patient ID), list her pregnancies, and open the record with EDD, gravidity/parity, latest risk, ANC schedule and visit history.
  - **Enrol a pregnancy:** LMP with EDD entered or calculated as LMP + 280 days, gravidity, parity, and free-text blood group, rhesus and history (vocabularies pending OD-MAT-01). Eligibility and patient-not-found refusals are shown as such.
  - **Record an ANC visit:** visit number and gestational age prefilled from the history and LMP, the approved observation fields, risk flag with description, and next visit. A visit earlier than the schedule asks for explicit confirmation and a reason before it is resubmitted.
  - **Labour & delivery:** open a labour episode (an episode already open for the pregnancy is resumed, never duplicated), record partograph observations and the delivery outcome. Partograph and delivery are separate server approvals; a refused step (`ERR_DECISION_REQUIRED`) is switched off on its own, with the other step left usable. The portal shows this workflow as "Needs confirmation" until the maternity contract marks it approved.
  - Each write's `Idempotency-Key` is derived from the operation and the exact submitted content, so retrying the same entry (after a lost response, a reload or returning to the screen) replays the stored result instead of recording it twice; an edited entry gets a new key.
  - Forms are locked while a save is in flight; the visit number is suggested from the visit list reloaded after the last save; gestational age is counted between calendar dates; an early-visit confirmation is withdrawn as soon as the warned visit is edited.
  - Patient lookup pages through all matches, and the results and paging stay tied to the submitted search.
- Operations whose `x-decision-status` begins with `implemented` are now treated as available, like `approved` ones: the service performs them today with documented defaults for open decisions.
- Maternity workflows appear only for accounts whose signed permissions hold the matching code (`VIEW_PREGNANCY`, `ENROL_PREGNANCY`, `RECORD_ANC_VISIT`, `RECORD_LABOUR`); ANC visit and labour also require `VIEW_PREGNANCY`, because they start from the pregnancy list. Direct links without the codes show "Portal not found". Reception and Admin accounts do not see them. Maternity-service enforces the same codes on every request.
- Added a bilingual patient-record search tab to existing staff workflows. It calls `GET /api/v1/PatientServices` with the implementation's `q`, `page`, and `pageSize` parameters, uses the signed-in bearer token, requires a search term, and displays paginated patient ID, name, and status results.
- Added a bilingual patient-registration tab using `POST /api/v1/PatientServices` and the current implementation's validated fields. It handles validation responses and possible duplicates, allowing selection of an existing record only; proceed-as-new, merge, and link actions are not offered.

### Fixed
- Corrected the reason the Nurse portal's **Triage & vital signs** action is held. It
  said the Clinical / EMR API "is not registered in the Gateway", which stopped being
  true when M3 was registered; the action is held because the clinical contract marks
  every operation `proposed`, including `RECORD_VITALS`. The wording now says that in
  English and French, and a regression test asserts the stale claim cannot return.
- Corrected the frontend API documentation's description of the Maternity transport and
  registration rules after review. The reference no longer claims staff bearer tokens
  cross the Gateway-to-Maternity hop "only over https or to loopback": a non-loopback
  plain-http target is accepted when `MATERNITY_SVC_ALLOW_HTTP=true`, which
  `enterprise-platform/docker-compose.yml` sets for the private compose network, and the
  Gateway does not verify that the network is isolated - so token confidentiality there
  rests on the network, not on TLS. Registration is now described as configuration-driven
  (`MATERNITY_SVC_URL` set, plus the HTTP override where needed) rather than as depending
  on whether maternity-service is running; `docker-compose.prod.yml` sets neither variable.
  Also documented how this codebase treats `x-decision-status: proposed`: the card shows
  "Needs confirmation" and a disabled label instead of an *Open workflow* link, so a
  proposed operation is not runnable from the staff portals, and the Triage & vital signs
  screen remains unavailable for its own reason.
- Recorded in `API_REFERENCE.md` that M2's `GET /api/v1/appointments` and `GET /api/v1/queue` are registered in the Gateway contract as `approved` and now back the calendar and queue screens, with their parameters and the 31-day range cap. No Gateway or service change was needed: appointment-service is already registered with those route prefixes and the aggregator already publishes both paths.
- Corrected the frontend API documentation to match the Gateway: Clinical / EMR and
  Maternity / ANC are registered modules with operations in the unified OpenAPI
  document, and the documentation no longer reports them as unregistered. Recorded
  that Synchronization has no service implementation, and that PatientService's
  patient-auth and patient-portal operations remain absent from the unified document.
- Preserved the original registration submission through duplicate resolution, confirmed existing-record results by HTTP 200 and matching patient ID, treated HTTP 201 as a new record, and surfaced stale-selection conflicts.
- Documented the Gateway rewrite from `/api/v1/PatientServices` to `/api/v1/patients`; patient-auth and patient-portal prefixes remain separate.
- Preserved incoming `X-Forwarded-Proto` in `frontend/nginx.conf` when proxying `/api/`, `/health`, `/api-docs`, and `/docs/` to `api-gateway:8000` behind Caddy (`sslip.io`) or a Cloudflare Tunnel.

## 2026-12-05

### Changed
- Staff account creation now requires a phone number and shows WhatsApp as disabled/pending setup. Email and SMS remain the available invitation channels.

### Added

- Replaced the microservice-first landing page with an illustrated, bilingual
  staff portal chooser and role-oriented work areas for the six baseline
  roles.
- Added contract-backed workflow status: live operations can be opened in
  Developer API tools, proposed operations are disabled, and unregistered
  capabilities are listed as coming soon.
- Added original portal illustrations and semantic green success, yellow
  warning, and red attention states.

### Changed

- Registered Laboratory in the frontend API tools because its service is
  present in the Gateway contract; kept its operations disabled in portals
  because the service OpenAPI marks them proposed pending approval.
- Kept Management and Reception portals visible but disabled pending approval
  of their role and permission profiles.
- Moved the API explorer under Developer API tools and redirected legacy
  `/modules/:moduleId` links.

### Deferred

- Real sign-in, session management, and permission-derived navigation require
  the approved Identity flow; choosing a portal does not grant authorization.
- Clinical / EMR and Maternity / ANC are now registered in the unified Gateway
  contract; both were previously listed here as unregistered. Clinical
  operations remain marked Proposed pending contract approval, and Maternity
  operations are published only where `MATERNITY_SVC_URL` is set and are
  conditional on open maternity decisions and feature flags. Synchronization
  workflows remain unavailable because no sync service exists in the
  repository, so nothing can be registered for them.
- Proposed Identity and Appointment operations remain disabled until their
  implementation and authorization are confirmed.
- Detailed clinical forms, cross-service workflows, notifications, and
  offline synchronization require their owning service contracts and
  permission rules.

## 2026-12-04

### Added

- Added a bilingual ClinicCare hub with selectable workspaces for the Gateway-registered modules.
- Added contract-driven module screens with operation search/filtering, request parameter and body editors, response display, and write-request confirmation.
- Added a roadmap for services that are not exposed in the unified Gateway contract.
- Added same-tab access-token handling and support for binary patient photo uploads.

### Fixed

- Pointed the HTML entry page at the TypeScript React application.
- Proxied unified OpenAPI documentation requests through the frontend Nginx gateway.
- Corrected the API origin configuration and aligned it across the client and Docker build.
- Aligned Vite with the installed Vitest peer requirements and restored a reproducible clean install.
