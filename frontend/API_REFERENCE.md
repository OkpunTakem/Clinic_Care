# ClinicCare Frontend API Reference

This document summarizes the operations currently exposed by the API
Gateway's unified OpenAPI document. The Gateway OpenAPI document is the
source of truth for request schemas, parameters, security requirements,
response schemas, and status codes; use the Swagger UI for those details.

## Base URLs

| Environment | API base URL |
|---|---|
| Local development | `http://localhost:8000` |
| Current EC2 deployment (HTTP) | `http://16.170.211.187` |
| Production with a domain and TLS | `https://<production-domain>` |

Operations use the `/api/v1` prefix unless the path below says otherwise.
For example:

```text
GET http://localhost:8000/api/v1/appointments
```

In the deployed frontend, requests should use the same public origin as the
frontend so Nginx can proxy API, health, Swagger, and OpenAPI requests to the
API Gateway. The frontend reads `VITE_API_GATEWAY_URL` as the API origin and
uses the full paths from the OpenAPI contract (including `/api/v1` where
applicable). Leave it unset to use the current origin; if set, provide only an
origin such as `https://clinic.example.com`, not a path suffix.

## Swagger and OpenAPI

- Local Swagger UI: `http://localhost:8000/api-docs/`
- Local unified OpenAPI JSON: `http://localhost:8000/docs/all.json`
- Local Gateway-only OpenAPI JSON: `http://localhost:8000/docs/gateway.json`
- EC2 Swagger UI: `http://16.170.211.187/api-docs/`
- EC2 unified OpenAPI JSON: `http://16.170.211.187/docs/all.json`

For production, replace the EC2 HTTP URLs with the HTTPS domain once TLS is
configured. Swagger includes schemas, parameter definitions, response details,
and the interactive "Try it out" feature.

## Authentication

Most operations use the `bearerAuth` security scheme. Obtain an access token
through the authentication flow available in the deployed API, then send:

```http
Authorization: Bearer <access-token>
```

The public Identity JWKS operation is documented below. Operations that require
service-to-service credentials or special headers are described in their
individual Swagger operation definitions. Do not put credentials or real
tokens in this document or frontend source.

## API operations

`Proposed` in an operation name is copied from the OpenAPI contract. Treat it
as planned/contracted behavior, not confirmation that the implementation is
available in production. All request bodies, parameter requirements, response
codes, and response schemas are available by selecting the operation in
Swagger.

### Gateway

| Method | Path | Operation |
|---|---|---|
| GET | `/health` | API Gateway liveness check |

### M1 — Patient Management

| Method | Path | Operation |
|---|---|---|
| POST | `/api/v1/PatientServices` | Register a new patient |
| GET | `/api/v1/PatientServices` | Search for patients with filtering and pagination |
| GET | `/api/v1/PatientServices/{patientId}` | Retrieve patient details by ID |
| PUT | `/api/v1/PatientServices/{patientId}` | Update patient details |
| PATCH | `/api/v1/PatientServices/{patientId}` | Deactivate a patient record |
| GET | `/api/v1/PatientServices/{patientId}/photo` | Download patient photo (JPEG) |
| PUT | `/api/v1/PatientServices/{patientId}/photo` | Upload patient photo (JPEG) |
| GET | `/api/v1/PatientServices/{patientId}/barcode` | Retrieve patient barcode data |
| GET | `/api/v1/PatientServices/{patientId}/history` | Get patient history |

The frontend patient-search tab targets the current PatientService implementation:
it sends a non-empty `q` value with `page` and `pageSize`. The service detects
name, patient ID, ClinicCare ID, phone, and date-of-birth searches from `q`, and
returns the patient list in `data` with pagination in `meta`. This differs from
the checked-in OpenAPI definition, which describes `name`, `status`, `fromDate`,
and `toDate` filters and a `data.items` response. Confirm the deployed contract
before relying on the search UI against a different PatientService version.

The Gateway rewrites the staff prefix `/api/v1/PatientServices` to the mounted
PatientService route `/api/v1/patients`. The separate `/api/v1/patient-auth`
and `/api/v1/patient-portal` prefixes are forwarded unchanged.

The patient-registration tab targets the current PatientService implementation.
It requires first/last name, date of birth, sex, primary phone, next-of-kin
name/phone, and village/neighbourhood; additional contact and patient details
are optional. A duplicate response presents candidates and permits selecting
an existing record only; the UI does not offer a new-record override, merge,
or link action. The frontend resends the exact fields from the original
submission, and the service rechecks the selected record against them: HTTP 200
confirms the same patient ID was selected, HTTP 201 means a new record was
created, and a stale selection returns HTTP 409 without creating a patient.
The registration operation in the checked-in OpenAPI definition documents
this runtime contract.

### M2 — Appointment & Queue

