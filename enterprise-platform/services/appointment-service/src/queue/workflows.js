import { toAppointment } from '../appointments/model.js';
import { recordAudit, recordHistory } from '../audit/records.js';
import { withTransaction } from '../db/pool.js';
import { TOPICS } from '../events/event-bus.js';
import { enqueueEvent, enqueueNotification } from '../events/outbox.js';
import { buildCheckedInPayload, buildQueueCalledPayload, buildStartedPayload } from '../events/payloads.js';
import { badRequest, forbidden, notFound, validationError } from '../http/errors.js';
import { Errors, isUuid } from '../http/validate.js';
import { getScheduleConfig } from '../schedule/schedule-config.js';
import { clinicNow } from '../time.js';
import { cancelWaitingEntry, insertQueueEntry, lockDoctorDay } from './queue.js';

const UNIQUE_VIOLATION = '23505';

const appointmentNotFound = () => notFound('APPOINTMENT_NOT_FOUND', 'Appointment does not exist');
const queueEntryNotFound = () => notFound('QUEUE_ENTRY_NOT_FOUND', 'Queue entry does not exist');

/*
 * Lock order, used by every queue-changing workflow to avoid deadlocks:
 *   1. advisory lock for (doctorId, queueDate)   2. row locks (FOR UPDATE)
 */

/** Audit rows shared by check-in and walk-in (audit-and-observability.md §1). */
async function auditQueueJoin(client, { appointmentId, entry, user, isWalkIn }) {
  await recordHistory(client, { appointmentId, changeType: 'CHECKED_IN', actor: user });
  await recordAudit(client, {
    entityType: 'APPOINTMENT', entityId: appointmentId, action: 'CHECKED_IN', actor: user, details: { isWalkIn },
  });
  await recordAudit(client, {
    entityType: 'QUEUE_ENTRY', entityId: entry.queue_entry_id, action: 'QUEUE_CREATED', actor: user,
    details: { appointmentId, entryType: entry.entry_type, queueNumber: entry.queue_number, position: entry.position },
  });
}

/** PUT /api/appointments/{id}/checkin — INT-APT-03, CMP-APT-006. */
export async function checkIn(deps, appointmentId, user, token) {
  const { pool, config, patientClient, outbox, queueHub } = deps;
  if (!isUuid(appointmentId)) throw appointmentNotFound();

  const { rows: [found] } = await pool.query('SELECT * FROM appointments WHERE appointment_id = $1', [appointmentId]);
  if (!found) throw appointmentNotFound();
  // §6.3: the patient must still exist and be ACTIVE at check-in.
  await patientClient.validateActivePatient(found.patient_id, { token });

  const today = clinicNow(config.clinicTz).date;
  const { appointment, entry } = await withTransaction(pool, async (client) => {
    await lockDoctorDay(client, found.doctor_id, found.appointment_date);
    const { rows: [row] } = await client.query(
      'SELECT * FROM appointments WHERE appointment_id = $1 FOR UPDATE', [appointmentId],
    );
    if (row.status !== 'SCHEDULED') {
      throw badRequest('INVALID_STATUS_TRANSITION', `Cannot check in an appointment that is ${row.status}`);
    }
    if (row.appointment_date !== today) {
      throw badRequest('INVALID_STATUS_TRANSITION', 'Patients can only be checked in on the day of their appointment');
    }
    const { rows: [updated] } = await client.query(
      `UPDATE appointments SET status = 'CHECKED_IN' WHERE appointment_id = $1 RETURNING *`, [appointmentId],
    );
    const queueEntry = await insertQueueEntry(client, {
      appointmentId, patientId: row.patient_id, doctorId: row.doctor_id, queueDate: row.appointment_date,
      entryType: 'APPOINTMENT', createdBy: user.userId, numberScope: config.policies.queueNumberScope,
    });
    await auditQueueJoin(client, { appointmentId, entry: queueEntry, user, isWalkIn: false });
    await enqueueEvent(client, {
      topic: TOPICS.CHECKED_IN,
      payload: buildCheckedInPayload({
        appointmentId, patientId: row.patient_id, doctorId: row.doctor_id, queueEntryId: queueEntry.queue_entry_id,
      }),
      correlationId: user.correlationId,
    });
    return { appointment: toAppointment(updated), entry: queueEntry };
  });

  outbox.wake();
  queueHub.notify(appointment.doctorId, entry.queue_date, 'checked_in');

  return {
    appointmentId,
    status: 'CHECKED_IN',
    queueEntryId: entry.queue_entry_id,
    queueNumber: entry.queue_number,
    queuePosition: entry.position,
    checkedInAt: entry.checked_in_at.toISOString(),
  };
}

