# Security & Privacy — Module M2

Consolidated from `CC-M2-SPEC-v1.0` §1.4, §7, §8.3 and `CC-M2-CONS-v1.1` §2, §6.2, §6.3, §13.

---

## 1. Authentication & Authorization (`NFR-SEC-01/02`, `SRS-SEC-03`)

- **Stateless JWT Auth:** Every API and WebSocket/SSE request requires a valid `Authorization: Bearer <token>` verified via Identity Service public key / shared secret. Unauthenticated requests return `401 Unauthorized`.
- **Server-Side RBAC Enforcement:** Never rely on frontend button hiding alone. Enforce role checks on every controller/endpoint:
  - `POST /api/appointments`, `PUT /api/appointments/{id}/reschedule`, `PUT /api/appointments/{id}/cancel`, `PUT /api/appointments/{id}/no-show`, `PUT /api/appointments/{id}/checkin`, `POST /api/queue/walk-in` → `Nurse`, `Admin` (approved Admin check-in/walk-in exception).
  - `GET /api/queue`, `GET /api/queue/stream` → `Nurse`, `Admin`, `Doctor` (**strictly own queue only**: if `role == Doctor` and requested `doctorId != jwt.userId`, return `403 FORBIDDEN` per `SPEC BR-APT-10`).
  - `PUT /api/queue/{id}/call` and `/start` → `Doctor` owning the queue only.
  - `PUT /api/queue/{id}/cancel` → `Nurse` for waiting entries only; Admin has no queue-cancellation or in-progress override. Admin appointment cancellation is rejected before writes when it would cancel a linked waiting queue entry (approved `OD-M2-19`).
  - `GET /api/appointments` → `Nurse`, `Doctor` *(own only)*, `Cashier` *(view-only; date, time, appointment type, and status only)*. Admin calendar reads are excluded.
  - `GET /api/schedule-config` → All authenticated users; `PUT /api/schedule-config` → `Admin` only.

---

## Signed permission veto

After JWT signature verification, middleware requires an action to be present in the signed `permissions` array when that optional claim exists, and denies an action with `403` when its code is in `deniedPermissions`; both vetoes run before the existing role matrix. Tokens without `permissions` retain role-based behavior, and tokens without `deniedPermissions` use an empty deny list. The role matrix and Doctor ownership checks are unchanged.

Action codes are the existing `PERMISSIONS` keys: `BOOK_APPOINTMENT`, `MODIFY_APPOINTMENT`, `VIEW_APPOINTMENT_HISTORY`, `CANCEL_APPOINTMENT`, `CHECK_IN`, `VIEW_QUEUE`, `CALL_NEXT`, `MARK_NO_SHOW`, `ADD_WALK_IN`, `CANCEL_QUEUE_ENTRY`, `CONFIGURE_SCHEDULE`, `VIEW_CALENDAR`, and `READ_SCHEDULE_CONFIG`.

Queue SSE subscriptions require a verified access token with an `exp` claim and are closed at that expiry. Permission changes therefore take effect on a stream no later than the token expires; the default Identity access-token lifetime is 15 minutes.

## 2. Cross-Patient Doctor Restriction (`SRS-SEC-04 [PROPOSED]`)

- A Doctor can only view appointments and queue entries belonging to their own `doctorId` (or encounters they own in M3).
- Cross-doctor `GET /api/queue?doctorId=<other>` must return `403 FORBIDDEN` (`TC-APT-017`).
- **Pending Decision:** Whether an emergency cross-doctor override with mandatory audit reason is needed (`SPEC §10.1`). Do not implement an unauthenticated bypass.

---

## 3. Data Minimization & Privacy Controls (`SRS-SEC-05/12/13`, `SPEC BR-APT-08`)

1. **Shared Queue Display Truncation (`CMP-APT-008`, `TC-APT-007`, `OD-M2-14`):**
   - On `GET /api/queue` and shared tablet/waiting-room screens, truncate patient names to **`FirstName L.`** (e.g., `"Ngwa Miracleanne Fomunyam"` → `"Ngwa M."`).
   - Never expose `reason` in queue list responses or Cashier calendar views. Cashier calendar responses contain only `appointmentDate`, `timeSlot`, `appointmentType`, and `status`; do not fetch or return patient/doctor/appointment identifiers or walk-in flags for Cashier.
2. **SMS Payload Privacy (`SRS-SEC-13`, `SPEC BR-APT-08`, `OD-M2-10`):**
   - Strictly prohibit clinical information (`reason`, diagnoses, notes, medications) in SMS payloads.
   - Allow-listed logistics fields only (`appointmentDate`, `timeSlot`, clinic name/phone, and — pending `OD-M2-10` sign-off — `patientName` and `doctorName`).
3. **No PII/PHI in Errors or Logs (`SRS-SEC-05/12`, `SRS-ERR-01`):**
   - Error responses and application logs must reference `appointmentId` / `queueEntryId` / `patientId` UUIDs and `requestId` — never patient names, phone numbers, visit reasons, or raw SQL queries.
4. **Transport & Local Storage Encryption:**
   - Enforce HTTPS TLS 1.2+ on clinic LAN (`CONS §6.2`).
   - Android offline appointment cache (`SRS-INT-31`) must use **encrypted SQLite** (`CONS §14` SRS §7 reference).
   - Session timeout for Doctor tablets (`OD-09`) must be configurable in Identity/frontend settings without losing unsaved UI navigation cleanly.
