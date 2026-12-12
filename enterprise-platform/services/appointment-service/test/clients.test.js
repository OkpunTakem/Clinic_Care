import { describe, expect, it, vi } from 'vitest';
import { IdentityClient } from '../src/clients/identity-client.js';
import { PatientClient } from '../src/clients/patient-client.js';

const ID = '11111111-1111-4111-8111-111111111111';

function fakeFetch(status, body) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

describe('PatientClient.getPatient', () => {
  it('returns name and phone for an ACTIVE patient and forwards the bearer token', async () => {
    const fetchImpl = fakeFetch(200, {
      status: 'success',
      data: { patientId: ID, firstName: 'Ngwa', middleName: 'Miracleanne', lastName: 'Fomunyam', phone: '+237670000000', status: 'ACTIVE' },
    });
    const client = new PatientClient({ baseUrl: 'http://patient-svc', fetchImpl });
    await expect(client.getPatient(ID, { token: 'tok' })).resolves.toEqual({
      patientId: ID, patientName: 'Ngwa Miracleanne Fomunyam', patientPhone: '+237670000000',
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`http://patient-svc/api/v1/patients/${ID}`);
    expect(init.headers.authorization).toBe('Bearer tok');
  });

  it('returns patientPhone null when the patient has no phone', async () => {
    const client = new PatientClient({ baseUrl: 'http://p', fetchImpl: fakeFetch(200, { fullName: 'Jean Mbah', status: 'ACTIVE' }) });
    await expect(client.getPatient(ID)).resolves.toMatchObject({ patientName: 'Jean Mbah', patientPhone: null });
  });

  it.each([
    ['404 from Patient Service', 404, { status: 'error' }],
    ['inactive patient', 200, { data: { fullName: 'X', status: 'INACTIVE' }, status: 'success' }],
  ])('maps %s to 404 PATIENT_NOT_FOUND', async (_label, status, body) => {
    const client = new PatientClient({ baseUrl: 'http://p', fetchImpl: fakeFetch(status, body) });
    await expect(client.getPatient(ID)).rejects.toMatchObject({ httpStatus: 404, code: 'PATIENT_NOT_FOUND' });
  });

  it('maps an unreachable or failing service to 503 DEPENDENCY_UNAVAILABLE', async () => {
    const down = new PatientClient({ baseUrl: 'http://p', fetchImpl: vi.fn(async () => { throw new TypeError('fetch failed'); }) });
    const broken = new PatientClient({ baseUrl: 'http://p', fetchImpl: fakeFetch(500, {}) });
    const unset = new PatientClient({ baseUrl: '' });
    for (const client of [down, broken, unset]) {
      await expect(client.getPatient(ID)).rejects.toMatchObject({ httpStatus: 503, code: 'DEPENDENCY_UNAVAILABLE' });
    }
  });

  it('getPatientsByIds maps lookup failures to null', async () => {
    const fetchImpl = vi.fn(async (url) =>
      String(url).endsWith(ID)
        ? new Response(JSON.stringify({ fullName: 'Jean Mbah' }), { status: 200 })
        : new Response('{}', { status: 404 }));
    const client = new PatientClient({ baseUrl: 'http://p', fetchImpl });
    const result = await client.getPatientsByIds([ID, ID, 'other']);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.get(ID).patientName).toBe('Jean Mbah');
    expect(result.get('other')).toBeNull();
  });
});

describe('IdentityClient.getDoctor', () => {
  it('returns the doctor name for a Doctor user', async () => {
    const client = new IdentityClient({ baseUrl: 'http://id', fetchImpl: fakeFetch(200, { status: 'success', data: { userId: ID, fullName: 'Dr. Ngwa', role: 'DOCTOR' } }) });
    await expect(client.getDoctor(ID)).resolves.toEqual({ doctorId: ID, doctorName: 'Dr. Ngwa' });
  });

  it.each([
    ['missing user', 404, {}],
    ['non-doctor user', 200, { userId: ID, fullName: 'Nurse Joy', role: 'NURSE' }],
  ])('maps %s to 404 DOCTOR_NOT_FOUND', async (_label, status, body) => {
    const client = new IdentityClient({ baseUrl: 'http://id', fetchImpl: fakeFetch(status, body) });
    await expect(client.getDoctor(ID)).rejects.toMatchObject({ httpStatus: 404, code: 'DOCTOR_NOT_FOUND' });
  });

  it('calls identity-svc GET /api/v1/users/{id} with the internal token, not the caller token', async () => {
    const fetchImpl = fakeFetch(200, { status: 'success', data: { userId: ID, fullName: 'Dr. Ngwa', role: 'DOCTOR', isActive: true } });
    const client = new IdentityClient({ baseUrl: 'http://id', internalToken: 'svc-secret', fetchImpl });
    await client.getDoctor(ID, { token: 'nurse-token' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`http://id/api/v1/users/${ID}`);
    expect(init.headers).toMatchObject({ 'x-internal-token': 'svc-secret', 'x-service-name': 'appointment-svc' });
    expect(init.headers.authorization).toBeUndefined();
  });

  it('treats a deactivated doctor as not found', async () => {
    const client = new IdentityClient({ baseUrl: 'http://id', fetchImpl: fakeFetch(200, { userId: ID, fullName: 'Dr. Gone', role: 'DOCTOR', isActive: false }) });
    await expect(client.getDoctor(ID)).rejects.toMatchObject({ code: 'DOCTOR_NOT_FOUND' });
  });

  it('accepts a roles array', async () => {
    const client = new IdentityClient({ baseUrl: 'http://id', fetchImpl: fakeFetch(200, { id: ID, name: 'Dr. A', roles: ['ADMIN', 'DOCTOR'] }) });
    await expect(client.getDoctor(ID)).resolves.toMatchObject({ doctorName: 'Dr. A' });
  });
});