/** POST /api/queue/walk-in — INT-APT-07 [PROPOSED], CMP-APT-007, SPEC BR-APT-05. */
export async function addWalkIn(deps, body, user, token) {
  const { pool, config, patientClient, identityClient, outbox, queueHub } = deps;
  const e = new Errors();
  const b = body && typeof body === 'object' ? body : {};
  if (!isUuid(b.patientId)) e.add('patientId', 'must be a UUID');
  if (!isUuid(b.doctorId)) e.add('doctorId', 'must be a UUID');
  if (typeof b.appointmentType !== 'string' || !b.appointmentType.trim()) e.add('appointmentType', 'is required');
  if (e.any) throw validationError(e.list);

  const patientId = b.patientId.toLowerCase();
  const doctorId = b.doctorId.toLowerCase();
  const appointmentType = b.appointmentType.trim();

  const schedule = await getScheduleConfig(pool);
  if (!schedule.appointmentTypes.includes(appointmentType)) {
    throw validationError([{ field: 'appointmentType', message: `must be one of ${schedule.appointmentTypes.join(', ')}` }]);
  }
  // BR-APT-05: walk-ins cannot create patients — they must already exist in M1.
  await patientClient.validateActivePatient(patientId, { token });
  await identityClient.getDoctor(doctorId, { token });

  const now = clinicNow(config.clinicTz);
  const { appointment, entry } = await withTransaction(pool, async (client) => {
    await lockDoctorDay(client, doctorId, now.date);
    // Walk-ins have no booked slot, so BR-APT-01 does not apply (the unique
    // index excludes is_walk_in rows); timeSlot records the arrival time.
    const { rows: [row] } = await client.query(
      `INSERT INTO appointments
         (patient_id, doctor_id, appointment_date, time_slot, appointment_type, status, is_walk_in, booked_by)
       VALUES ($1, $2, $3, $4, $5, 'CHECKED_IN', TRUE, $6) RETURNING *`,
      [patientId, doctorId, now.date, now.time, appointmentType, user.userId],
    );
    const queueEntry = await insertQueueEntry(client, {
      appointmentId: row.appointment_id, patientId, doctorId, queueDate: now.date,
      entryType: 'WALK_IN', createdBy: user.userId, numberScope: config.policies.queueNumberScope,
    });
    await auditQueueJoin(client, { appointmentId: row.appointment_id, entry: queueEntry, user, isWalkIn: true });
    await enqueueEvent(client, {
      topic: TOPICS.CHECKED_IN,
      payload: buildCheckedInPayload({
        appointmentId: row.appointment_id, patientId, doctorId, queueEntryId: queueEntry.queue_entry_id,
      }),
      correlationId: user.correlationId,
    });
    return { appointment: toAppointment(row), entry: queueEntry };
  });

  outbox.wake();
  queueHub.notify(doctorId, now.date, 'walk_in');

  return {
    appointmentId: appointment.appointmentId,
    queueEntryId: entry.queue_entry_id,
    queueNumber: entry.queue_number,
    queuePosition: entry.position,
    isWalkIn: true,
    status: 'CHECKED_IN',
  };
}

/**
 * Queue state machine (state-machines.md §2, CONS BR-APT-03): forward only.
 * Single-step (default):  WAITING → IN_PROGRESS → COMPLETED
 * Two-step (QUEUE_TWO_STEP_CALL=true, OD-M2-06):  WAITING → CALLED → IN_PROGRESS → COMPLETED
 * WAITING → CANCELLED in both. IN_PROGRESS is the domain's IN_CONSULTATION.
 */
function allowedNextStatuses(status, twoStep) {
  switch (status) {
    case 'WAITING': return twoStep ? ['CALLED', 'CANCELLED'] : ['IN_PROGRESS', 'CANCELLED'];
    case 'CALLED': return ['IN_PROGRESS'];
    case 'IN_PROGRESS': return ['COMPLETED'];
    default: return [];
  }
}

function invalidQueueTransition(entry, target, twoStep) {
  return badRequest(
    'INVALID_STATUS_TRANSITION',
    `Queue entry is ${entry.status}; it cannot move to ${target}`,
    { currentStatus: entry.status, allowedNextStatuses: allowedNextStatuses(entry.status, twoStep) },
  );
}

