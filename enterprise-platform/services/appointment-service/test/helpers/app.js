import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { notFound } from '../../src/http/errors.js';
import { InMemoryEventBus } from '../../src/events/event-bus.js';
import { OutboxDispatcher } from '../../src/events/outbox.js';
import { QueueHub } from '../../src/queue/realtime.js';
import { routes } from '../../src/routes/index.js';
import { verifyToken } from './auth.js';

export const INTERNAL_TOKEN = 'test-internal-token';

/** In-memory stand-in for the Patient Service. */
export class FakePatientClient {
  constructor() {
    this.patients = new Map();
  }

  add({ patientId = randomUUID(), patientName = 'Jean Mbah', patientPhone = '+237670000000' } = {}) {
    this.patients.set(patientId, { patientId, patientName, patientPhone });
    return this.patients.get(patientId);
  }

  async getPatient(id) {
    const p = this.patients.get(id);
    if (!p) throw notFound('PATIENT_NOT_FOUND', 'Patient does not exist or is not active');
    return p;
  }

  async validateActivePatient(id) {
    await this.getPatient(id);
    return { active: true };
  }

  async getPatientsByIds(ids) {
    return new Map(ids.map((id) => [id, this.patients.get(id) ?? null]));
  }
}

/** In-memory stand-in for the Identity Service. */
export class FakeIdentityClient {
  constructor() {
    this.doctors = new Map();
  }

  add({ doctorId = randomUUID(), doctorName = 'Dr. Ngwa' } = {}) {
    this.doctors.set(doctorId, { doctorId, doctorName });
    return this.doctors.get(doctorId);
  }

  async getDoctor(id) {
    const d = this.doctors.get(id);
    if (!d) throw notFound('DOCTOR_NOT_FOUND', 'Doctor does not exist or user does not have the Doctor role');
    return d;
  }
}

/**
 * The real app wired to the test schema, fake sibling services and an in-memory
 * event bus behind the real outbox. The dispatcher is not started: tests call
 * `ctx.outbox.drain()` to deliver whatever is due, then inspect `ctx.eventBus`.
 */
export function createTestApp(pool, overrides = {}) {
  const eventBus = overrides.eventBus ?? new InMemoryEventBus();
  const deps = {
    config: loadConfig({ CLINIC_PHONE: '+237233000000', INTERNAL_EVENT_TOKEN: INTERNAL_TOKEN, ...overrides.env }),
    pool,
    verifyToken,
    patientClient: new FakePatientClient(),
    identityClient: new FakeIdentityClient(),
    eventBus,
    outbox: new OutboxDispatcher({ pool, eventBus, logger: { info() {}, warn() {}, error() {} } }),
    queueHub: new QueueHub(),
    routes,
    ...overrides,
  };
  return { app: createApp(deps), ...deps };
}
