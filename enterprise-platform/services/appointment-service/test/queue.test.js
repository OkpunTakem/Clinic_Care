import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { truncateName } from '../src/queue/queue.js';
import { bearer, TEST_JWT_SECRET } from './helpers/auth.js';
import { createTestApp } from './helpers/app.js';
import { addDays, clinicToday } from './helpers/dates.js';
import { setupTestDb, truncateAll } from './helpers/db.js';

let pool;
let ctx;
let doctor;
let nurseAuth;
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
  nurseAuth = await bearer({ role: 'NURSE' });
  doctorAuth = await bearer({ role: 'DOCTOR', sub: doctor.doctorId });
});

const flushEvents = () => ctx.outbox.drain();

/** Inserts a SCHEDULED appointment directly (booking rules are covered in booking.test.js). */
async function seedAppointment({ name = 'Jean Mbah', date = TODAY, time = '09:00', doctorId = doctor.doctorId, type = 'OPD' } = {}) {
  const patient = ctx.patientClient.add({ patientName: name });
  const { rows: [row] } = await pool.query(
    `INSERT INTO appointments (patient_id, doctor_id, appointment_date, time_slot, appointment_type, booked_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING appointment_id`,
    [patient.patientId, doctorId, date, time, type, randomUUID()],
  );
  return { appointmentId: row.appointment_id, patient };
}

const checkIn = (id, auth = nurseAuth) =>
  request(ctx.app).put(`/api/appointments/${id}/checkin`).set('Authorization', auth).send({});

const getQueue = (query = { doctorId: doctor.doctorId }, auth = nurseAuth) =>
  request(ctx.app).get('/api/queue').query(query).set('Authorization', auth);

const walkIn = (body, auth = nurseAuth) =>
  request(ctx.app).post('/api/queue/walk-in').set('Authorization', auth).send(body);

const call = (queueEntryId, auth = doctorAuth) =>
  request(ctx.app).put(`/api/queue/${queueEntryId}/call`).set('Authorization', auth).send({});

async function checkedIn(opts) {
  const { appointmentId, patient } = await seedAppointment(opts);
  const res = await checkIn(appointmentId);
  expect(res.status).toBe(200);
  return { appointmentId, patient, ...res.body.data };
}