/** Loads a queue entry the calling doctor owns (SPEC BR-APT-10), else 404 / 403. */
async function findOwnEntry(pool, queueEntryId, user) {
  if (!isUuid(queueEntryId)) throw queueEntryNotFound();
  const { rows: [found] } = await pool.query('SELECT * FROM queue_entries WHERE queue_entry_id = $1', [queueEntryId]);
  if (!found) throw queueEntryNotFound();
  if (found.doctor_id !== user.userId) throw forbidden('You can only call patients from your own queue');
  return found;
}

/** Patient phone + doctor name for queue.called; fetched before any lock, failures mean "no SMS". */
async function lookupForQueueCalled({ config, patientClient, identityClient }, found, token) {
  if (!config.policies.enableQueueCalledSms) return null;
  const [patient, doctor] = await Promise.all([
    patientClient.getPatient(found.patient_id, { token }).catch(() => null),
    identityClient.getDoctor(found.doctor_id, { token }).catch(() => null),
  ]);
  return { patient, doctor };
}

async function queueCalledEvent(client, { config }, entry, contact, user) {
  if (!contact) return;
  await enqueueNotification(client, {
    topic: TOPICS.QUEUE_CALLED,
    payload: buildQueueCalledPayload({
      queueEntryId: entry.queue_entry_id, appointmentId: entry.appointment_id, patientId: entry.patient_id,
      queueNumber: entry.queue_number, patient: contact.patient, doctor: contact.doctor, clinic: config.clinic,
    }),
    correlationId: user.correlationId,
  });
}

/**
 * Moves a locked entry into consultation: SPEC BR-APT-04 (one IN_PROGRESS per doctor),
 * entry + appointment → IN_PROGRESS, audit, appointment.started for the Clinical Service.
 */
async function beginConsultation(client, entry, user) {
  const { rows: busy } = await client.query(
    `SELECT 1 FROM queue_entries WHERE doctor_id = $1 AND queue_date = $2 AND status = 'IN_PROGRESS'`,
    [entry.doctor_id, entry.queue_date],
  );
  if (busy.length) throw anotherInProgress();

  const { rows: [started] } = await client.query(
    `UPDATE queue_entries
        SET status = 'IN_PROGRESS', called_at = COALESCE(called_at, NOW()), consultation_started_at = NOW()
      WHERE queue_entry_id = $1 RETURNING *`,
    [entry.queue_entry_id],
  );
  await client.query(`UPDATE appointments SET status = 'IN_PROGRESS' WHERE appointment_id = $1`, [entry.appointment_id]);
  await recordAudit(client, {
    entityType: 'QUEUE_ENTRY', entityId: entry.queue_entry_id, action: 'QUEUE_STARTED', actor: user,
    details: { appointmentId: entry.appointment_id, queueNumber: entry.queue_number },
  });
  await enqueueEvent(client, {
    topic: TOPICS.STARTED,
    payload: buildStartedPayload({
      appointmentId: started.appointment_id, patientId: started.patient_id, doctorId: started.doctor_id,
      queueEntryId: started.queue_entry_id, calledAt: started.called_at.toISOString(),
    }),
    correlationId: user.correlationId,
  });
  return started;
}

/** Runs a queue transition, mapping the BR-APT-04 unique-index backstop to ANOTHER_IN_PROGRESS. */
async function inQueueTransaction(pool, found, fn) {
  try {
    return await withTransaction(pool, async (client) => {
      await lockDoctorDay(client, found.doctor_id, found.queue_date);
      const { rows: [entry] } = await client.query(
        'SELECT * FROM queue_entries WHERE queue_entry_id = $1 FOR UPDATE', [found.queue_entry_id],
      );
      return fn(client, entry);
    });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw anotherInProgress();
    throw err;
  }
}

/**
 * PUT /api/queue/{queueEntryId}/call — INT-APT-08 [PROPOSED], CMP-APT-009, SPEC BR-APT-04.
 * Single-step (default): WAITING → IN_PROGRESS, consultation starts now.
 * Two-step (QUEUE_TWO_STEP_CALL): WAITING → CALLED; PUT .../start begins the consultation.
 * queue.called is queued when ENABLE_QUEUE_CALLED_SMS=true and the patient has a phone.
 */
