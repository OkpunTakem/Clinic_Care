import { SYSTEM_ROLE, recordAudit, recordHistory } from '../audit/records.js';
import { withTransaction } from '../db/pool.js';
import { TOPICS } from '../events/event-bus.js';
import { enqueueEvent, enqueueNotification, supersedeReminder } from '../events/outbox.js';
import { buildCancelledPayload, buildCompletedPayload } from '../events/payloads.js';
import { badRequest, forbidden, notFound, validationError } from '../http/errors.js';
import { isUuid, toHHMM } from '../http/validate.js';
import { cancelWaitingEntry, lockDoctorDay } from '../queue/queue.js';
import { clinicInstant } from '../time.js';
import { CANCELLATION_REASONS, toAppointment } from './model.js';

const appointmentNotFound = () => notFound('APPOINTMENT_NOT_FOUND', 'Appointment does not exist');
const CANCELLABLE = ['SCHEDULED', 'CHECKED_IN'];

async function findAppointment(pool, appointmentId) {
  if (!isUuid(appointmentId)) throw appointmentNotFound();
  const { rows: [row] } = await pool.query('SELECT * FROM appointments WHERE appointment_id = $1', [appointmentId]);
  if (!row) throw appointmentNotFound();
  return row;
}

/**
 * PUT /api/appointments/{id}/cancel — INT-APT-05 [PROPOSED], FR-APT-04,
 * BR-APT-03 (no cancelling IN_PROGRESS), BR-APT-06 (reason mandatory),
 * BR-APT-09 (queue closes the gap).
 */
export async function cancelAppointment(deps, appointmentId, body, user, token) {
  const { pool, config, patientClient, identityClient, outbox, queueHub } = deps;
  const reason = body?.cancellationReason;
  if (!CANCELLATION_REASONS.includes(reason)) {
    throw badRequest('MISSING_REASON', `cancellationReason is required and must be one of ${CANCELLATION_REASONS.join(', ')}`);
  }
  const found = await findAppointment(pool, appointmentId);

  // Phone and doctor name for the SMS event are fetched before the transaction, so no
  // lock is held during the HTTP calls (AGENTS.md §4.3). A failed lookup never blocks
  // the cancellation: the patient then counts as having no phone and no SMS is queued.
  const [patient, doctor] = await Promise.all([
    patientClient.getPatient(found.patient_id, { token }).catch(() => null),
    identityClient.getDoctor(found.doctor_id, { token }).catch(() => null),
  ]);

  const { appointment, cancelledEntry } = await withTransaction(pool, async (client) => {
    await lockDoctorDay(client, found.doctor_id, found.appointment_date);
    const { rows: [row] } = await client.query(
      'SELECT * FROM appointments WHERE appointment_id = $1 FOR UPDATE', [appointmentId],
    );
    if (!CANCELLABLE.includes(row.status)) {
      throw badRequest('INVALID_STATUS_TRANSITION', `Cannot cancel an appointment that is ${row.status}`);
    }
    // With QUEUE_TWO_STEP_CALL a checked-in patient may already be CALLED. Whether that can still be
    // cancelled is open under OD-M2-06, so it is refused rather than leaving the queue entry orphaned.
    const { rows: called } = await client.query(
      `SELECT 1 FROM queue_entries WHERE appointment_id = $1 AND status = 'CALLED'`, [appointmentId],
    );
    if (called.length) {
      throw badRequest('INVALID_STATUS_TRANSITION', 'The patient has already been called; cancelling a called patient awaits OD-M2-06');
    }
    let waiting = null;
    if (row.status === 'CHECKED_IN') {
      const { rows: [entry] } = await client.query(
        `SELECT * FROM queue_entries WHERE appointment_id = $1 AND status = 'WAITING' FOR UPDATE`, [appointmentId],
      );
      waiting = entry ?? null;
      if (user.role === 'ADMIN' && waiting) {
        throw forbidden('Admin cannot cancel an appointment while it has a waiting queue entry');
      }
    }
    const { rows: [updated] } = await client.query(
      `UPDATE appointments SET status = 'CANCELLED', cancellation_reason = $2
        WHERE appointment_id = $1 RETURNING *`,
      [appointmentId, reason],
    );

    let entry = null;
    // BR-APT-09: everyone behind the cancelled patient moves forward one place.
    if (waiting) entry = await cancelWaitingEntry(client, waiting);

    await supersedeReminder(client, appointmentId);
    await recordHistory(client, { appointmentId, changeType: 'CANCELLED', actor: user, reason });
    await recordAudit(client, {
      entityType: 'APPOINTMENT', entityId: appointmentId, action: 'CANCELLED', actor: user,
      details: { previousStatus: row.status, cancellationReason: reason },
    });
    if (entry) {
      await recordAudit(client, {
        entityType: 'QUEUE_ENTRY', entityId: entry.queue_entry_id, action: 'QUEUE_CANCELLED', actor: user,
        details: { appointmentId, queueNumber: entry.queue_number, position: entry.position },
      });
    }
    const cancelled = toAppointment(updated);
    await enqueueNotification(client, {
      topic: TOPICS.CANCELLED,
      payload: buildCancelledPayload({ appointment: cancelled, patient, doctor, clinic: config.clinic }),
      correlationId: user.correlationId,
    });
    return { appointment: cancelled, cancelledEntry: entry };
  });

  outbox.wake();
  if (cancelledEntry) queueHub.notify(cancelledEntry.doctor_id, cancelledEntry.queue_date, 'cancelled');

  return {
    appointmentId,
    status: 'CANCELLED',
    cancellationReason: reason,
    cancelledAt: appointment.updatedAt,
  };
}