The Appointment Service is registered in the current Gateway configuration and
included in the unified OpenAPI document. Two operations back the staff screens
now:

- `GET /api/v1/appointments` — the **Appointment calendar** screen.
- `GET /api/v1/queue` — the **Consultation queue** screen.

Both are `x-decision-status: approved`. Everything below them in this table that
is marked `Proposed` is not used by the frontend yet.

`GET /api/v1/appointments` takes `doctorId` **or** `patientId`, plus either
`date` or `from`+`to`. A range is capped at 31 days by the contract, and the
screen refuses a longer one before sending the request. `reason` is clinical and
is `null` for accounts the service does not share it with (for example Cashier).
`GET /api/v1/queue` takes `doctorId` and `date` and returns shortened patient
display names for shared screens.

| Method | Path | Operation |
|---|---|---|
| POST | `/api/v1/appointments` | Book an appointment |
| GET | `/api/v1/appointments` | Calendar — appointments for a doctor or patient over a day or range |
| PUT | `/api/v1/appointments/{id}/cancel` | Proposed: cancel an appointment |
| PUT | `/api/v1/appointments/{id}/reschedule` | Proposed: move an appointment to another date/slot |
| GET | `/api/v1/appointments/{id}/history` | Proposed: change history of one appointment |
| PUT | `/api/v1/appointments/{id}/no-show` | Proposed: record that the patient did not come |
| PUT | `/api/v1/appointments/{id}/checkin` | Check a scheduled patient in and add them to the queue |
| GET | `/api/v1/queue` | A doctor's live queue for a day |
| GET | `/api/v1/queue/stream` | Proposed: live queue change notifications (Server-Sent Events) |
| POST | `/api/v1/queue/walk-in` | Proposed: add a walk-in patient to today's queue |
| PUT | `/api/v1/queue/{queueEntryId}/call` | Proposed: call the patient (call next) |
| PUT | `/api/v1/queue/{queueEntryId}/start` | Proposed: start the consultation of a called patient |
| PUT | `/api/v1/queue/{queueEntryId}/cancel` | Proposed: remove a waiting patient from the queue |
| GET | `/api/v1/schedule-config` | Proposed: read the clinic schedule |
| PUT | `/api/v1/schedule-config` | Proposed: replace the clinic schedule |

**How the portal treats `proposed` in this codebase.** An operation whose
`x-decision-status` is not `approved` or `implemented` is shown with a
"Needs confirmation" state and the contract notice. Actions backed by such an
operation do **not** open a workflow: the card renders a disabled label instead
of an *Open workflow* link, so a proposed operation cannot be run from the
staff portals. Actions with no contract operation at all show "Coming soon".
The **Triage & vital signs** screen stays unavailable for its own reason - the
Clinical / EMR contract marks every operation proposed, including
`RECORD_VITALS`.

### M3 — Clinical / EMR

The Clinical Service is registered in the current Gateway configuration and
included in the unified OpenAPI document. Its operations are marked
`x-decision-status: proposed`; the portal therefore does not open a workflow
for them (see the note under M2). Internal service-to-service routes (`/api/v1/internal/*`)
are not exposed through the Gateway.

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/encounters` | List encounters |
| POST | `/api/v1/encounters` | Create an encounter |
| GET | `/api/v1/encounters/{id}` | Encounter view |
| PUT | `/api/v1/encounters/{id}/soap` | Save SOAP note sections |
| POST | `/api/v1/encounters/{id}/vitals` | Record vital signs |
| POST | `/api/v1/encounters/{id}/diagnoses` | Add an ICD-10 diagnosis |
| DELETE | `/api/v1/encounters/{id}/diagnoses/{diagnosisId}` | Remove a diagnosis |
| POST | `/api/v1/encounters/{id}/finalise` | Finalise an encounter |
| POST | `/api/v1/encounters/{id}/unlock` | Unlock a finalised encounter (admin) |
| POST | `/api/v1/encounters/{id}/prescriptions` | Create a prescription |
| POST | `/api/v1/encounters/{id}/lab-requests` | Request a lab test |
| POST | `/api/v1/encounters/{id}/referrals` | Refer the patient |
| GET | `/api/v1/icd10/search` | Search the ICD-10 catalogue |

### M10 — Maternity & ANC

The Maternity Service is listed in the current Gateway configuration and
included in the unified OpenAPI document whenever it passes the Gateway's
registration filter. Whether it does depends on configuration, not on whether
the service process happens to be running:

- **`MATERNITY_SVC_URL`** must be set. With it unset the Gateway neither routes
  nor publishes these paths, even if maternity-service is running.
- **Transport.** The Gateway forwards staff bearer tokens to maternity-service
  over https or to a loopback address. A non-loopback plain-http target is
  only accepted when `MATERNITY_SVC_ALLOW_HTTP=true` is set explicitly. That
  override is not a TLS guarantee: the Gateway takes the setting at face value
  and does not verify that the network actually isolates the hop, so token
  confidentiality then rests on keeping the hop on a trusted network.
  `enterprise-platform/docker-compose.yml` uses it (`http://maternity-service:8008`
  on the private compose network); `docker-compose.prod.yml` sets neither
  variable and therefore does not expose these routes.

