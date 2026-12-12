# REST & Real-Time API Specification — `appointment-svc`

> **Live contract:** [`openapi/openapi.yaml`](../../openapi/openapi.yaml) is the canonical contract (OpenAPI 3.0.3). With the service running, open **http://localhost:3001/docs** for Swagger UI (use **Authorize** with an Identity Service JWT, then **Try it out**) or fetch `/docs/openapi.json`. `test/openapi.test.js` fails if a route is added without documenting it, or documented without existing.
>
> **Example workflow without a frontend:** create/find a patient (M1) and a doctor user (Identity) → `POST /api/appointments` → on the day `PUT /api/appointments/{id}/checkin` → doctor `PUT /api/queue/{queueEntryId}/call` → Clinical Service `POST /internal/events` (`encounter.finalised`, header `X-Internal-Token`).
>
> **Known contract gaps:** most operations are `[PROPOSED]` (`x-decision-status`); response bodies are not yet validated against the schema at runtime; health endpoints are public pending an approved health policy.

**Base URL:** `/api/v1` (or `/api` depending on API Gateway prefix — align with monorepo gateway in Step 0; note `CC-M2-SPEC-v1.0` states Base URL `/api/v1` while endpoint headers omit `/v1`).  
**Authentication:** All external endpoints require `Authorization: Bearer <JWT>`.  
For each action, a present signed JWT `permissions` array must include its action code; `deniedPermissions` may veto it. Both checks run before the existing role matrix, while tokens without `permissions` retain role-based access.

**Correlation:** Accept/propagate `X-Correlation-ID` (`SRS-INT-24`).

---

## 1. Standard Response Envelope (`SPEC §4`, `SRS-INT-11`)

### Success Envelope
```json
{
  "status": "success",
  "data": {},
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-04T08:00:00Z"
  }
}
```

### Error Envelope
```json
{
  "status": "error",
  "error": {
    "code": "SLOT_UNAVAILABLE",
    "message": "Doctor has an existing appointment at this time slot"
  },
  "data": null,
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-04T08:00:00Z"
  }
}
```
*(Never include SQL traces, stack traces, or PII/PHI in error messages.)*

---

## 2. Core Endpoints (`INT-APT-01` – `INT-APT-10`)

### `INT-APT-01` — Book Appointment
- **Method & Path:** `POST /api/appointments`
- **Auth:** `Nurse`, `Admin`
- **Request Body:**
  ```json
  {
    "patientId": "uuid",
    "doctorId": "uuid",
    "appointmentDate": "YYYY-MM-DD",
    "timeSlot": "HH:MM",
    "appointmentType": "OPD",
    "reason": "Optional visit reason (max 500 chars)"
  }
  ```
- **201 Created:**
  ```json
  {
    "status": "success",
    "data": {
      "appointmentId": "uuid",
      "status": "SCHEDULED",
      "createdAt": "ISO8601"
    },
    "meta": { "requestId": "uuid", "timestamp": "ISO8601" }
  }
  ```
- **Errors:** `400 INVALID_SLOT`, `400 SLOT_UNAVAILABLE`, `400 BLOCKED_DATE`, `404 PATIENT_NOT_FOUND`, `404 DOCTOR_NOT_FOUND`, `403 FORBIDDEN`. *(If `OD-M2-01` uses an overrideable same-patient/date warning, support optional `"confirmDuplicate": true` or warning metadata.)*

---

### `INT-APT-02` — Get Daily Schedule / Calendar
- **Method & Path:** `GET /api/appointments`
- **Auth:** `Doctor` *(own schedule auto-filled)*, `Nurse`, `Cashier` *(operational fields only; Admin calendar access excluded per approved `OD-M2-18`)*
- **Query Params:**
  - `doctorId` (`UUID`, required for Nurse/Cashier unless Nurse supplies `patientId`; auto-filled from JWT for Doctor)
  - `patientId` (`UUID`, Nurse-only check-in lookup filter; may be supplied instead of `doctorId`)
  - `date` (`YYYY-MM-DD`, required for day view)
  - `from` & `to` (`YYYY-MM-DD`, conditional for week/month views; **max range: 31 days**)
  - `status` (optional comma-separated statuses)
