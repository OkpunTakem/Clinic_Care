// WHAT: Exercises staff patient registration, role boundaries, and JSON errors.
// COVERS: staff API registration, realm separation, and response envelopes
// USES: Supertest and in-memory app
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildTestApp } from '../helpers/build-test-app.js';
import { staffToken } from '../helpers/tokens.js';
import { makeValidRegistration } from '../helpers/factories.js';

describe('staff patient API', () => {
  it('registers a patient with both identifiers and a success envelope', async () => {
    const { app, deps } = await buildTestApp();
    const response = await request(app).post('/api/v1/patients').set('Authorization', `Bearer ${staffToken(deps.tokens)}`).send(makeValidRegistration());
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('success');
    expect(response.body.data).toHaveProperty('patientId');
    expect(response.body.data).toHaveProperty('clinicId');
    expect(response.body.meta.requestId).toBe(response.headers['x-correlation-id']);
    expect(response.headers.location).toContain(response.body.data.patientId);
  });
  it('rejects unauthenticated and cross-realm requests', async () => {
    const { app, deps } = await buildTestApp();
    const patient = deps.tokens.signPatient('00000000-0000-4000-8000-000000000001');
    expect((await request(app).get('/api/v1/patients?q=Test')).status).toBe(401);
    expect((await request(app).get('/api/v1/patients?q=Test').set('Authorization', `Bearer ${patient}`)).status).toBe(401);
  });
  it('rejects mass assignment and provides safe error envelopes', async () => {
    const { app, deps } = await buildTestApp();
    const response = await request(app).post('/api/v1/patients')
      .set('Authorization', `Bearer ${staffToken(deps.tokens)}`).send({ ...makeValidRegistration(), status: 'DECEASED' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('ERR_VALIDATION');
    expect(JSON.stringify(response.body)).not.toContain('Test Patient');
  });
  it('allows status-only appointment validation with signed workflow permissions but not general Admin reads', async () => {
    const { app, deps } = await buildTestApp();
    const token = deps.tokens.signStaff({
      sub: '00000000-0000-4000-8000-000000000003',
      role: 'ADMIN',
      permissions: ['register', 'CHECK_IN'],
    });
    const created = await request(app).post('/api/v1/patients')
      .set('Authorization', `Bearer ${token}`).send(makeValidRegistration());
    const patientId = created.body.data.patientId;

    const validation = await request(app).get(`/api/v1/patients/${patientId}/appointment-validation`)
      .set('Authorization', `Bearer ${token}`);
    expect(validation.status).toBe(200);
    expect(validation.body.data).toEqual({ active: true });

    const patientRead = await request(app).get(`/api/v1/patients/${patientId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(patientRead.status).toBe(403);
  });
  it('returns liveness and readiness without authentication and protects no-store headers', async () => {
    const { app } = await buildTestApp();
    const live = await request(app).get('/health/live');
    expect(live.status).toBe(200);
    expect(live.headers['cache-control']).toBe('no-store');
    expect(live.body.data).toEqual({ service: 'PatientService', status: 'ok' });

    const ready = await request(app).get('/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data).toEqual({ service: 'PatientService', status: 'ready' });

    expect((await request(app).get('/health')).status).toBe(200);
  });

  it('reports database readiness failures without exposing dependency details', async () => {
    const { app } = await buildTestApp({ readinessCheck: async () => { throw new Error('database connection detail'); } });
    const response = await request(app).get('/health/ready');
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'unavailable', service: 'PatientService' });
    expect(JSON.stringify(response.body)).not.toContain('database connection detail');
  });
});