export async function callPatient(deps, queueEntryId, user, token) {
  const { pool, config, outbox, queueHub } = deps;
  const twoStep = config.policies.queueTwoStepCall;
  const found = await findOwnEntry(pool, queueEntryId, user);
  const contact = await lookupForQueueCalled(deps, found, token);

  const entry = await inQueueTransaction(pool, found, async (client, locked) => {
    if (locked.status !== 'WAITING') throw invalidQueueTransition(locked, twoStep ? 'CALLED' : 'IN_PROGRESS', twoStep);
    let updated;
    if (twoStep) {
      ({ rows: [updated] } = await client.query(
        `UPDATE queue_entries SET status = 'CALLED', called_at = NOW() WHERE queue_entry_id = $1 RETURNING *`,
        [queueEntryId],
      ));
      await recordAudit(client, {
        entityType: 'QUEUE_ENTRY', entityId: queueEntryId, action: 'QUEUE_CALLED', actor: user,
        details: { appointmentId: locked.appointment_id, queueNumber: locked.queue_number },
      });
    } else {
      updated = await beginConsultation(client, locked, user);
    }
    await queueCalledEvent(client, deps, updated, contact, user);
    return updated;
  });

  outbox.wake();
  queueHub.notify(entry.doctor_id, entry.queue_date, 'called');
  return {
    queueEntryId, status: entry.status, appointmentId: entry.appointment_id, patientId: entry.patient_id,
    calledAt: entry.called_at.toISOString(),
  };
}

/**
 * PUT /api/queue/{queueEntryId}/start — two-step flow only (QUEUE_TWO_STEP_CALL=true, OD-M2-06).
 * CALLED → IN_PROGRESS for the doctor's own queue, with the same BR-APT-04 guard as call-next.
 */
export async function startConsultation(deps, queueEntryId, user) {
  const { pool, config, outbox, queueHub } = deps;
  if (!config.policies.queueTwoStepCall) {
    throw notFound('NOT_FOUND', 'The two-step call flow is not enabled (QUEUE_TWO_STEP_CALL=false); use PUT /queue/{id}/call');
  }
  const found = await findOwnEntry(pool, queueEntryId, user);
  const started = await inQueueTransaction(pool, found, async (client, locked) => {
    if (locked.status !== 'CALLED') throw invalidQueueTransition(locked, 'IN_PROGRESS', true);
    return beginConsultation(client, locked, user);
  });

  outbox.wake();
  queueHub.notify(started.doctor_id, started.queue_date, 'started');
  return {
    queueEntryId, status: 'IN_PROGRESS', appointmentId: started.appointment_id, patientId: started.patient_id,
    calledAt: started.called_at.toISOString(), consultationStartedAt: started.consultation_started_at.toISOString(),
  };
}

/**
 * PUT /api/queue/{queueEntryId}/cancel — CMP-APT-010 (FRS FR-APT-09), SPEC BR-APT-09.
 * Only WAITING entries can be cancelled. The entry leaves the live queue but stays in
 * the day's history; everyone behind it moves forward one place.
 * The linked appointment is NOT changed: what should happen to it is an open
 * decision (see docs/06-decisions/open-decisions.md, "queue cancel → appointment").
 */
export async function cancelQueueEntry(deps, queueEntryId, user) {
  const { pool, queueHub } = deps;
  if (!isUuid(queueEntryId)) throw queueEntryNotFound();

  const { rows: [found] } = await pool.query('SELECT * FROM queue_entries WHERE queue_entry_id = $1', [queueEntryId]);
  if (!found) throw queueEntryNotFound();

  const cancelled = await withTransaction(pool, async (client) => {
    await lockDoctorDay(client, found.doctor_id, found.queue_date);
    const { rows: [entry] } = await client.query(
      'SELECT * FROM queue_entries WHERE queue_entry_id = $1 FOR UPDATE', [queueEntryId],
    );
    if (entry.status !== 'WAITING') {
      throw badRequest('INVALID_STATUS_TRANSITION', `Only WAITING queue entries can be cancelled (this one is ${entry.status})`);
    }
    const row = await cancelWaitingEntry(client, entry);
    await recordAudit(client, {
      entityType: 'QUEUE_ENTRY', entityId: queueEntryId, action: 'QUEUE_CANCELLED', actor: user,
      details: { appointmentId: entry.appointment_id, queueNumber: entry.queue_number, position: entry.position },
    });
    return row;
  });

  queueHub.notify(cancelled.doctor_id, cancelled.queue_date, 'cancelled');
  return {
    queueEntryId,
    status: 'CANCELLED',
    appointmentId: cancelled.appointment_id,
    queueNumber: cancelled.queue_number,
    cancelledAt: cancelled.updated_at.toISOString(),
  };
}

function anotherInProgress() {
  return badRequest('ANOTHER_IN_PROGRESS', 'Doctor already has another patient IN_PROGRESS — complete that encounter first');
}
