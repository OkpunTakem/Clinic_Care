// WHAT: Implements registration, search, update, and lifecycle business rules.
// COVERS: CMP-PAT-001..009, CMP-PAT-014, BR-PAT-01..04, OPEN(DEC-PAT-06, DEC-PAT-07)
// USES: patient models, domain validators, presenters, and clock
import { randomUUID } from 'node:crypto';
import { detectDuplicates } from '../domain/duplicate-detector.js';
import { validateRegistration, validateUpdate, validateDeactivate } from '../domain/patient-schema.js';
import { createPatient, applyUpdate, deactivate } from '../domain/patient.js';
import { normalizeName, normalizePhone } from '../domain/normalize.js';
import { buildClinicId, isValidClinicId, yearInTimezone } from '../domain/clinic-id.js';
import { AppError } from '../domain/errors.js';
import { systemClock } from '../lib/clock.js';
import { can } from '../config/role-policy.js';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
function parseSearchDob(value) {
  const date = /^\d{2}\/\d{2}\/\d{4}$/.test(value) ? `${value.slice(6)}-${value.slice(3, 5)}-${value.slice(0, 2)}` : value;
  if (!datePattern.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return date;
}
export function createPatientService({ models, config, clock = systemClock, logger = { error() {} } }) {
  async function audit(action, actor, resourceId, details = {}, outcome = 'SUCCESS') {
    await models.accessAudit.insert({
      userId: actor?.sub ?? actor?.userId ?? '00000000-0000-4000-8000-000000000000',
      role: actor?.role ?? 'SYSTEM', action, resourceType: 'PATIENT',
      resourceId: resourceId ?? null, sourceIp: actor?.ip ?? '127.0.0.1',
      outcome, details, correlationId: actor?.requestId ?? null, occurredAt: clock.now().toISOString()
    });
  }
  async function register(input, actor = {}, options = {}) {
    const fields = validateRegistration(input, { now: clock.now(), maxAge: config.dobMaxAgeYears, timeZone: config.clinicTimezone });
    const candidates = await models.patient.findDuplicates(fields);
    const resolution = input.duplicateResolution;
    if (candidates.length) {
      if (!resolution) throw new AppError('ERR_DUPLICATE_CANDIDATES', 'Possible matching records exist.', {
        details: { candidates: detectDuplicates(fields, candidates).map((candidate) => ({
          patientId: candidate.patientId, clinicId: candidate.clinicId, firstName: candidate.firstName,
          lastName: candidate.lastName, dateOfBirth: candidate.dateOfBirth, phoneNumber: candidate.phoneNumber,
          status: candidate.status, matchReasons: candidate.matchReasons
        })) }
      });
      await audit('DUPLICATE_DECISION', actor, null, { candidateIds: candidates.map((row) => row.patientId), decision: resolution.decision });
      if (['MERGE', 'LINK'].includes(resolution.decision)) throw new AppError('ERR_NOT_IMPLEMENTED', 'This operation is not available.');
      if (resolution.decision === 'USE_EXISTING') {
        const found = candidates.find((row) => row.patientId === resolution.existingPatientId);
        if (!found) throw new AppError('ERR_VALIDATION', 'Selected record is not a candidate.');
        return { patient: found, existing: true };
      }
      if (resolution.decision !== 'PROCEED_AS_NEW' || resolution.confirmedDistinctPerson !== true) {
        throw new AppError('ERR_VALIDATION', 'Confirm that this is a different person.');
      }
    }
    try {
      const createWithin = async (tx) => {
        const date = clock.now();
        const year = yearInTimezone(date, config.clinicTimezone);
        const sequence = await tx.clinicIdCounter.next(year);
        const clinicId = buildClinicId(year, sequence);
        const patient = createPatient(fields, { clock, patientId: randomUUID(), clinicId, actorId: actor.sub, channel: options.channel ?? 'CLINIC_DESK', clinicIdAssignedAt: options.clinicIdAssignedAt, provisionalPatientId: options.provisionalPatientId });
        const created = await tx.patient.insert(patient);
        const eventId = randomUUID();
        await tx.outboxEvent.insert({ eventId, eventName: 'patient.registered', createdAt: date.toISOString(), payload: { eventId, eventName: 'patient.registered', version: 1, occurredAt: date.toISOString(), patientId: created.patientId, clinicId } });
        if (options.audit !== false) await tx.accessAudit.insert({
          userId: actor.sub ?? '00000000-0000-4000-8000-000000000000', role: actor.role ?? 'SYSTEM',
          action: 'PATIENT_REGISTER', resourceType: 'PATIENT', resourceId: created.patientId,
          sourceIp: actor.ip ?? '127.0.0.1', outcome: 'SUCCESS', details: {}, correlationId: actor.requestId ?? null
        });
        return created;
      };
      const saved = options.tx ? await createWithin(options.tx) : await models.withTransaction(createWithin);
      return { patient: saved, existing: false };
    } catch (error) {
      logger.error({ errorType: error.name, errorCode: error.code ?? 'ERR_INTERNAL' }, 'Patient registration failed');
      if (error.code === 'ERR_VALIDATION') throw error;
      throw new AppError('ERR_ID_GENERATION_FAILED', 'Unable to register patient.');
    }
  }
  function detectQuery(q) {
    const query = String(q ?? '').trim();
    if (/^CC-\d{4}-\d{6}-\d$/i.test(query)) {
      if (!isValidClinicId(query)) throw new AppError('ERR_INVALID_CLINIC_ID_CHECK_DIGIT', 'The clinic identifier check digit is invalid.');
      return { type: 'clinicId', criteria: { clinicId: query.toUpperCase() } };
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(query)) return { type: 'patientId', criteria: { patientId: query } };
    const phone = normalizePhone(query);
    if (phone) return { type: 'phone', criteria: { phone } };
    const dob = parseSearchDob(query);
    if (dob) return { type: 'dob', criteria: { dob } };
    if (query.length < 3) throw new AppError('ERR_VALIDATION', 'Search text must contain at least three characters.', { fields: [{ field: 'q', code: 'TOO_SHORT', message: 'Enter at least three characters.' }] });
    return { type: 'name', criteria: { name: normalizeName(query) } };
  }
  return {
    register,
    async get(patientId, actor) {
      const row = await models.patient.getById(patientId);
      if (!row) throw new AppError('ERR_NOT_FOUND', 'Patient not found.');
      await audit('PATIENT_VIEW', actor, patientId);
      return row;
    },
    async validateForAppointment(patientId, actor) {
      const row = await models.patient.getById(patientId);
      const active = row?.status === 'ACTIVE';
      await audit('APPOINTMENT_PATIENT_VALIDATION', actor, patientId, { active }, active ? 'SUCCESS' : 'FAILURE');
      if (!active) throw new AppError('ERR_NOT_FOUND', 'Patient does not exist or is not active.');
      return { active: true };
    },
    async search(query = {}, actor = {}) {
      const criteria = {};
      let queryType = 'combined';
      if (query.q) {
        const detected = detectQuery(query.q); queryType = detected.type;
        if (detected.type === 'patientId' && !can(actor.role, 'uuidSearch')) throw new AppError('ERR_FORBIDDEN', 'You are not allowed to search by patient identifier.');
        Object.assign(criteria, detected.criteria);
      }
      if (query.clinicId) {
        if (!/^CC-\d{4}-\d{6}-\d$/i.test(query.clinicId)) throw new AppError('ERR_VALIDATION', 'Invalid clinic identifier.');
        if (!isValidClinicId(query.clinicId)) throw new AppError('ERR_INVALID_CLINIC_ID_CHECK_DIGIT', 'The clinic identifier check digit is invalid.');
        criteria.clinicId = query.clinicId.toUpperCase();
      }
      if (query.phone) {
        criteria.phone = normalizePhone(query.phone);
        if (!criteria.phone) throw new AppError('ERR_VALIDATION', 'Invalid phone number.', { fields: [{ field: 'phone', code: 'INVALID_FORMAT', message: 'Invalid phone number.' }] });
      }
      if (query.dob) {
        criteria.dob = parseSearchDob(query.dob);
        if (!criteria.dob) throw new AppError('ERR_VALIDATION', 'Invalid date of birth.', { fields: [{ field: 'dob', code: 'INVALID_FORMAT', message: 'Invalid date.' }] });
      }
      if (!Object.keys(criteria).length) throw new AppError('ERR_VALIDATION', 'At least one search criterion is required.');
      const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
      const pageSize = Math.min(config.searchMaxPageSize, Math.max(1, Number.parseInt(query.pageSize ?? '20', 10) || 20));
      const found = await models.patient.search({ ...criteria, page, pageSize });
      await audit('PATIENT_SEARCH', actor, null, { queryType, resultCount: found.total });
      return { ...found, page, pageSize, queryType };
    },
    async update(patientId, input, actor) {
      const fields = validateUpdate(input);
      const updated = await models.withTransaction(async (tx) => {
        const existing = await tx.patient.getById(patientId);
        if (!existing) throw new AppError('ERR_NOT_FOUND', 'Patient not found.');
        const change = applyUpdate(existing, fields, { clock });
        if (!change.changedFields.length) return existing;
        const row = await tx.patient.update(patientId, change.patient);
        await tx.patientAuditHistory.insert({ patientId, changedBy: actor.sub, changeType: 'STAFF_UPDATE', previousValues: change.previousValues, newValues: change.newValues, changedAt: clock.now().toISOString() });
        const eventId = randomUUID();
        await tx.outboxEvent.insert({ eventId, eventName: 'patient.updated', payload: { eventId, eventName: 'patient.updated', version: 1, occurredAt: clock.now().toISOString(), patientId, clinicId: row.clinicId, changedFields: change.changedFields } });
        return row;
      });
      await audit('PATIENT_UPDATE', actor, patientId);
      return updated;
    },
    async deactivate(patientId, input, actor) {
      if (!can(actor.role, 'deactivate')) throw new AppError('ERR_FORBIDDEN', 'Only administrators may deactivate patients.');
      const fields = validateDeactivate(input);
      return models.withTransaction(async (tx) => {
        const existing = await tx.patient.getById(patientId);
        if (!existing) throw new AppError('ERR_NOT_FOUND', 'Patient not found.');
        const row = deactivate(existing, fields.status, fields.deactivationReason, { clock });
        const saved = await tx.patient.update(patientId, row);
        await tx.patientAuditHistory.insert({ patientId, changedBy: actor.sub, changeType: 'DEACTIVATION', previousValues: { status: existing.status }, newValues: { status: row.status, deactivationReason: row.deactivationReason }, changedAt: clock.now().toISOString() });
        const eventId = randomUUID();
        await tx.outboxEvent.insert({ eventId, eventName: 'patient.updated', payload: { eventId, eventName: 'patient.updated', version: 1, occurredAt: clock.now().toISOString(), patientId, clinicId: row.clinicId, changedFields: ['status'] } });
        await tx.accessAudit.insert({ userId: actor.sub, role: actor.role, action: 'PATIENT_DEACTIVATE', resourceType: 'PATIENT', resourceId: patientId, sourceIp: actor.ip ?? '127.0.0.1', outcome: 'SUCCESS', details: {}, correlationId: actor.requestId ?? null });
        return saved;
      });
    },
    async barcode(patientId, actor) {
      const row = await this.get(patientId, actor);
      return { clinicId: row.clinicId, fullName: `${row.firstName} ${row.lastName}`, dateOfBirth: row.dateOfBirth, barcode: { format: 'CODE_128', value: row.clinicId } };
    },
    async setPhoto(patientId, photoUrl, actor) {
      const row = await models.patient.setPhoto(patientId, photoUrl);
      if (!row) throw new AppError('ERR_NOT_FOUND', 'Patient not found.');
      await audit('PATIENT_PHOTO_SET', actor, patientId);
      return row;
    },
    async audit(action, actor, patientId, details = {}, outcome = 'SUCCESS') { return audit(action, actor, patientId, details, outcome); }
  };
}