- **200 OK — Doctor/Nurse projection** (Cashier receives the separate minimal projection described below):
  ```json
  {
    "status": "success",
    "data": [
      {
        "appointmentId": "uuid",
        "patientId": "uuid",
        "patientName": "string",
        "doctorId": "uuid",
        "appointmentDate": "YYYY-MM-DD",
        "timeSlot": "HH:MM",
        "appointmentType": "OPD",
        "status": "SCHEDULED",
        "isWalkIn": false,
        "reason": "string|null"
      }
    ],
    "meta": { "requestId": "uuid", "timestamp": "ISO8601" }
  }
  ```
  *(Cashier receives only appointment date, time, type, and status; patient/doctor/appointment identifiers, walk-in flag, and reason are not returned. Patient Service is not queried for Cashier.)*

---

### `INT-APT-03` — Check In Scheduled Patient
- **Method & Path:** `PUT /api/appointments/{id}/checkin`
- **Auth:** `Nurse`, *(and `Admin` per SPEC)*
- **Request Body:** `{}`
- **200 OK:**
  ```json
  {
    "status": "success",
    "data": {
      "appointmentId": "uuid",
      "status": "CHECKED_IN",
      "queueEntryId": "uuid",
      "queueNumber": 3,
      "queuePosition": 3,
      "checkedInAt": "ISO8601"
    },
    "meta": { "requestId": "uuid", "timestamp": "ISO8601" }
  }
  ```
- **Errors:** `400 INVALID_STATUS_TRANSITION`, `404 APPOINTMENT_NOT_FOUND`, `403 FORBIDDEN`.

---

### `INT-APT-04` — Get Doctor Live Queue
- **Method & Path:** `GET /api/queue`
- **Auth:** `Doctor` *(own queue only — `403 FORBIDDEN` if querying another `doctorId` per `BR-APT-10`)*, `Nurse`, `Admin` *(any doctor; approved queue-view exception)*
- **Query Params:** `doctorId` (`UUID`, required for Nurse/Admin; auto-filled for Doctor), `date` (`YYYY-MM-DD`, defaults to today)
- **200 OK:**
  ```json
  {
    "status": "success",
    "data": [
      {
        "queueEntryId": "uuid",
        "queueNumber": 1,
        "position": 1,
        "patientDisplay": "Jean M.",
        "appointmentType": "OPD",
        "entryType": "APPOINTMENT",
        "status": "WAITING",
        "checkedInAt": "ISO8601",
        "estimatedWaitMinutes": 15
      }
    ],
    "meta": { "requestId": "uuid", "timestamp": "ISO8601" }
  }
  ```

---

### `INT-APT-05 [PROPOSED]` — Cancel Appointment
- **Method & Path:** `PUT /api/appointments/{id}/cancel`
- **Auth:** `Nurse`, `Admin`
- **Request Body:**
  ```json
  {
    "cancellationReason": "PATIENT_REQUEST | DOCTOR_UNAVAILABLE | NO_SHOW_LATE | RESCHEDULED | OTHER"
  }
  ```
- **200 OK:** `{ appointmentId, status: "CANCELLED", cancellationReason, cancelledAt }`
- **Errors:** `400 MISSING_REASON`, `400 INVALID_STATUS_TRANSITION` (if `IN_PROGRESS` or terminal), `404 APPOINTMENT_NOT_FOUND`.

---