/** PUT /api/appointments/{id}/no-show — INT-APT-06 [PROPOSED], FR-APT-05, BR-APT-07. */
export async function markNoShow(deps, appointmentId, user) {
  const { pool, config } = deps;
  const found = await findAppointment(pool, appointmentId);
  if (found.status !== 'SCHEDULED') {
    throw badRequest('INVALID_STATUS_TRANSITION', `Only SCHEDULED appointments can be marked no-show (this one is ${found.status})`);
  }
  // SPEC BR-APT-07 + OD-M2-12: the slot plus NOSHOW_GRACE_MINUTES must have passed.
  const graceMs = config.policies.noShowGraceMinutes * 60_000;
  const start = clinicInstant(found.appointment_date, toHHMM(found.time_slot), config.clinicTz);
  if (start.getTime() + graceMs > Date.now()) {
    throw badRequest('APPOINTMENT_IN_FUTURE', config.policies.noShowGraceMinutes
      ? `The appointment time plus the ${config.policies.noShowGraceMinutes}-minute grace period has not passed yet`
      : 'The appointment date and time slot have not passed yet');
  }

  const updated = await withTransaction(pool, async (client) => {
    const { rows: [row] } = await client.query(
      `UPDATE appointments SET status = 'NO_SHOW'
        WHERE appointment_id = $1 AND status = 'SCHEDULED' RETURNING *`,
      [appointmentId],
    );
    if (!row) throw badRequest('INVALID_STATUS_TRANSITION', 'Appointment status changed; it is no longer SCHEDULED');
    await supersedeReminder(client, appointmentId);
    await recordHistory(client, { appointmentId, changeType: 'NO_SHOW', actor: user });
    await recordAudit(client, {
      entityType: 'APPOINTMENT', entityId: appointmentId, action: 'NO_SHOW', actor: user,
      details: { appointmentDate: row.appointment_date, timeSlot: toHHMM(row.time_slot) },
    });
    return row;
  });

  return { appointmentId, status: 'NO_SHOW', recordedAt: updated.updated_at.toISOString() };
}

