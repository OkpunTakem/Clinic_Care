import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ACCESS_TOKEN_KEY, API_BASE_URL } from './api';

type Language = 'en' | 'fr';

/** The two screens this module provides; each maps to one action id in portals.ts. */
export type AppointmentMode = 'calendar' | 'queue';

/** Server-side decision status, used to explain availability without guessing. */
export type DecisionStatus = 'ready' | 'proposed' | 'unavailable';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A calendar range is bounded by the contract: at most 31 days of one doctor's (or patient's) appointments. */
const MAX_RANGE_DAYS = 31;

const APPOINTMENT_STATUSES = ['SCHEDULED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;

interface Appointment {
  appointmentId: string;
  patientId?: string;
  patientName?: string | null;
  doctorId?: string;
  appointmentDate?: string;
  timeSlot?: string;
  appointmentType?: string;
  status?: string;
  isWalkIn?: boolean;
  reason?: string | null;
}

interface QueueRow {
  queueEntryId: string;
  appointmentId?: string | null;
  queueNumber?: number;
  position?: number;
  patientDisplay?: string | null;
  appointmentType?: string;
  entryType?: string;
  status?: string;
  checkedInAt?: string;
  estimatedWaitMinutes?: number;
}

const copy = {
  en: {
    calendarEyebrow: 'Appointments',
    calendarTitle: 'Appointment calendar',
    calendarIntro: 'View a doctor’s appointments for one day or a range of up to 31 days.',
    queueEyebrow: 'Queue',
    queueTitle: 'Consultation queue',
    queueIntro: 'See a doctor’s live queue for a clinic day, in the order patients will be called.',
    back: 'Back to workflow',
    privacy: 'Appointments and queue entries are patient information. Open only the clinic day you are working on.',
    // form
    doctorId: 'Doctor ID',
    doctorIdHint: 'The appointment service needs the doctor’s UUID to answer this view.',
    doctorIdHintOptional: 'The appointment service needs the doctor’s UUID to answer this view. Doctors can leave it blank: their own ID comes from the signed-in token.',
    doctorIdPlaceholder: 'e.g. 1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d',
    patientId: 'Patient ID',
    patientIdHint: 'Optional. Narrows the calendar to one patient instead of one doctor.',
    useRange: 'Search a date range instead of a single day',
    date: 'Clinic day',
    from: 'From',
    to: 'To',
    statusFilter: 'Status',
    statusFilterHint: 'Leave blank for every status.',
    allStatuses: 'All statuses',
    load: 'Load',
    loading: 'Loading…',
    searching: 'Loading…',
    // errors
    notApprovedYet: 'The contract marks this operation as proposed. It may not be available yet; confirm with an administrator before relying on it.',
    notInContract: 'This operation is not part of the current Gateway contract, so this screen cannot load data.',
    noToken: 'Your access token is missing. Sign in again to continue.',
    unavailable: 'The appointment service is unavailable. Try again shortly.',
    invalidResponse: 'The appointment service returned an unexpected response.',
    forbidden: 'Your account is not allowed to view this. Ask an administrator for the matching permission.',
    requestFailed: (status: number) => `The appointment service could not complete the request (HTTP ${status}).`,
    doctorRequired: 'Enter the doctor’s ID to load this view.',
    invalidDoctorId: 'Enter a valid doctor ID (UUID).',
    invalidPatientId: 'Enter a valid patient ID (UUID).',
    dateRequired: 'Choose the clinic day to load.',
    rangeRequired: 'Choose both a start and an end date.',
    rangeOrder: 'The end date must be on or after the start date.',
    rangeTooLong: `A range is at most ${MAX_RANGE_DAYS} days. Narrow the dates.`,
    // results
    noSearch: 'Choose a day above and load the calendar.',
    noSearchQueue: 'Choose a clinic day above and load the queue.',
    noResults: 'No appointment matches this view.',
    noQueue: 'Nobody is waiting in this queue on that day.',
    total: 'appointments',
    totalQueue: 'in the queue',
    appointmentId: 'Appointment',
    patient: 'Patient',
    timeSlot: 'Time',
    appointmentDate: 'Date',
    type: 'Type',
    status: 'Status',
    reason: 'Reason',
    walkIn: 'Walk-in',
    // queue columns
    position: 'Position',
    ticket: 'Ticket',
    entryType: 'Entry',
    checkedInAt: 'Checked in',
    estimatedWait: 'Est. wait',
    minutes: 'min',
    unknownPatient: 'Name not available',
    statusLabels: {
      SCHEDULED: 'Scheduled', CHECKED_IN: 'Checked in', IN_PROGRESS: 'In progress', COMPLETED: 'Completed',
      CANCELLED: 'Cancelled', NO_SHOW: 'No show', WAITING: 'Waiting', CALLED: 'Called',
    } as Record<string, string>,
    entryLabels: { APPOINTMENT: 'Appointment', WALK_IN: 'Walk-in' } as Record<string, string>,
  },
  fr: {
    calendarEyebrow: 'Rendez-vous',
    calendarTitle: 'Calendrier des rendez-vous',
    calendarIntro: 'Consultez les rendez-vous d’un médecin pour une journée ou une période de 31 jours maximum.',
    queueEyebrow: 'File d’attente',
    queueTitle: 'File de consultation',
    queueIntro: 'Consultez la file active d’un médecin pour une journée, dans l’ordre d’appel des patients.',
    back: 'Retour au flux de travail',
    privacy: 'Les rendez-vous et la file concernent des patients. Consultez uniquement la journée que vous traitez.',
    doctorId: 'Identifiant du médecin',
    doctorIdHint: 'Le service des rendez-vous exige l’identifiant du médecin pour répondre à cette vue.',
    doctorIdHintOptional: 'Le service des rendez-vous exige l’identifiant du médecin pour répondre à cette vue. Les médecins peuvent le laisser vide : leur propre identifiant vient du jeton connecté.',
    doctorIdPlaceholder: 'ex. 1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d',
    patientId: 'Identifiant du patient',
    patientIdHint: 'Facultatif. Limite le calendrier à un patient plutôt qu’à un médecin.',
    useRange: 'Rechercher une période au lieu d’une journée',
    date: 'Journée',
    from: 'Du',
    to: 'Au',
    statusFilter: 'Statut',
    statusFilterHint: 'Laissez vide pour tous les statuts.',
    allStatuses: 'Tous les statuts',
    load: 'Charger',
    loading: 'Chargement…',
    searching: 'Chargement…',
    notApprovedYet: 'Le contrat marque cette opération comme proposée. Elle peut ne pas encore être disponible ; confirmez auprès d’un administrateur avant de vous y fier.',
    notInContract: 'Cette opération ne figure pas dans le contrat actuel de la passerelle ; cet écran ne peut pas charger de données.',
    noToken: 'Votre jeton d’accès est absent. Reconnectez-vous pour continuer.',
    unavailable: 'Le service des rendez-vous est indisponible. Réessayez bientôt.',
    invalidResponse: 'Le service des rendez-vous a renvoyé une réponse inattendue.',
    forbidden: 'Votre compte n’est pas autorisé à consulter cette vue. Demandez l’autorisation correspondante à un administrateur.',
    requestFailed: (status: number) => `Le service des rendez-vous n’a pas pu traiter la demande (HTTP ${status}).`,
    doctorRequired: 'Saisissez l’identifiant du médecin pour charger cette vue.',
    invalidDoctorId: 'Saisissez un identifiant de médecin valide (UUID).',
    invalidPatientId: 'Saisissez un identifiant de patient valide (UUID).',
    dateRequired: 'Choisissez la journée à charger.',
    rangeRequired: 'Choisissez une date de début et de fin.',
    rangeOrder: 'La date de fin doit être identique ou postérieure à la date de début.',
    rangeTooLong: `Une période couvre ${MAX_RANGE_DAYS} jours au maximum. Resserrez les dates.`,
    noSearch: 'Choisissez une journée ci-dessus et chargez le calendrier.',
    noSearchQueue: 'Choisissez une journée ci-dessus et chargez la file.',
    noResults: 'Aucun rendez-vous ne correspond à cette vue.',
    noQueue: 'Personne n’attend dans cette file ce jour-là.',
    total: 'rendez-vous',
    totalQueue: 'dans la file',
    appointmentId: 'Rendez-vous',
    patient: 'Patient',
    timeSlot: 'Heure',
    appointmentDate: 'Date',
    type: 'Type',
    status: 'Statut',
    reason: 'Motif',
    walkIn: 'Sans rendez-vous',
    position: 'Position',
    ticket: 'Ticket',
    entryType: 'Entrée',
    checkedInAt: 'Arrivée',
    estimatedWait: 'Attente est.',
    minutes: 'min',
    unknownPatient: 'Nom non disponible',
    statusLabels: {
      SCHEDULED: 'Planifié', CHECKED_IN: 'Arrivé', IN_PROGRESS: 'En cours', COMPLETED: 'Terminé',
      CANCELLED: 'Annulé', NO_SHOW: 'Absent', WAITING: 'En attente', CALLED: 'Appelé',
    } as Record<string, string>,
    entryLabels: { APPOINTMENT: 'Rendez-vous', WALK_IN: 'Sans rendez-vous' } as Record<string, string>,
  },
} as const;

type Copy = typeof copy.en;
type Failure = { status: number; code: string; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads an error envelope (`{ status: 'error', error: { code, message } }`) without trusting its shape. */
function readFailure(payload: unknown, status: number, text: Copy): Failure {
  const error = isRecord(payload) && isRecord(payload.error) ? payload.error : {};
  const code = typeof error.code === 'string' ? error.code : '';
  const fallback = status === 403 ? text.forbidden
    : status === 502 || status === 503 || status === 504 ? text.unavailable
      : text.requestFailed(status);
  const message = typeof error.message === 'string' && error.message.trim() ? error.message : fallback;
  return { status, code, message };
}

class AppointmentsRequestError extends Error {
  constructor(readonly failure: Failure) {
    super(failure.message);
  }
}

/**
 * Both endpoints answer `{ status, data, meta }` where `data` is a bare array. Anything else is rejected rather
 * than rendered, so a contract change shows up as a clear error instead of a silently empty table.
 */
async function callApi<T>(path: string, text: Copy, language: Language, signal?: AbortSignal): Promise<T> {
  const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
  if (!token) throw new AppointmentsRequestError({ status: 401, code: 'ERR_UNAUTHENTICATED', message: text.noToken });
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': language,
        Authorization: `Bearer ${token}`,
      },
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new AppointmentsRequestError({ status: 0, code: 'ERR_NETWORK', message: text.unavailable });
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new AppointmentsRequestError(readFailure(payload, response.status, text));
  if (!isRecord(payload) || payload.status !== 'success' || !('data' in payload)) {
    throw new AppointmentsRequestError({ status: response.status, code: 'ERR_INVALID_RESPONSE', message: text.invalidResponse });
  }
  if (!Array.isArray(payload.data)) {
    throw new AppointmentsRequestError({ status: response.status, code: 'ERR_INVALID_RESPONSE', message: text.invalidResponse });
  }
  return payload.data as T;
}

function failureOf(error: unknown, text: Copy): Failure {
  if (error instanceof AppointmentsRequestError) return error.failure;
  return { status: 0, code: '', message: text.invalidResponse };
}

function listAppointments(data: unknown[]): Appointment[] {
  return data.filter(isRecord).flatMap((item) => {
    if (typeof item.appointmentId !== 'string') return [];
    return [{
      appointmentId: item.appointmentId,
      patientId: typeof item.patientId === 'string' ? item.patientId : undefined,
      patientName: typeof item.patientName === 'string' ? item.patientName : null,
      doctorId: typeof item.doctorId === 'string' ? item.doctorId : undefined,
      appointmentDate: typeof item.appointmentDate === 'string' ? item.appointmentDate : undefined,
      timeSlot: typeof item.timeSlot === 'string' ? item.timeSlot : undefined,
      appointmentType: typeof item.appointmentType === 'string' ? item.appointmentType : undefined,
      status: typeof item.status === 'string' ? item.status : undefined,
      isWalkIn: item.isWalkIn === true,
      reason: typeof item.reason === 'string' ? item.reason : null,
    }];
  });
}

function listQueue(data: unknown[]): QueueRow[] {
  return data.filter(isRecord).flatMap((item) => {
    if (typeof item.queueEntryId !== 'string') return [];
    return [{
      queueEntryId: item.queueEntryId,
      appointmentId: typeof item.appointmentId === 'string' ? item.appointmentId : null,
      queueNumber: typeof item.queueNumber === 'number' ? item.queueNumber : undefined,
      position: typeof item.position === 'number' ? item.position : undefined,
      patientDisplay: typeof item.patientDisplay === 'string' ? item.patientDisplay : null,
      appointmentType: typeof item.appointmentType === 'string' ? item.appointmentType : undefined,
      entryType: typeof item.entryType === 'string' ? item.entryType : undefined,
      status: typeof item.status === 'string' ? item.status : undefined,
      checkedInAt: typeof item.checkedInAt === 'string' ? item.checkedInAt : undefined,
      estimatedWaitMinutes: typeof item.estimatedWaitMinutes === 'number' ? item.estimatedWaitMinutes : undefined,
    }];
  });
}

/** Today in clinic-local time, as the date input expects (YYYY-MM-DD). */
function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Whole days between two YYYY-MM-DD values, independent of time zone. */
function daysBetween(from: string, to: string) {
  const day = (value: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000 : NaN;
  };
  return day(to) - day(from);
}

export function formatClinicTime(value: string | null | undefined, language: Language) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleTimeString(language === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function formatClinicDate(value: string | null | undefined, language: Language) {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusLabel(status: string | undefined, text: Copy) {
  if (!status) return '—';
  return text.statusLabels[status.toUpperCase()] ?? status;
}

function statusClass(status: string | undefined) {
  const normalized = (status ?? '').toUpperCase();
  if (['SCHEDULED', 'WAITING'].includes(normalized)) return 'scheduled';
  if (['CHECKED_IN', 'CALLED'].includes(normalized)) return 'checked-in';
  if (['IN_PROGRESS'].includes(normalized)) return 'in-progress';
  if (['COMPLETED'].includes(normalized)) return 'completed';
  if (['CANCELLED', 'NO_SHOW'].includes(normalized)) return 'cancelled';
  return 'unknown';
}

function Alert({ kind, children }: { kind: 'error' | 'warning'; children: React.ReactNode }) {
  if (kind === 'warning') {
    return (
      <div className="attention-banner attention-banner-warning maternity-banner" role="status">
        <span className="attention-symbol" aria-hidden="true">!</span>
        <p>{children}</p>
      </div>
    );
  }
  return <p className="identity-alert identity-alert-error" role="alert">{children}</p>;
}

/**
 * Availability notice. The portal hides a screen whose contract operation is not launchable, so this only
 * appears when the screen is opened directly: it explains the real reason instead of failing silently.
 */
function DecisionNotice({ status, text }: { status: DecisionStatus; text: Copy }) {
  if (status === 'ready') return null;
  return <Alert kind="warning">{status === 'proposed' ? text.notApprovedYet : text.notInContract}</Alert>;
}

interface SearchState {
  from: string;
  to: string;
  doctorId: string;
  patientId: string;
  status: string;
  isRange: boolean;
}

function parseStatusFilter(raw: string) {
  return raw.split(',').map((value) => value.trim().toUpperCase()).filter(Boolean);
}

/** Validates the form and returns either an error message or the query string for the request. */
function buildQuery(search: SearchState, mode: AppointmentMode, text: Copy): { error: string } | { query: string } {
  const doctorId = search.doctorId.trim();
  const patientId = search.patientId.trim();
  if (doctorId && !UUID.test(doctorId)) return { error: text.invalidDoctorId };
  if (patientId && !UUID.test(patientId)) return { error: text.invalidPatientId };

  const params = new URLSearchParams();
  if (doctorId) params.set('doctorId', doctorId);
  if (patientId) params.set('patientId', patientId);

  if (search.isRange) {
    if (!search.from || !search.to) return { error: text.rangeRequired };
    const span = daysBetween(search.from, search.to);
    if (!Number.isFinite(span) || span < 0) return { error: text.rangeOrder };
    // The contract caps a range at 31 days: from and to inclusive is 32 calendar days when they are 31 apart.
    if (span > MAX_RANGE_DAYS - 1) return { error: text.rangeTooLong };
    params.set('from', search.from);
    params.set('to', search.to);
  } else {
    if (!search.from) return { error: text.dateRequired };
    params.set('date', search.from);
  }

  // Only the calendar documents a status filter; the queue view has no such parameter.
  if (mode === 'calendar') {
    const statuses = parseStatusFilter(search.status);
    if (statuses.length) params.set('status', statuses.join(','));
  }
  return { query: params.toString() };
}

export function AppointmentsPage({
  language,
  mode,
  backTo,
  decisionStatus = 'ready',
  canLeaveDoctorIdBlank = false,
}: {
  language: Language;
  mode: AppointmentMode;
  backTo: string;
  decisionStatus?: DecisionStatus;
  canLeaveDoctorIdBlank?: boolean;
}) {
  const text = copy[language];
  const [search, setSearch] = useState<SearchState>({
    from: today(),
    to: today(),
    doctorId: '',
    patientId: '',
    status: '',
    isRange: false,
  });
  const [submitted, setSubmitted] = useState<{ query: string; mode: AppointmentMode } | null>(null);
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [queue, setQueue] = useState<QueueRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isQueue = mode === 'queue';
  const title = isQueue ? text.queueTitle : text.calendarTitle;

  useEffect(() => {
    if (!submitted) return undefined;
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setError('');
      setAppointments(null);
      setQueue(null);
      const path = submitted?.mode === 'queue' ? '/api/v1/queue' : '/api/v1/appointments';
      try {
        const data = await callApi<unknown[]>(`${path}?${submitted?.query}`, text, language, controller.signal);
        if (!active) return;
        if (submitted?.mode === 'queue') setQueue(listQueue(data));
        else setAppointments(listAppointments(data));
      } catch (requestError) {
        if (active && !controller.signal.aborted) setError(failureOf(requestError, text).message);
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [language, submitted, text]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const built = buildQuery(search, mode, text);
    if ('error' in built) {
      setError(built.error);
      setSubmitted(null);
      setAppointments(null);
      setQueue(null);
      return;
    }
    setError('');
    setSubmitted({ query: built.query, mode });
  }

  function update(patch: Partial<SearchState>) {
    setSearch((current) => ({ ...current, ...patch }));
  }

  const doctorHint = canLeaveDoctorIdBlank ? text.doctorIdHintOptional : text.doctorIdHint;

  return (
    <div className="portal-workspace patient-search-workspace appointments-workspace page-enter">
      <Link to={backTo} className="portal-back-link">← {text.back}</Link>
      <header className="portal-section-heading workspace-heading patient-search-heading">
        <div>
          <p className="eyebrow">{isQueue ? text.queueEyebrow : text.calendarEyebrow}</p>
          <h1>{title}</h1>
          <p>{isQueue ? text.queueIntro : text.calendarIntro}</p>
        </div>
      </header>

      <section className="patient-search-panel admin-panel" aria-label={title}>
        <p className="patient-search-privacy">{text.privacy}</p>
        <DecisionNotice status={decisionStatus} text={text} />

        <form className="patient-search-form appointments-form" onSubmit={submit}>
          <label htmlFor="appointments-doctor-id">
            <span>{text.doctorId}</span>
            <input
              id="appointments-doctor-id"
              autoComplete="off"
              placeholder={text.doctorIdPlaceholder}
              value={search.doctorId}
              onChange={(event) => update({ doctorId: event.target.value })}
              aria-describedby="appointments-doctor-hint"
            />
          </label>
          <p id="appointments-doctor-hint" className="patient-search-hint">{doctorHint}</p>

          <label htmlFor="appointments-patient-id">
            <span>{text.patientId}</span>
            <input
              id="appointments-patient-id"
              autoComplete="off"
              value={search.patientId}
              onChange={(event) => update({ patientId: event.target.value })}
              aria-describedby="appointments-patient-hint"
            />
          </label>
          <p id="appointments-patient-hint" className="patient-search-hint">{text.patientIdHint}</p>

          <label className="appointments-toggle" htmlFor="appointments-range">
            <input
              id="appointments-range"
              type="checkbox"
              checked={search.isRange}
              onChange={(event) => update({ isRange: event.target.checked })}
            />
            <span>{text.useRange}</span>
          </label>

          {search.isRange ? (
            <>
              <label htmlFor="appointments-from">
                <span>{text.from}</span>
                <input
                  id="appointments-from"
                  type="date"
                  value={search.from}
                  onChange={(event) => update({ from: event.target.value })}
                />
              </label>
              <label htmlFor="appointments-to">
                <span>{text.to}</span>
                <input
                  id="appointments-to"
                  type="date"
                  value={search.to}
                  onChange={(event) => update({ to: event.target.value })}
                />
              </label>
            </>
          ) : (
            <label htmlFor="appointments-date">
              <span>{text.date}</span>
              <input
                id="appointments-date"
                type="date"
                value={search.from}
                onChange={(event) => update({ from: event.target.value })}
              />
            </label>
          )}

          {!isQueue && (
            <label htmlFor="appointments-status">
              <span>{text.statusFilter}</span>
              <select
                id="appointments-status"
                value={search.status}
                onChange={(event) => update({ status: event.target.value })}
              >
                <option value="">{text.allStatuses}</option>
                {APPOINTMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>{statusLabel(status, text)}</option>
                ))}
              </select>
            </label>
          )}

          <button type="submit" className="button button-primary" disabled={loading}>
            {loading ? text.loading : text.load}
          </button>
        </form>

        {error && <Alert kind="error">{error}</Alert>}
        {loading && <p className="admin-loading" role="status">{text.searching}</p>}

        {!isQueue && appointments && (
          <>
            <div className="patient-search-results-summary" role="status">
              <strong>{appointments.length}</strong> {text.total}
            </div>
            <div className="admin-table-scroll">
              <table className="admin-users-table appointments-table">
                <thead>
                  <tr>
                    <th>{text.date}</th>
                    <th>{text.timeSlot}</th>
                    <th>{text.patient}</th>
                    <th>{text.type}</th>
                    <th>{text.status}</th>
                    <th>{text.reason}</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.map((appointment) => (
                    <tr key={appointment.appointmentId}>
                      <td>{formatClinicDate(appointment.appointmentDate, language)}</td>
                      <td><strong>{appointment.timeSlot ?? '—'}</strong></td>
                      <td>
                        <strong>{appointment.patientName ?? text.unknownPatient}</strong>
                        {appointment.isWalkIn && <small>{text.walkIn}</small>}
                      </td>
                      <td>{appointment.appointmentType ?? '—'}</td>
                      <td>
                        <span className={`status-pill status-${statusClass(appointment.status)}`}>
                          {statusLabel(appointment.status, text)}
                        </span>
                      </td>
                      {/* Reason is clinical and is null for accounts the service does not share it with. */}
                      <td>{appointment.reason ?? '—'}</td>
                    </tr>
                  ))}
                  {!appointments.length && (
                    <tr><td colSpan={6} className="admin-empty">{text.noResults}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {isQueue && queue && (
          <>
            <div className="patient-search-results-summary" role="status">
              <strong>{queue.length}</strong> {text.totalQueue}
            </div>
            <div className="admin-table-scroll">
              <table className="admin-users-table appointments-table">
                <thead>
                  <tr>
                    <th>{text.position}</th>
                    <th>{text.ticket}</th>
                    <th>{text.patient}</th>
                    <th>{text.entryType}</th>
                    <th>{text.type}</th>
                    <th>{text.status}</th>
                    <th>{text.checkedInAt}</th>
                    <th>{text.estimatedWait}</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((row) => (
                    <tr key={row.queueEntryId}>
                      <td>{row.position ?? '—'}</td>
                      <td>{row.queueNumber ?? '—'}</td>
                      {/* The service shortens names for shared screens; it sends a display name, not a full one. */}
                      <td><strong>{row.patientDisplay ?? text.unknownPatient}</strong></td>
                      <td>{row.entryType ? text.entryLabels[row.entryType.toUpperCase()] ?? row.entryType : '—'}</td>
                      <td>{row.appointmentType ?? '—'}</td>
                      <td>
                        <span className={`status-pill status-${statusClass(row.status)}`}>
                          {statusLabel(row.status, text)}
                        </span>
                      </td>
                      <td>{formatClinicTime(row.checkedInAt, language)}</td>
                      <td>{typeof row.estimatedWaitMinutes === 'number' ? `${row.estimatedWaitMinutes} ${text.minutes}` : '—'}</td>
                    </tr>
                  ))}
                  {!queue.length && (
                    <tr><td colSpan={8} className="admin-empty">{text.noQueue}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {!submitted && !loading && !error && (
          <p className="patient-search-empty">{isQueue ? text.noSearchQueue : text.noSearch}</p>
        )}
      </section>
    </div>
  );
}