### `INT-APT-06 [PROPOSED]` — Record No-Show
- **Method & Path:** `PUT /api/appointments/{id}/no-show`
- **Auth:** `Nurse`, `Admin`
- **Request Body:** `{}`
- **200 OK:** `{ appointmentId, status: "NO_SHOW", recordedAt }`
- **Errors:** `400 INVALID_STATUS_TRANSITION` (must be `SCHEDULED`), `400 APPOINTMENT_IN_FUTURE`, `404 APPOINTMENT_NOT_FOUND`.

---

### `INT-APT-07 [PROPOSED]` — Add Walk-In to Queue
- **Method & Path:** `POST /api/queue/walk-in` *(FRS alternative: `POST /queue`)*
- **Auth:** `Nurse`, *(and `Admin` per SPEC)*
- **Request Body:** `{ "patientId": "uuid", "doctorId": "uuid", "appointmentType": "OPD" }`
- **201 Created:** `{ appointmentId, queueEntryId, queueNumber, queuePosition, isWalkIn: true, status: "CHECKED_IN" }`
- **Errors:** `404 PATIENT_NOT_FOUND`, `404 DOCTOR_NOT_FOUND`, `400 INVALID_SLOT` (invalid type).

---

### `INT-APT-08 [PROPOSED]` — Call Next / Update Queue Status
- **Method & Path:** `PUT /api/queue/{queueEntryId}/call` *(FRS also proposes `PATCH /queue/{id}/status` for general transitions)*
- **Auth:** `Doctor` *(must own queue; Nurse and Admin cannot progress the queue per approved `OD-M2-18`)*
- **Request Body:** `{}`
- **200 OK:** `{ queueEntryId, status: "IN_PROGRESS", appointmentId, patientId, calledAt }`
- **Errors:** `400 INVALID_STATUS_TRANSITION` (not `WAITING`), `400 ANOTHER_IN_PROGRESS`, `403 FORBIDDEN`, `404 QUEUE_ENTRY_NOT_FOUND`.

---

### `INT-APT-09 [PROPOSED]` & `INT-APT-10 [PROPOSED]` — Schedule Configuration
- **`GET /api/schedule-config`** — Auth: All authenticated users.
- **`PUT /api/schedule-config`** — Auth: `Admin` only.
  ```json
  {
    "workingDays": ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
    "startTime": "08:00",
    "endTime": "17:00",
    "slotDurationMin": 15,
    "breakPeriods": [{ "from": "13:00", "to": "14:00" }],
    "appointmentTypes": ["OPD", "ANC", "Emergency", "Follow-Up", "Procedure"],
    "blockedDates": ["2027-01-01", "2027-04-18"]
  }
  ```

---

### Implemented response additions
- `INT-APT-01` booking and reschedule accept optional `confirmDuplicate: boolean` (CMP-APT-002, `DUPLICATE_SAME_DAY_MODE`); without it a same-day duplicate returns `409 DUPLICATE_PATIENT_APPOINTMENT`.
- `INT-APT-08` returns `status: "CALLED"` instead of `"IN_PROGRESS"` when `QUEUE_TWO_STEP_CALL=true`. `INVALID_STATUS_TRANSITION` on queue moves carries `details: { currentStatus, allowedNextStatuses }`.
- Cancelling an appointment whose queue entry is `CALLED` returns `400 INVALID_STATUS_TRANSITION` (open under `OD-M2-06`).
- `INT-APT-03` check-in and `INT-APT-07` walk-in responses also return `queueNumber` (immutable daily ticket); `INT-APT-04` queue rows return `queueNumber` alongside the resequenced `position`.

## 3. Additional Endpoints Needed for `CC-M2-CONS-v1.1` (Confirm OpenAPI Spec)

Because `CC-M2-CONS-v1.1` §10.1 notes that reschedule, queue cancellation, and history paths were not fully specified in `INT-APT-01..04`, implement these clean REST additions for PO/OpenAPI approval:

