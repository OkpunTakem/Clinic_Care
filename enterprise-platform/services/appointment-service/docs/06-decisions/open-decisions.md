# Open Decisions & Proposed Items Register — Module M2

**CRITICAL INSTRUCTION FOR IMPLEMENTING AGENTS:**  
Do **not** invent business policy for unresolved `[BLOCKED]` or `OD-*` decisions. Use the configurable defaults listed below where safe, keep blocked integrations behind adapters/flags, and surface this register for Product Owner / Medical Director / Technical Lead sign-off.

---

## 1. Program-Level Open Decisions (`CC-M2-SPEC-v1.0` §10)

| ID | Decision | Impact on M2 | Owner | Priority | Agent Handling Until Resolved |
|---|---|---|---|---|---|
| **OD-01** | Patient ID format & check-digit algorithm | Affects patient lookup, barcode scan at check-in, and displayed `clinicId`. | PO (Dr. Ngwa) | **CRITICAL** | Store internal `UUID` in `patientId` (`CONS §9.1` convention); keep UI search/display string-agnostic. |
| **OD-05** | SMS provider selection & integration | Blocks live `TC-NOT-APT-01..04` and `FR-NOT-01` E2E verification. | PO / Procurement | **HIGH** | Do not send SMS before provider/content/consent approval; Notification records accepted triggers with delivery disabled. Keep live SMS tests `[BLOCKED: OD-05]`. |
| **OD-08** | Async broker selection and unsupported consumer contracts | Determines future transport for `appointment.*` / `encounter.finalised`. | Technical Lead | **MEDIUM** | **Approved interim behavior:** use HTTP from the outbox for topics with an approved consumer; defer broker selection. Unsupported topics remain `UNROUTED`; no Clinical or Reporting payload mapping is invented. |
| **OD-09** | Session timeout duration | Doctor tablet session lifespan between consults. | PO / Security | **LOW** | Make configurable in Identity/frontend; handle 401 expiry gracefully without data loss. |

---

## 2. Module M2 Consolidated Open Decisions (`CC-M2-CONS-v1.1` §13)

| ID | Topic | Source Conflict / Gap | Owner | Priority | Safe Default Until Approved |
|---|---|---|---|---|---|
| **OD-M2-01** | Appointment duplicate policy | `FRS` warns on same-patient/same-date; `SRS` hard-rejects same-doctor conflict. | PO / Medical Director | High | Reject same-doctor slot (`SPEC BR-APT-01`); emit overrideable warning for same-patient/same-date (`DUPLICATE_SAME_DAY_MODE=WARN`). |
| **OD-M2-02** | Doctor overlap definition | Exact slot vs time overlap vs buffer time. | Medical Director / Lead | High | Enforce exact `appointmentDate + timeSlot` uniqueness (`uq_appointments_doctor_slot_active`). |
| **OD-M2-03** | Queue number scope | `FRS`: clinic/day reset; `SRS`: per-doctor queue; `BR-APT-02`: per-department. | PO / Nursing Supervisor | High | Scope daily sequence `PER_DOCTOR` (`QUEUE_NUMBER_SCOPE=PER_DOCTOR`), configurable via strategy. |
| **OD-M2-04** | One queue entry per patient/day/dept | `FRS BR-APT-02` `[PROPOSED]`. | PO / Nursing Supervisor | High | Do **not** hard-block multi-doctor visits until approved. |
| **OD-M2-05** | Walk-in data model | Minimal `Appointment (isWalkIn=true)` + `QueueEntry` (`SPEC`) vs `QueueEntry`-only (`FRS`). | Architect / PO | High | Create minimal `Appointment (isWalkIn=true, status=CHECKED_IN)` + `QueueEntry` (`SPEC` baseline), behind `WALKIN_CREATE_APPOINTMENT`. |
| **OD-M2-06** | Appointment ↔ Queue status mapping | `SPEC`: `WAITING -> IN_PROGRESS -> COMPLETED`; `CONS`: `WAITING -> CALLED -> IN_CONSULTATION -> COMPLETED`. | Medical Director / Architect | High | Support `CALLED` in schema enum; default single-step `WAITING -> IN_PROGRESS` unless `QUEUE_TWO_STEP_CALL=true`. |
| **OD-M2-07** | Cancellation reason format | `SPEC` enum reason code vs `CONS` `string(500)` free text. | PO / Nursing Supervisor | Medium | Accept enum code (`PATIENT_REQUEST`, `DOCTOR_UNAVAILABLE`, `NO_SHOW_LATE`, `RESCHEDULED`, `OTHER`) + optional note (`reason` field). |
| **OD-M2-08** | Offline queue writes | `FRS UC-APT-02` offline local numbering vs `SRS §7.1` read-only offline queue cache. | PO / Architect | **Critical** | Enforce **SRS read-only queue cache** (`OFFLINE_QUEUE_WRITES_ENABLED=false`). Do not enable offline queue numbering without explicit PO approval. |
| **OD-M2-09** | SMS trigger scope | Booking/modify/cancel (`SRS`) vs +24h reminder + `queue.called` (`FRS`). | PO | High | Emit booking/reschedule/cancel + 24h reminder events; toggle `queue.called` via `ENABLE_QUEUE_CALLED_SMS`. |
| **OD-M2-10** | SMS content privacy | `FR-NOT-01` includes patient/doctor names vs `SRS-SEC-13` logistics only. | Medical Director / Privacy | High | Never include clinical info (`reason`/notes); keep patient/doctor name fields isolated in Notification template config. |
| **OD-M2-11** | SMS provider & retry policy | Depends on `OD-05`. | PO / IT Admin | High | Owned by Notification Service (`M10`); `appointment-svc` logs & never fails bookings on SMS error. |
| **OD-M2-12** | No-show grace period | Immediate after slot passes vs configurable grace window. | Medical Director / Nursing | Medium | Default `NOSHOW_GRACE_MINUTES=0` (configurable env var). |
| **OD-M2-13** | Wait-time estimate formula | No formula locked in `CONS`; `SPEC` uses `avg(calledAt - checkedInAt) * position`. | Nursing Supervisor / PO | Medium | Implement `SPEC` formula with `slotDurationMin * position` fallback when daily sample is empty. |
| **OD-M2-15** | Schedule policy extensions | Recurrence, partial-day closures, per-doctor schedules, timezone. | Admin / Medical Director | Medium | v1.0 clinic-wide singleton (`Africa/Douala`); `data-model.md` §5 documents normalized extension tables. |
| **OD-M2-17** | AppointmentHistory vs audit log | Dedicated `AppointmentHistory` table vs central audit log only. | Architect / PO | Medium | Implement both `appointment_history` (for reschedule UX) and `audit_logs` (immutable compliance). |