Several operations depend on maternity decisions that are still open, so
their availability is conditional rather than uniform. The portal shows the
labour, partograph and delivery workflow as "Needs confirmation" until the
contract marks it approved. Access is decided by maternity-service, which
requires identity-issued `VIEW_PREGNANCY`, `ENROL_PREGNANCY`,
`RECORD_ANC_VISIT`, or `RECORD_LABOUR`.

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/maternity/pregnancies` | List pregnancy episodes for a patient |
| POST | `/api/v1/maternity/pregnancies` | Enrol an existing patient in ANC |
| GET | `/api/v1/maternity/pregnancies/{pregnancyId}` | Read pregnancy summary |
| GET | `/api/v1/maternity/pregnancies/{pregnancyId}/visits` | Read ANC visit history |
| POST | `/api/v1/maternity/pregnancies/{pregnancyId}/visits` | Record an ANC visit |
| POST | `/api/v1/maternity/pregnancies/{pregnancyId}/schedule/recalculate` | Recalculate the ANC schedule (blocked until OD-MAT-03 is configured) |
| POST | `/api/v1/maternity/labour-episodes` | Open a labour episode (requires `PARTOGRAPH_ENABLED` and an approved template) |
| POST | `/api/v1/maternity/labour-episodes/{labourEpisodeId}/observations` | Record a partograph observation (same requirement) |
| GET | `/api/v1/maternity/labour-episodes/{labourEpisodeId}/partograph/print` | Render a printable partograph (same requirement) |
| POST | `/api/v1/maternity/pregnancies/{pregnancyId}/delivery` | Record a delivery outcome (requires `DELIVERY_CAPTURE_ENABLED`) |


### M4 — Laboratory

The Laboratory Service is registered in the current Gateway configuration
and included in the unified OpenAPI document. Its implementation-status
document marks the core catalogue, worklist, result-entry, validation, and
printable-report workflows as done. However, the Laboratory OpenAPI operations
are marked `x-decision-status: proposed`; the portal therefore does not open a
workflow for them (see the note under M2). Confirm deployment health
and each operation's role requirements before use.

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/test-catalogue` | Browse the test catalogue |
| POST | `/api/v1/test-catalogue` | Add a catalogue test |
| GET | `/api/v1/test-catalogue/{id}` | Retrieve a catalogue test |
| PUT | `/api/v1/test-catalogue/{id}` | Update a catalogue test |
| PUT | `/api/v1/test-catalogue/{id}/deactivate` | Deactivate a catalogue test |
| GET | `/api/v1/lab-requests` | View the role-filtered laboratory worklist |
| GET | `/api/v1/lab-requests/{id}` | Retrieve a laboratory request |
| PUT | `/api/v1/lab-requests/{id}/status` | Record specimen/request status |
| PUT | `/api/v1/lab-requests/{id}/result` | Enter a result |
| PUT | `/api/v1/lab-requests/{id}/validate` | Validate and release a result |
| GET | `/api/v1/lab-requests/{id}/report` | Retrieve the printable result report |

### M5 — Pharmacy & Inventory

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/drugs` | List the formulary |
| POST | `/api/v1/drugs` | Add a drug to the formulary |
| GET | `/api/v1/drugs/categories` | List categories in use |
| GET | `/api/v1/drugs/{id}` | Get one drug |
| PATCH | `/api/v1/drugs/{id}` | Update a drug, low-stock threshold, or active status |
| GET | `/api/v1/inventory` | Current stock per drug |
| POST | `/api/v1/inventory/receive` | Record a stock delivery |
| POST | `/api/v1/inventory/adjust` | Record a correction or write-off |
| GET | `/api/v1/inventory/{drugId}/movements` | Stock history of one drug |
| GET | `/api/v1/prescriptions` | Prescription queue |
| GET | `/api/v1/prescriptions/{id}` | Get one prescription with dispense history |
| POST | `/api/v1/prescriptions/{id}/dispense` | Dispense a prescription |
| POST | `/api/v1/prescriptions/{id}/cancel` | Cancel a pending prescription |

### M6 — Billing & Invoicing

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/billing/tariffs` | List active service tariffs |
| POST | `/api/v1/billing/tariffs` | Create a service tariff |
| PATCH | `/api/v1/billing/tariffs/{serviceCode}` | Update or deactivate a service tariff |
| GET | `/api/v1/billing/invoices` | List invoices |
| GET | `/api/v1/billing/invoices/{id}` | Get an itemized invoice |
| POST | `/api/v1/billing/invoices/{id}/items` | Append a tariff item to an unpaid invoice |
| POST | `/api/v1/billing/invoices/{id}/payments` | Record a cashier payment and issue a receipt |

