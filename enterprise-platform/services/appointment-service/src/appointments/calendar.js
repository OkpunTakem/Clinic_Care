import { ROLES } from '../auth/permissions.js';
import { forbidden, validationError } from '../http/errors.js';
import { Errors, isDate, isUuid } from '../http/validate.js';
import { daysBetween } from '../time.js';
import { APPOINTMENT_STATUSES, toAppointment } from './model.js';

export const MAX_RANGE_DAYS = 31;

/**
 * Parses GET /api/appointments query params (INT-APT-02).
 *
 * - Doctor: doctorId is auto-filled from the JWT; asking for another doctor is 403.
 * - Nurse/Cashier: doctorId is required; Nurse may instead pass patientId
 *   for the check-in appointment lookup. Cashier must provide doctorId.
 * - Either `date`, or `from` + `to` spanning at most 31 days inclusive.
 */
export function parseCalendarQuery(query, user) {
  const e = new Errors();
  const isDoctor = user.role === ROLES.DOCTOR;
  let doctorId = typeof query.doctorId === 'string' ? query.doctorId.toLowerCase() : undefined;
  const patientId = typeof query.patientId === 'string' ? query.patientId.toLowerCase() : undefined;

  if (isDoctor) {
    if (doctorId && doctorId !== user.userId) throw forbidden('Doctors can only view their own schedule');
    doctorId = user.userId;
  }
  if (doctorId !== undefined && !isUuid(doctorId)) e.add('doctorId', 'must be a UUID');
  if (patientId !== undefined) {
    if (user.role !== ROLES.NURSE) e.add('patientId', 'filter is only available to Nurse');
    else if (!isUuid(patientId)) e.add('patientId', 'must be a UUID');
  }
  if (!doctorId && !patientId) e.add('doctorId', 'is required');

  let from;
  let to;
  if (query.date !== undefined) {
    if (query.from !== undefined || query.to !== undefined) e.add('date', 'use either date or from/to, not both');
    else if (!isDate(query.date)) e.add('date', 'must be a valid YYYY-MM-DD date');
    else from = to = query.date;
  } else if (query.from !== undefined || query.to !== undefined) {
    if (!isDate(query.from)) e.add('from', 'must be a valid YYYY-MM-DD date');
    if (!isDate(query.to)) e.add('to', 'must be a valid YYYY-MM-DD date');
    if (isDate(query.from) && isDate(query.to)) {
      const span = daysBetween(query.from, query.to) + 1;
      if (span < 1) e.add('to', 'must not be before from');
      else if (span > MAX_RANGE_DAYS) e.add('to', `range must be at most ${MAX_RANGE_DAYS} days`);
      else ({ from, to } = query);
    }
  } else {
    e.add('date', 'date, or from and to, is required');
  }

  let statuses;
  if (query.status !== undefined) {
    statuses = String(query.status).split(',').map((s) => s.trim()).filter(Boolean);
    const bad = statuses.filter((s) => !APPOINTMENT_STATUSES.includes(s));
    if (bad.length) e.add('status', `unknown status: ${bad.join(', ')}`);
  }

  if (e.any) throw validationError(e.list);
  return { doctorId, patientId, from, to, statuses };
}

/** Runs the calendar query and adds patientName from the Patient Service. */
export async function listAppointments({ pool, patientClient }, filter, user, token) {
  const where = ['appointment_date BETWEEN $1 AND $2'];
  const params = [filter.from, filter.to];
  if (filter.doctorId) {
    params.push(filter.doctorId);
    where.push(`doctor_id = $${params.length}`);
  }
  if (filter.patientId) {
    params.push(filter.patientId);
    where.push(`patient_id = $${params.length}`);
  }
  if (filter.statuses?.length) {
    params.push(filter.statuses);
    where.push(`status = ANY($${params.length}::appointment_status[])`);
  }

  const { rows } = await pool.query(
    `SELECT * FROM appointments WHERE ${where.join(' AND ')}
      ORDER BY appointment_date, time_slot, created_at`,
    params,
  );

  const patients = rows.length && user.role !== ROLES.CASHIER
    ? await patientClient.getPatientsByIds(rows.map((r) => r.patient_id), { token })
    : new Map();

  return rows.map((row) => {
    const a = toAppointment(row);
    if (user.role === ROLES.CASHIER) {
      return {
        appointmentDate: a.appointmentDate,
        timeSlot: a.timeSlot,
        appointmentType: a.appointmentType,
        status: a.status,
      };
    }
    return {
      appointmentId: a.appointmentId,
      patientId: a.patientId,
      patientName: patients.get(a.patientId)?.patientName ?? null,
      doctorId: a.doctorId,
      appointmentDate: a.appointmentDate,
      timeSlot: a.timeSlot,
      appointmentType: a.appointmentType,
      status: a.status,
      isWalkIn: a.isWalkIn,
      reason: a.reason,
    };
  });
}