---

## 3. `[PROPOSED]` Items Requiring PO Sign-Off (`CC-M2-SPEC-v1.0` §10.1)

1. **`SRS-SEC-04`:** Doctor cross-patient restriction (confirm whether emergency cross-queue access override with mandatory audit reason is needed).
2. **`INT-APT-05`:** `PUT /api/appointments/{id}/cancel` endpoint and reason-code catalogue.
3. **`INT-APT-06`:** `PUT /api/appointments/{id}/no-show` endpoint and past-time check rule.
4. **`SPEC BR-APT-04`:** Strictly one `IN_PROGRESS` queue entry per doctor at a time (confirm no "pre-call" exception needed).
5. **`INT-APT-07` – `INT-APT-10`:** Walk-in, call-next, and schedule-config endpoint contracts marked `[PROPOSED]` in `SPEC §4`.

---

## 4. Implementation Questions Raised During the Build (need PO / Architect answer; no ID assigned yet)

| Topic | Question | Interim behaviour (safe default) |
|---|---|---|
| Nurse queue cancel → linked appointment | When a Nurse cancels a `WAITING` queue entry (CMP-APT-010), what happens to its appointment (stays `CHECKED_IN`, becomes `CANCELLED` with a reason, or returns to `SCHEDULED`)? A `CHECKED_IN` appointment keeps its slot reserved and cannot be checked in again. | Appointment left unchanged; it can still be cancelled via `PUT /api/appointments/{id}/cancel`. |
| Reschedule scope | May a `CHECKED_IN` appointment be rescheduled (workflows.md §2), and may the doctor change? | Only `SCHEDULED`; same doctor. |
| Outbox retention | How long must `PUBLISHED` outbox rows and `processed_events` be kept? No approved retention period exists. | Kept indefinitely; no purge job. |
| Outgoing event authentication | How should appointment-svc authenticate itself to sibling `/internal/events` endpoints (shared token, mTLS `SRS-INT-12`)? | HTTP outbox sends `X-Internal-Token` and service name; mTLS remains a separate deployment decision. |
| Reminder payload staleness | The 24h reminder is built at booking time, so a patient name/phone changed in M1 afterwards is not picked up. Should the Notification Service re-read contact details, or should appointment-svc look them up at send time (needs a service credential)? | Booking-time snapshot. |
| Cancelling a CALLED patient | With `QUEUE_TWO_STEP_CALL`, what happens when a called patient leaves before consultation (`CALLED → CANCELLED`)? | Refused; no Admin override is permitted. The entry must be handled through the approved consultation progression or a separately approved workflow (`OD-M2-06` / `OD-M2-18`). |

## 5. Approved Decisions

| ID | Approved outcome (2026-12-12) | Implementation note |
|---|---|---|
| **OD-M2-14** | Shared queue names are `FirstName L.` and queue responses never expose `reason`. Cashier calendar shows only date, time, appointment type, and status; no patient, doctor, or appointment identifiers, walk-in flag, or reason. | Cashier projection is enforced server-side and does not request Patient Service details. |
| **OD-M2-16** | Authenticated SSE targets queue updates within 2 seconds; explicit manual refresh remains available when streaming is unavailable. | The current in-process hub is single-instance; multi-replica delivery requires a shared channel. |
| **OD-M2-18** | Admin calendar access remains excluded. Admin may view any queue and retain check-in/walk-in actions, but cannot call/start, cancel queue entries, or override in-progress work. Doctor alone calls/starts; Nurse may view, check in, add walk-ins, and cancel waiting entries. | Identity migration 019 grants only the approved Admin action codes and respects explicit denials. |
| **OD-M2-19** | Admin cannot cancel a checked-in appointment when doing so would also cancel its linked `WAITING` queue entry. The request is denied before either record changes; Admin may still cancel a scheduled appointment. | Approved 2026-12-12. Nurse cancellation behavior is unchanged; the check-in/queue cancellation stays atomic for authorized Nurses. |