| Feature | Suggested Route | Auth | Purpose |
|---|---|---|---|
| **Reschedule (`CMP-APT-003`)** | `PUT /api/appointments/{id}/reschedule` | `Nurse`, `Admin` | Validates new date/slot, writes `AppointmentHistory`, emits reschedule event |
| **Appointment History (`CMP-APT-003`)** | `GET /api/appointments/{id}/history` | `Nurse`, `Admin`, `Doctor` *(own)* | Returns `AppointmentHistory` audit entries |
| **Cancel Queue Entry (`CMP-APT-010`)** | `PUT /api/queue/{queueEntryId}/cancel` | `Nurse` | Cancels `WAITING` entry, retains in daily history, resequences remaining queue |
| **Real-Time Stream (`CMP-APT-008`)** | `GET /api/queue/stream?doctorId={id}` (SSE) | `Doctor` *(own)*, `Nurse`, `Admin` | Sends `ready` after subscribing and `queue.updated` on changes; clients re-fetch on both and retain manual refresh. Closes at verified JWT expiry. Current hub is process-local. |
| **Internal Encounter Hook (`OD-08`)** | `POST /internal/events/encounter-finalised` | Internal service | Prototype HTTP webhook equivalent of `encounter.finalised` |

### Implemented (`[PROPOSED]` until PO/OpenAPI approval)

**`PUT /api/appointments/{id}/reschedule`** — Nurse, Admin. Only `SCHEDULED` appointments; same doctor (CMP-APT-003 covers date/time only).
- Body: `{ "appointmentDate": "YYYY-MM-DD", "timeSlot": "HH:MM", "reason": "optional, ≤ 500 chars" }`
- 200: `{ appointmentId, status, appointmentDate, timeSlot, previousAppointmentDate, previousTimeSlot, rescheduledAt }`
- Errors: `400 VALIDATION_ERROR` (incl. unchanged slot), `400 BLOCKED_DATE`, `400 INVALID_SLOT`, `400 SLOT_UNAVAILABLE`, `400 INVALID_STATUS_TRANSITION`, `403 FORBIDDEN`, `404 APPOINTMENT_NOT_FOUND`, `404 PATIENT_NOT_FOUND`, `404 DOCTOR_NOT_FOUND`.
- Side effects: `appointment_history` RESCHEDULED row, audit `RESCHEDULED`, event `appointment.rescheduled` (skipped if no patient phone).

**`GET /api/appointments/{id}/history`** — Nurse, Admin, Doctor (own appointments only, else `403`).
- 200: array, oldest first, of `{ historyId, changeType, oldAppointmentDate, oldTimeSlot, newAppointmentDate, newTimeSlot, reason, changedBy, changedAt }`.

**`PUT /api/queue/{queueEntryId}/cancel`** — Nurse only, waiting entries only; Admin cannot cancel queue entries or override in-progress work.
- Only `WAITING` entries; remaining entries move forward one `position`; `queueNumber` never changes or gets reused. The linked appointment is not changed (open decision — see `06-decisions/open-decisions.md` §4).
- 200: `{ queueEntryId, status: "CANCELLED", appointmentId, queueNumber, cancelledAt }`
- Errors: `400 INVALID_STATUS_TRANSITION`, `403 FORBIDDEN`, `404 QUEUE_ENTRY_NOT_FOUND`.

**`PUT /api/queue/{queueEntryId}/start`** — Doctor (own queue). Two-step flow only; `404 NOT_FOUND` when `QUEUE_TWO_STEP_CALL=false`.
- `CALLED → IN_PROGRESS`; same `ANOTHER_IN_PROGRESS` guard as call-next; emits `appointment.started`.
- 200: `{ queueEntryId, status: "IN_PROGRESS", appointmentId, patientId, calledAt, consultationStartedAt }`
- Errors: `400 INVALID_STATUS_TRANSITION`, `400 ANOTHER_IN_PROGRESS`, `403 FORBIDDEN`, `404 QUEUE_ENTRY_NOT_FOUND`.

Public paths through the API Gateway are `/api/v1/...`; the gateway rewrites them to the service's `/api/...`.