/**
 * Consumes `encounter.finalised` from the Clinical Service (§6.2): marks the
 * appointment and its queue entry COMPLETED and reports wait/consult times
 * (seconds) to the Reporting Service. Safe to receive more than once.
 */
export async function finaliseEncounter(deps, payload, { correlationId = null, eventId = null } = {}) {
  const { pool, outbox, queueHub } = deps;
  const { appointmentId, encounterId, finalisedAt } = payload ?? {};
  const errors = [];
  if (eventId !== null && (typeof eventId !== 'string' || !eventId || eventId.length > 100)) {
    errors.push({ field: 'eventId', message: 'must be a non-empty string of at most 100 characters' });
  }
  if (!isUuid(appointmentId)) errors.push({ field: 'appointmentId', message: 'must be a UUID' });
  if (typeof encounterId !== 'string' || !encounterId) errors.push({ field: 'encounterId', message: 'is required' });
  if (typeof finalisedAt !== 'string' || Number.isNaN(Date.parse(finalisedAt))) {
    errors.push({ field: 'finalisedAt', message: 'must be an ISO 8601 timestamp' });
  }
  if (errors.length) throw validationError(errors);

  const found = await findAppointment(pool, appointmentId);
  if (found.status === 'COMPLETED') return { appointmentId, status: 'COMPLETED', alreadyCompleted: true };

  const result = await withTransaction(pool, async (client) => {
    await lockDoctorDay(client, found.doctor_id, found.appointment_date);
    // SRS-INT-28: one eventId is applied once. Rolled back with everything else if the change fails,
    // so a delivery that was rejected can be retried.
    if (eventId) {
      const { rows: inserted } = await client.query(
        `INSERT INTO processed_events (event_id, event_type) VALUES ($1, 'encounter.finalised')
         ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
        [eventId],
      );
      if (!inserted.length) return null;
    }
    const { rows: [row] } = await client.query(
      'SELECT * FROM appointments WHERE appointment_id = $1 FOR UPDATE', [appointmentId],
    );
    if (row.status === 'COMPLETED') return null;
    if (row.status !== 'IN_PROGRESS') {
      throw badRequest('INVALID_STATUS_TRANSITION', `Cannot complete an appointment that is ${row.status}`);
    }
    await client.query(`UPDATE appointments SET status = 'COMPLETED' WHERE appointment_id = $1`, [appointmentId]);
    const { rows: [entry] } = await client.query(
      `UPDATE queue_entries SET status = 'COMPLETED', completed_at = $2
        WHERE appointment_id = $1 AND status = 'IN_PROGRESS' RETURNING *`,
      [appointmentId, finalisedAt],
    );
    // Caused by the Clinical Service; recorded against the doctor who ran the consultation.
    const actor = { userId: found.doctor_id, role: SYSTEM_ROLE, correlationId };
    await recordHistory(client, { appointmentId, changeType: 'COMPLETED', actor });
    await recordAudit(client, {
      entityType: 'APPOINTMENT', entityId: appointmentId, action: 'COMPLETED', actor, details: { encounterId },
    });
    const seconds = (a, b) => (a && b ? Math.max(0, Math.round((b.getTime() - a.getTime()) / 1000)) : null);
    const waitTime = seconds(entry?.checked_in_at, entry?.called_at);
    // Consultation length runs from when it actually started (differs from called_at in the two-step flow).
    const duration = seconds(entry?.consultation_started_at ?? entry?.called_at, entry?.completed_at);
    await enqueueEvent(client, {
      topic: TOPICS.COMPLETED, payload: buildCompletedPayload({ appointmentId, duration, waitTime }), correlationId,
    });
    return { entry, waitTime, duration };
  });
  if (result === null) return { appointmentId, status: 'COMPLETED', alreadyCompleted: true };

  const { entry, waitTime, duration } = result;
  outbox.wake();
  if (entry) queueHub.notify(entry.doctor_id, entry.queue_date, 'completed');

  return { appointmentId, status: 'COMPLETED', waitTime, duration };
}
