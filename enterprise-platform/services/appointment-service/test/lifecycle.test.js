import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer } from './helpers/auth.js';
import { INTERNAL_TOKEN, createTestApp } from './helpers/app.js';
import { addDays, clinicToday, upcoming } from './helpers/dates.js';
import { setupTestDb, truncateAll } from './helpers/db.js';

let pool;
let ctx;
let doctor;
let nurseAuth;
let nurseId;
let doctorAuth;
const TODAY = clinicToday();

beforeAll(async () => {
  pool = await setupTestDb();
  ctx = createTestApp(pool);
});
afterAll(async () => {
  await pool?.end();
});
beforeEach(async () => {
  await truncateAll(pool);
  ctx.eventBus.events.length = 0;
  doctor = ctx.identityClient.add({ doctorName: 'Dr. Tabi' });
  nurseId = randomUUID();
  nurseAuth = await bearer({ role: 'NURSE', sub: nurseId });
  doctorAuth = await bearer({ role: 'DOCTOR', sub: doctor.doctorId });
});

const settle = () => ctx.outbox.drain();

async function seed({ date = TODAY, time = '09:00', status = 'SCHEDULED', phone = '+237670000000' } = {}) {
  const patient = ctx.patientClient.add({ patientName: 'Jean Mbah', patientPhone: phone });
  const { rows: [row] } = await pool.query(
    `INSERT INTO appointments (patient_id, doctor_id, appointment_date, time_slot, appointment_type, reason, status, booked_by)
     VALUES ($1, $2, $3, $4, 'OPD', 'Suspected malaria', $5, $6) RETURNING appointment_id`,
    [patient.patientId, doctor.doctorId, date, time, status, randomUUID()],
  );
  return { appointmentId: row.appointment_id, patient };
}

const cancel = (id, body = { cancellationReason: 'PATIENT_REQUEST' }, auth = nurseAuth) =>
  request(ctx.app).put(`/api/appointments/${id}/cancel`).set('Authorization', auth).send(body);
const noShow = (id, auth = nurseAuth) =>
  request(ctx.app).put(`/api/appointments/${id}/no-show`).set('Authorization', auth).send({});
const checkIn = (id) => request(ctx.app).put(`/api/appointments/${id}/checkin`).set('Authorization', nurseAuth).send({});
const call = (qid) => request(ctx.app).put(`/api/queue/${qid}/call`).set('Authorization', doctorAuth).send({});
const finalise = (payload, token = INTERNAL_TOKEN) =>
  request(ctx.app).post('/internal/events/encounter-finalised').set('X-Internal-Token', token).send(payload);

async function seedCheckedIn(time) {
  const s = await seed({ time });
  const res = await checkIn(s.appointmentId);
  return { ...s, queueEntryId: res.body.data.queueEntryId, position: res.body.data.queuePosition };
}

const queuePositions = async () => (await pool.query(
  `SELECT position, status FROM queue_entries WHERE doctor_id = $1 ORDER BY position`, [doctor.doctorId],
)).rows;