### M7 — Reporting & Analytics

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/reports/dashboard` | Role-scoped dashboard |
| GET | `/api/v1/reports/clinical/attendance` | Clinical attendance report |
| GET | `/api/v1/reports/clinical/morbidity` | Clinical morbidity report |
| GET | `/api/v1/reports/financial/revenue` | Financial revenue report |
| GET | `/api/v1/reports/operations/lab-tat` | Laboratory turnaround-time report |
| GET | `/api/v1/reports/operations/pharmacy` | Pharmacy dispensing report |
| GET | `/api/v1/reports/operations/wait-times` | Queue and consultation wait-time report |
| POST | `/api/v1/reports/export` | Export a report |

### M8 — Notifications & Alerts

| Method | Path | Operation |
|---|---|---|
| GET | `/api/v1/notifications` | List queued and sent notifications with filtering and pagination |
| POST | `/api/v1/notifications` | Queue a notification for asynchronous delivery |
| GET | `/api/v1/notifications/{notificationId}` | Get notification details by ID |
| DELETE | `/api/v1/notifications/{notificationId}` | Cancel a queued notification if it has not been sent |
| POST | `/api/v1/notifications/{notificationId}/retry` | Manually retry a failed notification |
| GET | `/api/v1/notifications/templates` | List available notification templates |
| GET | `/api/v1/notifications/stats` | Get notification delivery statistics |

### M9 — Identity, Access & Audit

| Method | Path | Operation |
|---|---|---|
| POST | `/api/v1/auth/login` | Proposed: log in with username and password |
| POST | `/api/v1/auth/mfa/setup` | Proposed: set up an authenticator app |
| POST | `/api/v1/auth/mfa/verify` | Proposed: finish Admin login with the 6-digit code |
| POST | `/api/v1/auth/refresh` | Proposed: get a new access token with a refresh token |
| POST | `/api/v1/auth/logout` | Proposed: log out and revoke a refresh token |
| POST | `/api/v1/auth/change-password` | Proposed: change your own password |
| GET | `/api/v1/auth/jwks` | Get public keys for verifying access tokens |
| GET | `/api/v1/users` | Proposed: list users |
| POST | `/api/v1/users` | Proposed: create a user |
| GET | `/api/v1/users/{id}` | Proposed: get one user |
| PUT | `/api/v1/users/{id}` | Proposed: change role, name, email, or active status |
| POST | `/api/v1/users/{id}/unlock` | Proposed: unlock a locked account |
| POST | `/api/v1/users/{id}/reset-password` | Proposed: reset a user's password |
| POST | `/api/v1/users/{id}/reset-mfa` | Proposed: clear a user's authenticator |
| GET | `/api/v1/audit-logs` | Proposed: search the audit log |
| GET | `/api/v1/audit-logs/export` | Proposed: export the audit log as CSV |

## Current Gateway documentation gaps

This reference intentionally follows `/docs/all.json`. That unified document
does not currently include every backend service or every route described by
the individual service contracts:

- The Synchronization service has no service implementation in this repository,
  so it has no Gateway registration and no operations in the unified document.
- The Patient service contract contains patient-authentication and
  patient-portal operations, but those operations are absent from the unified
  document even though `/api/v1/patient-auth` and `/api/v1/patient-portal` are
  registered prefixes in the Gateway. Confirmed against `/docs/all.json`:
  zero `patient-auth` and zero `patient-portal` paths are published.
- Maternity / ANC appears only when the Gateway's registration filter admits
  it, which is decided by configuration: `MATERNITY_SVC_URL` must be set, and a
  non-loopback plain-http target additionally needs
  `MATERNITY_SVC_ALLOW_HTTP=true`. `docker-compose.prod.yml` sets neither, so it
  neither lists these operations nor proxies to a default address - not because
  it omits the service definition, but because those variables are absent.
- The Clinical / EMR internal routes (`/api/v1/internal/*`) are
  service-to-service only and are not exposed through the Gateway.
- Several Identity, Appointment, Laboratory, Clinical, and Maternity operations
  are marked `Proposed`, or are conditional on a maternity feature flag or an
  approved decision. Verify implementation and authorization before the
  frontend uses them in production.

Do not build frontend flows against an operation that is missing from the
unified OpenAPI document or marked proposed without confirming the backend
route is implemented and deployed. Keep this reference synchronized with
`/docs/all.json` when the Gateway contracts change.
