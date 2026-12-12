# Changelog

## [Unreleased]

### Added
- Completed the approved OD-M2-14/16/18 staff workflows: queue views subscribe to authenticated SSE and visibly retain manual refresh when unavailable; Cashier has a calendar limited to date/time/type/status; Admin gets queue/check-in/walk-in actions but no calendar, queue progression, or queue-entry cancellation. Added dedicated Admin and Cashier portal entries and updated the endpoint census to 98/114. Updated `src/AppointmentWorkspace.tsx`, `src/PortalPages.tsx`, `src/portals.ts`, styles/tests, `API_REFERENCE.md`, `ClinicCare_Frontend_README_v1.0.md`, and root `todo.md`. Validation: focused PortalPages tests 14/14, frontend lint and production build passed; build reports the existing >500 kB chunk-size warning. Gateway SSE proxy test passes 22/22.
- PatientService staff workflows for the previously unmatched paths: Nurses can manually submit ordered offline-registration batches as JSON; Admins can deactivate a patient by ID with a required reason. The Admin action is permission-gated, linked from the Administration workspace only when allowed, and does not grant record reads. The manual sync form does not implement offline capture or a local queue.

### Changed
- Fixed appointment calendar request races by invalidating requests when filters change and guarding all response/error/loading updates by generation. Queue snapshots now refresh on both SSE `ready` and `queue.updated`; authorized non-Cashier appointment and queue views show the IDs needed for follow-up, and Admin navigation exposes Appointment operations only when an effective operational permission is present. Cashier projection remains unchanged. Validation: PortalPages and IdentityPortal tests 26/26, frontend lint and production build passed; build retains the existing chunk-size warning.
- Improved Admin account provisioning: create/edit access now opens a dedicated, responsive English/French form in People & access instead of mixing it with the administrator's own profile settings. Grouped profile bundles and per-portal permission restrictions, made the email/SMS activation choice explicit, surfaced the required phone and delivery requirements, and added a one-time activation-link handoff when delivery is unavailable. Updated `src/IdentityPortal.tsx`, `src/styles.css`, related tests, `API_REFERENCE.md`, and `ClinicCare_Frontend_README_v1.0.md`. No API or authorization behavior changed; no open decisions remain. Validation: focused IdentityPortal and Admin workspace tests passed 22/22; frontend lint and production build passed (existing Vite chunk-size warning); `git diff --check` passed.
- Fixed the blank screen when selecting an access profile: IdentityService returns the selected permission options in `items`, but the form read `permissions` and attempted to iterate `undefined`. Updated `src/IdentityPortal.tsx` to use and validate `items`, and to show an inline error if permission loading fails; aligned `src/IdentityPortal.test.tsx` fixtures with the actual API response and covered both success and malformed responses. No API or authorization behavior changed; no open decisions remain. Validation: focused IdentityPortal tests passed 8/8; full coverage passed 99/99 with one worker; lint, production build, and `git diff --check` passed. The parallel coverage run hit 5-second timeouts in PatientRegistration and Billing tests.
- Updated the API/UI census to 97 of 114 public business paths attached and 17 intentionally absent or gated. Recorded the approved PatientService scope in the API reference and frontend architecture README.

### Validation
- Focused PatientService workflow and Admin-entry tests: 13 passed across `ActionWorkflow.test.tsx`, `PortalPages.test.tsx`, and `IdentityPortal.test.tsx`; frontend lint passed; production build passed with the existing Vite chunk-size warning.

### Added
- Staff endpoint coverage: patient detail with permission-gated photo read/upload and user-triggered barcode; appointment history/no-show; encounter detail, ICD-10 search and diagnosis removal; lab-request detail/status and test-catalogue detail/deactivation; pharmacy categories, drug detail/update, stock adjustment/movements, and prescription detail/cancellation; reporting exports and report actions; Admin user detail and confirmed password reset. Specialized patient/report flows remain typed; generic actions continue to use the Gateway OpenAPI schema.

### Changed
- Added the final path-level API/UI census to `API_REFERENCE.md`: 95 of 114 public business path templates have frontend action/request references; 19 have no reference, categorized by scope, machine use, gating, or pending owner decision. Counts also distinguish 178 service operations from the 138-operation unified Gateway contract.
- Added a Gateway route-mount inventory to `API_REFERENCE.md`, including public prefixes, target variables, path rewrites, and the optional Maternity gate.
- Patient detail now requires both the search and individual-record permission and a matching Gateway operation; photo and barcode controls also require their operation and dedicated permission. Admin password reset discloses its proposed contract status before confirmation.
- Synchronized `API_REFERENCE.md`, `ClinicCare_Frontend_README_v1.0.md`, and root `todo.md` with staff-only UI scope, existing Billing/Maternity/Security/Backup coverage, and intentionally absent or decision-gated operations. Patient-authentication and patient-portal APIs remain out of scope for this P1 per the user's decision; notification delivery remains disabled.

