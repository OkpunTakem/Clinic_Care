import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildTestApp } from '../../PatientService/tests/helpers/build-test-app.js';
import { makeValidRegistration } from '../../PatientService/tests/helpers/factories.js';
import { PatientClient } from '../src/clients/patient-client.js';

describe('PatientClient against PatientService HTTP API', () => {
  it('retrieves a real active patient and validates status through the service boundary', async () => {
    const { app, deps } = await buildTestApp();
    const token = deps.tokens.signStaff({
      sub: '00000000-0000-4000-8000-000000000004',
      role: 'NURSE',
      permissions: ['register', 'get', 'CHECK_IN'],
    });
    const registered = await request(app).post('/api/v1/patients')
      .set('Authorization', `Bearer ${token}`)
      .send(makeValidRegistration());
    expect(registered.status).toBe(201);
    const patientId = registered.body.data.patientId;

    const server = createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const client = new PatientClient({ baseUrl: `http://127.0.0.1:${server.address().port}` });

      await expect(client.getPatient(patientId, { token })).resolves.toMatchObject({
        patientId,
        patientName: 'Test Patient',
        patientPhone: '671234567',
      });
      await expect(client.validateActivePatient(patientId, { token })).resolves.toEqual({ active: true });
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