describe('PUT /api/appointments/{id}/checkin (INT-APT-03)', () => {
  it('moves SCHEDULED → CHECKED_IN and creates a WAITING queue entry at the tail', async () => {
    const first = await checkedIn({ time: '09:00' });
    const { appointmentId } = await seedAppointment({ time: '09:15' });
    const res = await checkIn(appointmentId);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      appointmentId, status: 'CHECKED_IN', queueEntryId: expect.any(String), queueNumber: 2, queuePosition: 2, checkedInAt: expect.any(String),
    });
    expect(first.queuePosition).toBe(1);

    const { rows: [entry] } = await pool.query('SELECT * FROM queue_entries WHERE queue_entry_id = $1', [res.body.data.queueEntryId]);
    expect(entry).toMatchObject({ status: 'WAITING', entry_type: 'APPOINTMENT', queue_date: TODAY, doctor_id: doctor.doctorId });
    const { rows: [appt] } = await pool.query('SELECT status FROM appointments WHERE appointment_id = $1', [appointmentId]);
    expect(appt.status).toBe('CHECKED_IN');
  });

  it('publishes appointment.checked_in', async () => {
    const r = await checkedIn();
    await flushEvents();
    expect(ctx.eventBus.ofTopic('appointment.checked_in')).toEqual([{
      appointmentId: r.appointmentId, patientId: r.patient.patientId, doctorId: doctor.doctorId, queueEntryId: r.queueEntryId,
    }]);
  });

  it('rejects checking in twice with 400 INVALID_STATUS_TRANSITION', async () => {
    const r = await checkedIn();
    const res = await checkIn(r.appointmentId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('allows Admin check-in under the approved role scope', async () => {
    const { appointmentId } = await seedAppointment();
    const res = await checkIn(appointmentId, await bearer({ role: 'ADMIN' }));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('CHECKED_IN');
  });

  it('rejects checking in on a day other than the appointment date', async () => {
    const { appointmentId } = await seedAppointment({ date: addDays(TODAY, 3) });
    const res = await checkIn(appointmentId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('returns 404 APPOINTMENT_NOT_FOUND for unknown or malformed ids', async () => {
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const res = await checkIn(id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('APPOINTMENT_NOT_FOUND');
    }
  });

  it.each(['DOCTOR', 'CASHIER', 'LABORATORY'])('%s gets 403', async (role) => {
    const { appointmentId } = await seedAppointment();
    expect((await checkIn(appointmentId, await bearer({ role }))).status).toBe(403);
  });

  it('gives distinct positions to concurrent check-ins for the same doctor', async () => {
    const appts = await Promise.all([0, 1, 2, 3, 4].map((i) => seedAppointment({ time: `0${8 + Math.floor(i / 4)}:${String((i % 4) * 15).padStart(2, '0')}` })));
    const results = await Promise.all(appts.map((a) => checkIn(a.appointmentId)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.map((r) => r.body.data.queuePosition).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('POST /api/queue/walk-in (INT-APT-07)', () => {
  it('TC-APT-013: adds a walk-in at the tail (position 3 behind 2 existing entries)', async () => {
    await checkedIn({ time: '09:00' });
    await checkedIn({ time: '09:15' });
    const patient = ctx.patientClient.add({ patientName: 'Walk In' });

    const res = await walkIn({ patientId: patient.patientId, doctorId: doctor.doctorId, appointmentType: 'Emergency' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      appointmentId: expect.any(String), queueEntryId: expect.any(String), queueNumber: 3, queuePosition: 3, isWalkIn: true, status: 'CHECKED_IN',
    });

    const { rows: [appt] } = await pool.query('SELECT * FROM appointments WHERE appointment_id = $1', [res.body.data.appointmentId]);
    expect(appt).toMatchObject({ is_walk_in: true, status: 'CHECKED_IN', appointment_date: TODAY, appointment_type: 'Emergency' });
    const { rows: [entry] } = await pool.query('SELECT * FROM queue_entries WHERE queue_entry_id = $1', [res.body.data.queueEntryId]);
    expect(entry).toMatchObject({ entry_type: 'WALK_IN', status: 'WAITING', position: 3 });

    await flushEvents();
    expect(ctx.eventBus.ofTopic('appointment.checked_in')).toHaveLength(3);
  });

  it('TC-APT-014: unknown patient → 404 PATIENT_NOT_FOUND and nothing is created', async () => {
    const res = await walkIn({ patientId: randomUUID(), doctorId: doctor.doctorId, appointmentType: 'OPD' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PATIENT_NOT_FOUND');
    expect((await pool.query('SELECT count(*) FROM appointments')).rows[0].count).toBe('0');
  });

  it('unknown doctor → 404 DOCTOR_NOT_FOUND', async () => {
    const patient = ctx.patientClient.add();
    const res = await walkIn({ patientId: patient.patientId, doctorId: randomUUID(), appointmentType: 'OPD' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('DOCTOR_NOT_FOUND');
  });

  it('is exempt from the slot conflict check (BR-APT-01)', async () => {
    const a = ctx.patientClient.add();
    const b = ctx.patientClient.add();
    const body = (p) => ({ patientId: p.patientId, doctorId: doctor.doctorId, appointmentType: 'OPD' });
    const [r1, r2] = await Promise.all([walkIn(body(a)), walkIn(body(b))]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect([r1.body.data.queuePosition, r2.body.data.queuePosition].sort()).toEqual([1, 2]);
  });

  it('rejects an unknown appointment type and bad ids', async () => {
    const patient = ctx.patientClient.add();
    expect((await walkIn({ patientId: patient.patientId, doctorId: doctor.doctorId, appointmentType: 'Dental' })).status).toBe(400);
    expect((await walkIn({ patientId: 'x', doctorId: doctor.doctorId, appointmentType: 'OPD' })).body.error.code).toBe('VALIDATION_ERROR');
  });

  it('Doctor gets 403', async () => {
    const patient = ctx.patientClient.add();
    const res = await walkIn({ patientId: patient.patientId, doctorId: doctor.doctorId, appointmentType: 'OPD' }, doctorAuth);
    expect(res.status).toBe(403);
  });

  it('allows Admin walk-in creation under the approved role scope', async () => {
    const patient = ctx.patientClient.add();
    const res = await walkIn(
      { patientId: patient.patientId, doctorId: doctor.doctorId, appointmentType: 'OPD' },
      await bearer({ role: 'ADMIN' }),
    );
    expect(res.status).toBe(201);
  });
});

describe('GET /api/queue (INT-APT-04)', () => {
  it('TC-APT-007: shows "Ngwa Miracleanne Fomunyam" as "Ngwa M."', async () => {
    await checkedIn({ name: 'Ngwa Miracleanne Fomunyam' });
    const res = await getQueue();
    expect(res.status).toBe(200);
    expect(res.body.data[0].patientDisplay).toBe('Ngwa M.');
    expect(JSON.stringify(res.body)).not.toMatch(/Miracleanne|Fomunyam/);
  });

  it('returns entries ordered by position with the spec fields and estimated waits', async () => {
    await checkedIn({ name: 'Jean Mbah', time: '09:00' });
    await checkedIn({ name: 'Awa Bih', time: '09:15', type: 'ANC' });
    const res = await getQueue();
    expect(res.body.data).toEqual([
      {
        queueEntryId: expect.any(String), appointmentId: expect.any(String), queueNumber: 1, position: 1, patientDisplay: 'Jean M.',
        appointmentType: 'OPD', entryType: 'APPOINTMENT', status: 'WAITING', checkedInAt: expect.any(String),
        estimatedWaitMinutes: 15, // no one called yet: falls back to slotDurationMin × place in line
      },
      expect.objectContaining({ position: 2, patientDisplay: 'Awa B.', appointmentType: 'ANC', estimatedWaitMinutes: 30 }),
    ]);
  });

  it('bases the estimate on today\'s average wait once patients have been called', async () => {
    const a = await checkedIn({ time: '09:00' });
    await checkedIn({ time: '09:15' });
    await checkedIn({ time: '09:30' });
    // Patient 1 waited 20 minutes before being called.
    await pool.query(
      `UPDATE queue_entries SET checked_in_at = NOW() - interval '20 minutes', called_at = NOW(), status = 'IN_PROGRESS'
        WHERE queue_entry_id = $1`, [a.queueEntryId],
    );
    const res = await getQueue();
    expect(res.body.data.map((e) => e.estimatedWaitMinutes)).toEqual([0, 20, 40]);
  });

  it('auto-fills doctorId for a Doctor', async () => {
    await checkedIn();
    const res = await getQueue({}, doctorAuth);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it('TC-APT-017: Doctor A querying Doctor B\'s queue gets 403 FORBIDDEN', async () => {
    const doctorB = ctx.identityClient.add();
    const res = await getQueue({ doctorId: doctorB.doctorId }, doctorAuth);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('requires doctorId for Nurse/Admin and rejects bad dates', async () => {
    expect((await getQueue({})).status).toBe(400);
    expect((await getQueue({ doctorId: doctor.doctorId, date: '2027-02-30' })).status).toBe(400);
  });

  it('allows Admin to view any queue without granting progression or cancellation', async () => {
    const entry = await checkedIn();
    const admin = await bearer({ role: 'ADMIN' });
    expect((await getQueue({ doctorId: doctor.doctorId }, admin)).status).toBe(200);
    expect((await call(entry.queueEntryId, admin)).status).toBe(403);
    expect((await request(ctx.app).put(`/api/queue/${entry.queueEntryId}/cancel`).set('Authorization', admin).send({})).status).toBe(403);
  });

  it.each(['CASHIER', 'LABORATORY', 'PHARMACY'])('%s gets 403', async (role) => {
    expect((await getQueue({ doctorId: doctor.doctorId }, await bearer({ role }))).status).toBe(403);
  });
});

describe('PUT /api/queue/{id}/call (INT-APT-08)', () => {
  it('moves WAITING → IN_PROGRESS on the entry and its appointment', async () => {
    const r = await checkedIn();
    const res = await call(r.queueEntryId);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      queueEntryId: r.queueEntryId, status: 'IN_PROGRESS', appointmentId: r.appointmentId,
      patientId: r.patient.patientId, calledAt: expect.any(String),
    });
    const { rows: [appt] } = await pool.query('SELECT status FROM appointments WHERE appointment_id = $1', [r.appointmentId]);
    expect(appt.status).toBe('IN_PROGRESS');

    await flushEvents();
    expect(ctx.eventBus.ofTopic('appointment.started')).toEqual([{
      appointmentId: r.appointmentId, patientId: r.patient.patientId, doctorId: doctor.doctorId,
      queueEntryId: r.queueEntryId, calledAt: res.body.data.calledAt,
    }]);
  });

  it('TC-APT-016: calling a second patient while one is IN_PROGRESS → 400 ANOTHER_IN_PROGRESS', async () => {
    const a = await checkedIn({ time: '09:00' });
    const b = await checkedIn({ time: '09:15' });
    expect((await call(a.queueEntryId)).status).toBe(200);
    const res = await call(b.queueEntryId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ANOTHER_IN_PROGRESS');
  });

  it('lets only one of two simultaneous calls succeed', async () => {
    const a = await checkedIn({ time: '09:00' });
    const b = await checkedIn({ time: '09:15' });
    const results = await Promise.all([call(a.queueEntryId), call(b.queueEntryId)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('rejects calling an entry that is not WAITING', async () => {
    const a = await checkedIn();
    await call(a.queueEntryId);
    const res = await call(a.queueEntryId);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('a doctor cannot call from another doctor\'s queue (403)', async () => {
    const a = await checkedIn();
    const other = await bearer({ role: 'DOCTOR', sub: randomUUID() });
    expect((await call(a.queueEntryId, other)).status).toBe(403);
  });

  it.each(['NURSE', 'ADMIN'])('%s cannot call next (403)', async (role) => {
    const a = await checkedIn();
    expect((await call(a.queueEntryId, await bearer({ role }))).status).toBe(403);
  });

  it('returns 404 for an unknown queue entry', async () => {
    const res = await call(randomUUID());
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('QUEUE_ENTRY_NOT_FOUND');
  });
});

describe('live queue stream (TC-APT-006)', () => {
  let server;
  let baseUrl;

  beforeAll(async () => {
    server = ctx.app.listen(0);
    await new Promise((r) => server.once('listening', r));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => new Promise((r) => server.close(r)));

  /** Opens the SSE stream like a tablet would and resolves when `event` arrives. */
  async function openStream(query, auth) {
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/queue/stream?${new URLSearchParams(query)}`, {
      headers: { authorization: auth }, signal: controller.signal,
    });
    const reader = res.body?.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const waitFor = async (event, timeoutMs = 3000) => {
      const deadline = Date.now() + timeoutMs;
      while (!buffer.includes(`event: ${event}`)) {
        if (Date.now() > deadline) throw new Error(`no ${event} within ${timeoutMs}ms`);
        const { value, done } = await reader.read();
        if (done) throw new Error('stream closed');
        buffer += decoder.decode(value, { stream: true });
      }
      const block = buffer.slice(buffer.indexOf(`event: ${event}`)).split('\n\n')[0];
      buffer = buffer.slice(buffer.indexOf(`event: ${event}`) + block.length);
      return JSON.parse(block.split('\ndata: ')[1]);
    };
    return { res, waitFor, close: () => controller.abort() };
  }

  it('pushes an update to a second tablet within 2 seconds of a check-in', async () => {
    const tabletB = await openStream({ doctorId: doctor.doctorId }, doctorAuth);
    expect(tabletB.res.status).toBe(200);
    await tabletB.waitFor('ready');

    const { appointmentId } = await seedAppointment();
    const started = Date.now();
    const checkInRes = await fetch(`${baseUrl}/api/appointments/${appointmentId}/checkin`, {
      method: 'PUT', headers: { authorization: nurseAuth },
    });
    expect(checkInRes.status).toBe(200);

    const update = await tabletB.waitFor('queue.updated', 2000);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(update).toMatchObject({ doctorId: doctor.doctorId, queueDate: TODAY, reason: 'checked_in' });
    tabletB.close();
  });

  it('applies BR-APT-10 to the stream: Doctor A cannot subscribe to Doctor B', async () => {
    const res = await fetch(`${baseUrl}/api/queue/stream?doctorId=${randomUUID()}`, { headers: { authorization: doctorAuth } });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('FORBIDDEN');
  });

  it('requires a token', async () => {
    const res = await fetch(`${baseUrl}/api/queue/stream?doctorId=${doctor.doctorId}`);
    expect(res.status).toBe(401);
  });

  it('refuses streams for access tokens without an expiry', async () => {
    const token = await new SignJWT({ role: 'NURSE' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(randomUUID())
      .setIssuedAt()
      .sign(new TextEncoder().encode(TEST_JWT_SECRET));
    const res = await fetch(`${baseUrl}/api/queue/stream?doctorId=${doctor.doctorId}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
  });
});

describe('truncateName', () => {
  it.each([
    ['Ngwa Miracleanne Fomunyam', 'Ngwa M.'],
    ['Jean Mbah', 'Jean M.'],
    ['  awa   bih  ', 'awa B.'],
    ['Cher', 'Cher'],
    ['', null],
    [null, null],
  ])('%j → %j', (input, expected) => {
    expect(truncateName(input)).toBe(expected);
  });
});