describe('PUT /api/appointments/{id}/cancel (INT-APT-05)', () => {
  it('TC-APT-008: cancels a SCHEDULED appointment, stores the reason, publishes the event and frees the slot', async () => {
    const monday = upcoming('MON');
    const { appointmentId, patient } = await seed({ date: monday });
    const res = await cancel(appointmentId);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      appointmentId, status: 'CANCELLED', cancellationReason: 'PATIENT_REQUEST', cancelledAt: expect.any(String),
    });
    const { rows: [row] } = await pool.query('SELECT status, cancellation_reason FROM appointments WHERE appointment_id = $1', [appointmentId]);
    expect(row).toEqual({ status: 'CANCELLED', cancellation_reason: 'PATIENT_REQUEST' });

    await settle();
    const [event] = ctx.eventBus.ofTopic('appointment.cancelled');
    expect(event).toMatchObject({
      appointmentId, patientId: patient.patientId, patientPhone: '+237670000000',
      cancellationReason: 'PATIENT_REQUEST',
    });
    expect(JSON.stringify(event)).not.toMatch(/malaria/i);

    // The slot can be booked again.
    const rebook = await request(ctx.app).post('/api/appointments').set('Authorization', nurseAuth).send({
      patientId: patient.patientId, doctorId: doctor.doctorId, appointmentDate: monday, timeSlot: '09:00', appointmentType: 'OPD',
    });
    expect(rebook.status).toBe(201);
  });

  it('writes an audit log entry for the cancellation', async () => {
    const { appointmentId } = await seed();
    await cancel(appointmentId, { cancellationReason: 'DOCTOR_UNAVAILABLE' });
    const { rows } = await pool.query('SELECT action, actor_id, details FROM audit_logs WHERE entity_id = $1', [appointmentId]);
    expect(rows).toEqual([{ action: 'CANCELLED', actor_id: nurseId, details: { previousStatus: 'SCHEDULED', cancellationReason: 'DOCTOR_UNAVAILABLE' } }]);
  });

  it('TC-APT-009: cannot cancel an IN_PROGRESS appointment', async () => {
    const a = await seedCheckedIn('09:00');
    await call(a.queueEntryId);
    const res = await cancel(a.appointmentId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it.each(['CANCELLED', 'COMPLETED', 'NO_SHOW'])('cannot cancel a %s appointment', async (status) => {
    const { appointmentId } = await seed();
    await pool.query(
      'UPDATE appointments SET status = $2, cancellation_reason = $3 WHERE appointment_id = $1',
      [appointmentId, status, status === 'CANCELLED' ? 'OTHER' : null],
    );
    const res = await cancel(appointmentId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('TC-APT-010 / TC-APT-018: cancelling position 2 of [1,2,3] cancels its entry and resequences to [1,2]', async () => {
    const a = await seedCheckedIn('09:00');
    const b = await seedCheckedIn('09:15');
    const c = await seedCheckedIn('09:30');
    expect([a.position, b.position, c.position]).toEqual([1, 2, 3]);

    const res = await cancel(b.appointmentId);
    expect(res.status).toBe(200);

    const { rows: [entryB] } = await pool.query('SELECT status FROM queue_entries WHERE queue_entry_id = $1', [b.queueEntryId]);
    expect(entryB.status).toBe('CANCELLED');

    const q = await request(ctx.app).get('/api/queue').query({ doctorId: doctor.doctorId }).set('Authorization', nurseAuth);
    expect(q.body.data.map((e) => [e.queueEntryId, e.position])).toEqual([[a.queueEntryId, 1], [c.queueEntryId, 2]]);

    // A new check-in goes to the end of the shortened queue.
    const d = await seedCheckedIn('09:45');
    expect(d.position).toBe(3);
  });

  it('rejects Admin cancellation when it would cancel a linked waiting queue entry without changing either record', async () => {
    const appointment = await seedCheckedIn('09:00');
    const adminAuth = await bearer({ role: 'ADMIN', permissions: ['CANCEL_APPOINTMENT'] });

    const res = await cancel(appointment.appointmentId, undefined, adminAuth);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    const { rows: [appointmentRow] } = await pool.query(
      'SELECT status FROM appointments WHERE appointment_id = $1', [appointment.appointmentId],
    );
    const { rows: [queueRow] } = await pool.query(
      'SELECT status FROM queue_entries WHERE queue_entry_id = $1', [appointment.queueEntryId],
    );
    expect(appointmentRow.status).toBe('CHECKED_IN');
    expect(queueRow.status).toBe('WAITING');
  });

  it('still permits Admin cancellation of a scheduled appointment', async () => {
    const appointment = await seed({ date: upcoming('MON') });
    const adminAuth = await bearer({ role: 'ADMIN', permissions: ['CANCEL_APPOINTMENT'] });

    expect((await cancel(appointment.appointmentId, undefined, adminAuth)).status).toBe(200);
  });

  it('keeps positions unique when an entry behind the cancelled one is already IN_PROGRESS', async () => {
    await seedCheckedIn('09:00');
    const b = await seedCheckedIn('09:15');
    const c = await seedCheckedIn('09:30');
    await call(c.queueEntryId); // doctor picks patient 3 first
    await cancel(b.appointmentId);
    expect((await queuePositions()).filter((e) => e.status !== 'CANCELLED')).toEqual([
      { position: 1, status: 'WAITING' }, { position: 2, status: 'IN_PROGRESS' },
    ]);
  });

  it.each([
    ['missing', {}],
    ['unknown code', { cancellationReason: 'CHANGED_MIND' }],
    ['lower-case code', { cancellationReason: 'patient_request' }],
  ])('rejects a %s reason with 400 MISSING_REASON', async (_label, body) => {
    const { appointmentId } = await seed();
    const res = await cancel(appointmentId, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MISSING_REASON');
  });

  it('returns 404 APPOINTMENT_NOT_FOUND', async () => {
    const res = await cancel(randomUUID());
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('APPOINTMENT_NOT_FOUND');
  });

  it('does not dispatch appointment.cancelled when the patient has no phone', async () => {
    const { appointmentId } = await seed({ phone: null });
    expect((await cancel(appointmentId)).status).toBe(200);
    await settle();
    expect(ctx.eventBus.ofTopic('appointment.cancelled')).toEqual([]);
  });

  it.each(['DOCTOR', 'CASHIER'])('%s gets 403', async (role) => {
    const { appointmentId } = await seed();
    expect((await cancel(appointmentId, undefined, await bearer({ role }))).status).toBe(403);
  });
});

describe('PUT /api/appointments/{id}/no-show (INT-APT-06)', () => {
  it('TC-APT-011: marks yesterday\'s SCHEDULED appointment NO_SHOW and audits who did it', async () => {
    const { appointmentId } = await seed({ date: addDays(TODAY, -1) });
    const res = await noShow(appointmentId);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ appointmentId, status: 'NO_SHOW', recordedAt: expect.any(String) });

    const { rows: [appt] } = await pool.query('SELECT status FROM appointments WHERE appointment_id = $1', [appointmentId]);
    expect(appt.status).toBe('NO_SHOW');
    const { rows: [log] } = await pool.query('SELECT * FROM audit_logs WHERE entity_id = $1', [appointmentId]);
    expect(log).toMatchObject({ entity_type: 'APPOINTMENT', action: 'NO_SHOW', actor_id: nurseId });
    expect(log.created_at).toBeInstanceOf(Date);
  });

  it('TC-APT-012: rejects tomorrow\'s appointment with 400 APPOINTMENT_IN_FUTURE', async () => {
    const { appointmentId } = await seed({ date: addDays(TODAY, 1) });
    const res = await noShow(appointmentId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('APPOINTMENT_IN_FUTURE');
  });

  it('rejects a non-SCHEDULED appointment with INVALID_STATUS_TRANSITION', async () => {
    const a = await seedCheckedIn('00:00');
    const res = await noShow(a.appointmentId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('returns 404 and 403 where appropriate', async () => {
    expect((await noShow(randomUUID())).status).toBe(404);
    const { appointmentId } = await seed({ date: addDays(TODAY, -1) });
    expect((await noShow(appointmentId, doctorAuth)).status).toBe(403);
  });
});

describe('encounter.finalised consumer (§6.2)', () => {
  async function inProgress() {
    const a = await seedCheckedIn('09:00');
    await call(a.queueEntryId);
    // Pretend the patient waited 10 minutes and the consult took 15.
    await pool.query(
      `UPDATE queue_entries SET checked_in_at = NOW() - interval '25 minutes', called_at = NOW() - interval '15 minutes',
              consultation_started_at = NOW() - interval '15 minutes'
        WHERE queue_entry_id = $1`, [a.queueEntryId],
    );
    return a;
  }

  it('completes the appointment and queue entry and reports waitTime/duration', async () => {
    const a = await inProgress();
    const finalisedAt = new Date().toISOString();
    const res = await finalise({ appointmentId: a.appointmentId, encounterId: 'enc-1', finalisedAt });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ appointmentId: a.appointmentId, status: 'COMPLETED' });

    const { rows: [appt] } = await pool.query('SELECT status FROM appointments WHERE appointment_id = $1', [a.appointmentId]);
    const { rows: [entry] } = await pool.query('SELECT status, completed_at FROM queue_entries WHERE queue_entry_id = $1', [a.queueEntryId]);
    expect(appt.status).toBe('COMPLETED');
    expect(entry.status).toBe('COMPLETED');
    expect(entry.completed_at.toISOString()).toBe(finalisedAt);

    await settle();
    const [event] = ctx.eventBus.ofTopic('appointment.completed');
    expect(event.appointmentId).toBe(a.appointmentId);
    expect(event.waitTime).toBeCloseTo(600, -1);
    expect(event.duration).toBeCloseTo(900, -1);
  });

  it('accepts the generic /internal/events envelope used by HttpEventBus', async () => {
    const a = await inProgress();
    const res = await request(ctx.app).post('/internal/events').set('X-Internal-Token', INTERNAL_TOKEN).send({
      topic: 'encounter.finalised',
      payload: { appointmentId: a.appointmentId, encounterId: 'enc-1', finalisedAt: new Date().toISOString() },
    });
    expect(res.status).toBe(200);
  });

  it('is idempotent: a repeated event changes nothing and publishes nothing new', async () => {
    const a = await inProgress();
    const payload = { appointmentId: a.appointmentId, encounterId: 'enc-1', finalisedAt: new Date().toISOString() };
    await finalise(payload);
    const again = await finalise(payload);
    expect(again.status).toBe(200);
    expect(again.body.data.alreadyCompleted).toBe(true);
    await settle();
    expect(ctx.eventBus.ofTopic('appointment.completed')).toHaveLength(1);
  });

  it('lets the doctor call the next patient once the encounter is finalised', async () => {
    const a = await inProgress();
    const b = await seedCheckedIn('09:15');
    expect((await call(b.queueEntryId)).body.error.code).toBe('ANOTHER_IN_PROGRESS');
    await finalise({ appointmentId: a.appointmentId, encounterId: 'enc-1', finalisedAt: new Date().toISOString() });
    expect((await call(b.queueEntryId)).status).toBe(200);
  });

  it('rejects completing an appointment that was never started', async () => {
    const { appointmentId } = await seed();
    const res = await finalise({ appointmentId, encounterId: 'enc-1', finalisedAt: new Date().toISOString() });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('requires the internal token', async () => {
    const res = await finalise({ appointmentId: randomUUID(), encounterId: 'e', finalisedAt: new Date().toISOString() }, 'wrong');
    expect(res.status).toBe(401);
  });

  it('validates the payload and rejects unknown topics', async () => {
    expect((await finalise({ appointmentId: 'x' })).body.error.code).toBe('VALIDATION_ERROR');
    const res = await request(ctx.app).post('/internal/events').set('X-Internal-Token', INTERNAL_TOKEN).send({ topic: 'lab.result', payload: {} });
    expect(res.body.error.code).toBe('UNSUPPORTED_TOPIC');
  });
});
