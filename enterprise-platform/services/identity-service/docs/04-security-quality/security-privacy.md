# Security & Privacy Controls — Module M9

Extracted from `CC-SRS-v1.0` §10 (`NFR-SEC-01..03`, `SRS-SEC-01..15`) and §7.2 (`SRS-INT-32`).

---

## 1. Password & Credential Protection (`SRS-SEC-08`, `SRS-ERR-08`, `SRS-BRL-08`)
- Hash passwords with **`bcrypt` (cost factor ≥ 12)**; plaintext passwords never stored, returned, or logged.
- Enforce complexity on creation, change, and temp-password replacement: `≥ 8` chars, `≥ 1` uppercase, `≥ 1` digit, `≥ 1` special character.
- Encrypt `mfaSecret` at rest using **AES-256** (`SRS-SEC-06 [PROPOSED]`); never return `mfaSecret` or `passwordHash` in any API response.
- **No Sensitive Data in Logs/Errors (`SRS-ERR-08`, `SRS-SEC-12`):** Credentials, JWTs, refresh tokens, and PII/PHI must **never** appear in logs, error payloads, or crash reports.

---

## 2. Token & Session Security (`NFR-SEC-01`, `SRS-SEC-01/02`, `SRS-INT-10`)
- Sign JWTs with **RS256** (or **HS256** with ≥ 256-bit secret).
- Access token TTL: **15 minutes** `[PROPOSED]`; Refresh token TTL: **8 hours** or logout `[PROPOSED]` (`OD-09`).
- Idle client timeout: **30 minutes** `[PROPOSED]` (`SRS-INT-10`).
- Android devices **SHALL** store tokens in **Android Keystore** (`SRS-SEC-02`), never `localStorage` or plaintext files.
- Android tablets **SHALL NOT** store `audit_logs` or `passwordHash` locally (`SRS-INT-32`).

---

## 3. Authorisation, Transport & Legal Compliance
- **Dual Enforcement (`NFR-SEC-02`, `SRS-SEC-03`):** Enforce RBAC at both API Gateway and each microservice; unauthorized requests return `403 FORBIDDEN`.
- **HTTPS (`SRS-SEC-05`):** Enforce TLS 1.2+ on all client-server traffic; reject plaintext HTTP.
- **Admin Data Exports (`SRS-SEC-14`):** CSV/PDF exports restricted to `ADMIN` and logged in `audit_logs`.
- **Cameroon Law No. 2010/012 (`SRS-SEC-15`):** Legal compliance review required before production launch (`OD-10`).

## 4. Profile grants and account activation

- Every new staff account starts inactive and can authenticate only after a one-use invitation is activated. Invitation tokens are random, persisted as hashes, expire 24 hours after issue, and are not extended by opening or refreshing the link. Resending revokes older pending links.
- Email/SMS delivery is performed only through the configured trusted callback. Callback failures return an explicit failure/manual-delivery status and link; the Admin must not treat a failed callback as a delivered message. Protect manually copied links as credentials.
- Maternity (migration 012): `VIEW_PREGNANCY`, `ENROL_PREGNANCY`, `RECORD_ANC_VISIT` and `RECORD_LABOUR` are granted to the Doctor and Nurse profiles only (FR-ANC-01). Reception maps to the Nurse role but its restricted bundle carries none, so receptionists register and queue patients but cannot open or edit pregnancy records; the default Admin bundle carries none either. Assigning a Doctor or Nurse profile to an account (Admin included) grants that profile's codes and is an explicit, audited grant.
- Effective permissions are the union of selected fixed role profiles minus Admin-selected denials. Denials may narrow but never expand a profile. The Reception profile maps to the existing Nurse backend role while granting only its restricted action set.
- The identity token includes the assigned profiles, active role, effective `permissions`, and `deniedPermissions`. Gateway-registered services enforce these signed claims alongside their existing role checks; object-level and patient-self-service rules remain in force. Access tokens with a stale grant bundle are refused.
- Admin's default profile grants identity/user/audit operations plus system set-up and aggregate reporting: schedule configuration, pharmacy formulary (view/manage), laboratory test catalogue (view/manage), billing tariffs, and the `REPORT_*` actions (migration 010, `ADMIN_SETUP_PERMISSIONS` in `src/permissions/catalog.js`). It also grants `UNLOCK_ENCOUNTER` (clinical-svc correction with an audited reason, migration 011), the explicitly approved PatientService `deactivate` correction (migration 018), and the narrow Appointment Service exception `VIEW_QUEUE`, `CHECK_IN`, and `ADD_WALK_IN` (migration 019; approved OD-M2-18). PatientService accepts the signed `CHECK_IN` / `ADD_WALK_IN` claims only for its status-only Appointment validation endpoint; this does not add the general `get` or `search` claims. The Appointment Service still enforces role-specific behavior: Admin may view queues and check in/add walk-ins, but cannot read calendars, call/start queue entries, cancel queue entries, or override in-progress work. Pregnancy/labour records, prescriptions, lab requests, invoices, and `VIEW_INVENTORY` remain excluded; additional clinical or operational profiles remain explicit grants and must be audited.