### Validation
- Focused staff workflow tests: 18 passed across 5 files. Full frontend suite: 92 passed across 13 files with `npm test -- --maxWorkers=1`. The default parallel run timed out four tests at their existing 5-second limit; the single-worker full run passed.
- `npm run lint` and `git diff --check` passed. `npm run build` passed with the Vite chunk-size warning (>500 kB).

### Fixed
- Reconciled `ui_tabs` with `upstream/main` (PR #84): fixed the broken merge in `frontend/src/App.test.tsx` (restored the `IdentityUser`/`REFRESH_TOKEN_STORAGE_KEY` import, removed the unclosed obsolete `triage action reason` test block that caused an EOF parse error, and kept the profile-photo URL fallback assertions), removed the duplicate `unavailable('triage', ...)` placeholder in `frontend/src/portals.ts` so `Triage & vital signs` runs against `POST /api/v1/encounters/{id}/vitals`, and synchronized `frontend/API_REFERENCE.md`, `frontend/ClinicCare_Frontend_README_v1.0.md`, and `frontend/CHANGELOG.md` with the live portal behavior.
- User settings: the profile photo feature actually works now. The deployed frontend never received the Cloudinary configuration (the deploy env only shipped it server-side, and the upload preset was hardcoded), so every upload failed with a configuration error and the panel rendered without styles. Fixes: the frontend image is built with `VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET` (from the `PROD_CLOUDINARY_*` Actions variables), the preset is read from the build env, and when no cloud is configured the panel offers a **Profile photo URL** form (https-only, `PATCH /api/v1/users/me/avatar`) instead of failing — covered by tests (76/76). New styles for the photo panel (drop zone, previews, progress) and the create-account sub-permissions/activation panels.

### Changed
- No API surfaces in the staff-facing UI: action cards and workflows no longer render `GET /api/v1/…` endpoint chips or API-documentation wording (production users are not developers; the admin-only Swagger remains). Gateway/contract jargon in visible notes is reworded to user language.
- The dashboard drops the "My Profile" and "Notifications" cards — both live in the top navigation bar only. The nav-bar profile menu opens **User settings** (`/profile`): the profile-photo uploader (drag & drop, Cloudinary, `PATCH /api/v1/users/me/avatar`) plus the account details, moved out of the admin workspace.
- The create/edit account form is separate from the administrator's own "User Settings" profile page and runs inside People & access: profile bundles, per-permission deny overrides grouped by service portal, and an explicit **Account activation** choice to send the one-time invitation link by email or SMS (`deliveryChannel`). When delivery is unavailable, the returned manual activation link is shown with a copy button for secure handoff.
- Portal tasks with built backends are wired: queue progression (Call the next patient / Start the consultation / Remove a queue entry on `/api/v1/queue/{queueEntryId}/call|start|cancel`), Triage & vital signs (`/api/v1/encounters/{id}/vitals`), and Roles & permissions (`/api/v1/users/permissions`). The stale "not registered / needs approval" placeholders for these are gone; the only remaining "coming soon" actions are those with no backend (sync monitoring, mobile money, insurance, district/maternity reports).

### Added
- Admin Security monitor at `/security` (nav link from the admin workspace): the security policy (password rules, 2FA flag, session idle timeout) via `GET/PUT /api/v1/security/policy`, and session management via `GET /api/v1/security/sessions`, `DELETE /api/v1/security/sessions/{id}` and sign-out-everywhere `DELETE /api/v1/security/sessions`.
- Admin Backup & Recovery monitor at `/backups`: backup status (RPO posture, verification, last restore drill) via `GET /api/v1/backup/status`, run history and restore-drill history via `GET /api/v1/backup/runs|drills`, and recording a drill via `POST /api/v1/backup/drills`.
- App tests locking the new acceptance: no API endpoints/links anywhere in the staff portal, create account in People & access with sub-permissions + verification-code delivery options (and no merged User Settings tab), the Security/Backup monitors reachable from the admin workspace, and the nav-bar profile opening User settings (frontend suite 76/76 green).

### Added
- Unified dynamic portal home dashboard (the approved PNG reference design): personalized greeting, module search, and the 15 service cards with the exact approved names, descriptions and visual layout. The dashboard is **permission-driven** — cards render from the signed-in user's effective permissions (granted minus denied) using the real Identity permission catalogue codes, with profile-bundle fallback only where a service publishes no codes (PatientService); Notifications and My Profile are universal (DYN-PORTAL-03/04/05). `DashboardHome.tsx`, `UniversalPages.tsx`, dashboard styles, and `DashboardHome.test.tsx` (grant-driven visibility, denied-permission exclusion, search filtering).
- `ActionWorkflowPage`: a schema-driven input workflow for any contract operation — typed fields seeded from the contract example, required-field validation, path/query parameter inputs, write-action confirmation, bearer-authenticated request, and a response panel with the correlation id. Workspace action cards open their workflow form in the portal (proposed operations included: they keep the "Needs confirmation" label and note but are runnable for testing) instead of deep-linking to the developer console; the specialized patient search, patient registration and maternity tabs now accept any action present in the contract as well.
- Universal Notifications page wired to the built `GET /api/v1/notifications` gateway API, and a My Profile page showing the signed-in account's identity, profiles and effective permissions.
- Documented "coming soon" landing for portal destinations whose backend capability is not built yet (Clinical, Security, Backup & Recovery, System Settings), with the consolidated backend-gap list recorded in `API_REFERENCE.md`.

### Changed
- One portal for all staff, per the PNG reference: the staff portal chooser, staff role tabs and per-role portal home pages are removed (`PortalHomePage`, `PortalDashboardPage`, `StaffRoleTabs`, the `/portals/:portalId` and `/workspaces` routes); the dashboard cards are now the only entry points and each opens its area's task list with the working input workflows. Workspace back-links return to the dashboard. The `/api/v1/auth/switch-role` client flow goes away with the role tabs — cards are driven by the account's effective permissions and profiles.
- The portal UI runs on the main ClinicCare palette (teal family: `--deep`/`--teal`/`--muted`) instead of the reference mock's blue, and the app header matches the reference layout: ClinicCare logo with "Hospital Management System" subtitle, Notifications control with unread badge (from `GET /api/v1/notifications`), Help, and a profile block (avatar initials, full name, role label) opening a My profile / Sign out menu. A compact language select is kept.
- Swagger documentation and API tools navigation — and the `/developer/api` pages themselves — are admin-only; the developer footer (`API v1 · N operations`) renders for admins only. The admin workspace is unchanged.
- Clinical Management opens the real clinical workflows: the doctor portal's Consultation & results area now carries ten contract actions (open/list encounters, SOAP notes, vitals, diagnoses, prescriptions, lab requests, referrals, finalise, unlock) wired to clinical-service's `/api/v1/encounters` family, gated by the real codes VIEW_ENCOUNTER/CREATE_ENCOUNTER/WRITE_SOAP/RECORD_VITALS/MANAGE_DIAGNOSES/CREATE_PRESCRIPTION/CREATE_LAB_REQUEST/CREATE_REFERRAL/FINALISE_ENCOUNTER/UNLOCK_ENCOUNTER. The stale "clinical not in the contract" placeholders are gone.
- `/` now renders the landing **by role**: administrators land in the Admin workspace (unchanged UI, only the earlier flex/div fix) and every other staff member lands in the unified dashboard; Administration also remains reachable to Admins at `/admin`. Staff portal flows are reached through the permitted dashboard cards; App.test flows updated for the new landing.

### Fixed
- The admin portal and the staff portal are **separate portals**: an administrator signing in was landing on the unified staff dashboard (the PNG reference design, which applies to non-admin dashboards only) instead of their own Admin workspace. `/` is now role-based again — Admin profile → `AdminWorkspace` (untouched), all other staff → `DashboardHome` — with regression tests covering both landings.

### Changed
- Replaced the non-admin role portal chooser with shared staff role tabs. Tab changes use Identity's existing `/api/v1/auth/switch-role` endpoint and preserve the account's additive effective-permission set; the Admin workspace remains separate. No JWT signing key, JWK, or new secret was added.

### Fixed
- Restored Identity recovery phases and submit controls, separated recovery challenge/session state, added real resend/account/audit actions, and aligned the Admin table with six headers/cells plus mobile labels.

### Added
- Added a bilingual Billing workspace in the Cashier portal for status-filtered invoice search/details, supported tariff-item append, cashier payment collection, payment history and printable structured receipt details; Admin tariff management is exposed only when the signed Billing permissions allow it.
- Added a Gateway-backed Billing API client for the service's implemented tariff, invoice, invoice-item and payment operations, including response validation, bounded pagination, exact whole-XAF handling, secure idempotency keys and explicit retry/error states.
- Added tests for Billing API contract handling, payment retry safety, permission-scoped workflows, invoice/payment screens, tariff-item append, and tariff creation/update.
- Kept patient UUIDs out of invoice-list URLs by omitting the optional UUID filter until the API supports a non-URL transport.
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
- Corrected the frontend API documentation to match the Gateway: Clinical / EMR and
  Maternity / ANC are registered modules with operations in the unified OpenAPI
  document, and the documentation no longer reports them as unregistered. Recorded
  that Synchronization has no service implementation, and that PatientService's
  patient-auth and patient-portal operations are published in the unified document
  but have no patient-facing frontend in the staff application.
- Preserved the original registration submission through duplicate resolution, confirmed existing-record results by HTTP 200 and matching patient ID, treated HTTP 201 as a new record, and surfaced stale-selection conflicts.
- Documented the Gateway rewrite from `/api/v1/PatientServices` to `/api/v1/patients`; patient-auth and patient-portal remain distinct published prefixes.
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
