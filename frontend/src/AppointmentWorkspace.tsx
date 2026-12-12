import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ACCESS_TOKEN_KEY, API_BASE_URL } from './api';

type Language = 'en' | 'fr';
type CalendarView = 'day' | 'week' | 'month';

interface AppointmentRow {
  appointmentId?: string;
  patientName?: string | null;
  appointmentDate: string;
  timeSlot: string;
  appointmentType: string;
  status: string;
  isWalkIn?: boolean;
}

interface QueueRow {
  queueEntryId: string;
  queueNumber: number;
  position: number;
  patientDisplay: string | null;
  appointmentType: string;
  entryType: string;
  status: string;
  checkedInAt: string;
  estimatedWaitMinutes: number;
}

const copy = {
  en: {
    back: 'Back to work area',
    calendarTitle: 'Appointment calendar',
    calendarIntro: 'Review scheduled visits by day, week, or month.',
    queueTitle: 'Consultation queue',
    queueIntro: 'Review today’s patients in queue order. Updates arrive automatically when connected; refresh manually if live updates are unavailable.',
    view: 'Calendar view',
    day: 'Day',
    week: 'Week',
    month: 'Month',
    date: 'Date',
    doctorId: 'Doctor ID',
    doctorIdHint: 'Enter the doctor’s ID; a searchable staff directory is not available here yet. Doctors see their own schedule automatically.',
    doctorIdRequired: 'Enter a valid doctor UUID.',
    dateRequired: 'Choose a valid date.',
    status: 'Appointment status',
    allStatuses: 'All statuses',
    showAppointments: 'Show appointments',
    refreshQueue: 'Load / refresh queue',
    loading: 'Loading…',
    appointments: 'Appointments',
    noAppointments: 'No appointments found for this period.',
    chooseFilters: 'Choose the date and filters, then show appointments.',
    queue: 'Queue',
    noQueue: 'No patients are currently in this queue for the selected date.',
    chooseQueue: 'Choose a date and doctor, then load the queue.',
    queueNumber: 'Queue no.',
    position: 'Position',
    patient: 'Patient',
    visitType: 'Visit type',
    entryType: 'Entry',
    state: 'Status',
    checkedIn: 'Checked in',
    estimatedWait: 'Estimated wait',
    appointmentId: 'Appointment ID',
    queueEntryId: 'Queue entry ID',
    minutes: 'min',
    walkIn: 'Walk-in',
    patientUnavailable: 'Patient name unavailable',
    updated: 'Last updated',
    streamConnecting: 'Connecting to live queue updates…',
    liveUpdates: 'Live queue updates connected.',
    manualRefreshFallback: 'Live updates are unavailable. Use refresh to load the latest queue.',
    networkError: 'Could not reach the Appointment Service. Check your connection and try again.',
    missingToken: 'Sign in again to view appointment information.',
    invalidResponse: 'The Appointment Service returned an unexpected response.',
    requestError: 'The Appointment Service returned an error.',
    statusScheduled: 'Scheduled',
    statusCheckedIn: 'Checked in',
    statusInProgress: 'In progress',
    statusCompleted: 'Completed',
    statusCancelled: 'Cancelled',
    statusNoShow: 'No-show',
    dayNames: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
  fr: {
    back: "Retour à l'espace de travail",
    calendarTitle: 'Calendrier des rendez-vous',
    calendarIntro: 'Consultez les visites planifiées par jour, semaine ou mois.',
    queueTitle: 'File de consultation',
    queueIntro: 'Consultez les patients dans l’ordre de la file. Les mises à jour arrivent automatiquement lorsque la connexion est disponible ; actualisez manuellement si nécessaire.',
    view: 'Vue du calendrier',
    day: 'Jour',
    week: 'Semaine',
    month: 'Mois',
    date: 'Date',
    doctorId: 'ID du médecin',
    doctorIdHint: 'Saisissez l’ID du médecin. L’annuaire du personnel n’est pas encore disponible ici. Les médecins voient automatiquement leur propre agenda.',
    doctorIdRequired: 'Saisissez un UUID de médecin valide.',
    dateRequired: 'Choisissez une date valide.',
    status: 'Statut du rendez-vous',
    allStatuses: 'Tous les statuts',
    showAppointments: 'Afficher les rendez-vous',
    refreshQueue: 'Charger / actualiser la file',
    loading: 'Chargement…',
    appointments: 'Rendez-vous',
    noAppointments: 'Aucun rendez-vous pour cette période.',
    chooseFilters: 'Choisissez la date et les filtres, puis affichez les rendez-vous.',
    queue: 'File',
    noQueue: 'Aucun patient dans cette file pour la date sélectionnée.',
    chooseQueue: 'Choisissez une date et un médecin, puis chargez la file.',
    queueNumber: 'N° de file',
    position: 'Position',
    patient: 'Patient',
    visitType: 'Type de visite',
    entryType: 'Entrée',
    state: 'Statut',
    checkedIn: 'Arrivée',
    estimatedWait: "Attente estimée",
    appointmentId: 'ID du rendez-vous',
    queueEntryId: 'ID de la file',
    minutes: 'min',
    walkIn: 'Sans rendez-vous',
    patientUnavailable: 'Nom du patient indisponible',
    updated: 'Dernière actualisation',
    streamConnecting: 'Connexion aux mises à jour en direct…',
    liveUpdates: 'Mises à jour en direct connectées.',
    manualRefreshFallback: 'Les mises à jour en direct sont indisponibles. Actualisez pour charger la file.',
    networkError: "Impossible de joindre le service des rendez-vous. Vérifiez la connexion puis réessayez.",
    missingToken: 'Reconnectez-vous pour consulter les rendez-vous.',
    invalidResponse: 'Le service des rendez-vous a renvoyé une réponse inattendue.',
    requestError: 'Le service des rendez-vous a renvoyé une erreur.',
    statusScheduled: 'Planifié',
    statusCheckedIn: 'Arrivé',
    statusInProgress: 'En cours',
    statusCompleted: 'Terminé',
    statusCancelled: 'Annulé',
    statusNoShow: 'Absent',
    dayNames: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
  },
} as const;

const APPOINTMENT_STATUSES = [
  'SCHEDULED',
  'CHECKED_IN',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function clinicToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Douala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function dateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateFromString(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dateString(dateFromString(value)) === value;
}

function getDateRange(date: string, view: CalendarView): { from: string; to: string } {
  if (view === 'day') return { from: date, to: date };
  const start = dateFromString(date);
  if (view === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return { from: dateString(start), to: dateString(end) };
  }
  const first = new Date(start.getFullYear(), start.getMonth(), 1, 12);
  const last = new Date(start.getFullYear(), start.getMonth() + 1, 0, 12);
  return { from: dateString(first), to: dateString(last) };
}

function parseAppointment(value: unknown, isCashier: boolean): AppointmentRow | null {
  if (!isRecord(value)
    || typeof value.appointmentDate !== 'string'
    || typeof value.timeSlot !== 'string'
    || typeof value.appointmentType !== 'string'
    || typeof value.status !== 'string') return null;
  const operationalFields = {
    appointmentDate: value.appointmentDate,
    timeSlot: value.timeSlot,
    appointmentType: value.appointmentType,
    status: value.status,
  };
  if (isCashier) return operationalFields;
  if (typeof value.appointmentId !== 'string'
    || typeof value.isWalkIn !== 'boolean'
    || (value.patientName !== null && typeof value.patientName !== 'string')) return null;
  return {
    ...operationalFields,
    appointmentId: value.appointmentId,
    patientName: value.patientName,
    isWalkIn: value.isWalkIn,
  };
}

function parseQueueRow(value: unknown): QueueRow | null {
  if (!isRecord(value)
    || typeof value.queueEntryId !== 'string'
    || typeof value.queueNumber !== 'number'
    || typeof value.position !== 'number'
    || typeof value.appointmentType !== 'string'
    || typeof value.entryType !== 'string'
    || typeof value.status !== 'string'
    || typeof value.checkedInAt !== 'string'
    || typeof value.estimatedWaitMinutes !== 'number'
    || (value.patientDisplay !== null && typeof value.patientDisplay !== 'string')) return null;
  return {
    queueEntryId: value.queueEntryId,
    queueNumber: value.queueNumber,
    position: value.position,
    patientDisplay: value.patientDisplay,
    appointmentType: value.appointmentType,
    entryType: value.entryType,
    status: value.status,
    checkedInAt: value.checkedInAt,
    estimatedWaitMinutes: value.estimatedWaitMinutes,
  };
}

async function responseData<T>(response: Response, parseItem: (value: unknown) => T | null, invalidResponse: string): Promise<T[]> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) throw new Error(`Request failed (HTTP ${response.status}).`);
    throw new Error(invalidResponse);
  }

  if (!response.ok) {
    const error = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
    const message = typeof error?.message === 'string' ? error.message : `Request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }

  const data = isRecord(payload) ? payload.data : undefined;
  if (!Array.isArray(data)) throw new Error(invalidResponse);
  const rows: T[] = [];
  for (const item of data) {
    const row = parseItem(item);
    if (row === null) throw new Error(invalidResponse);
    rows.push(row);
  }
  return rows;
}

function appointmentStatus(status: string, t: typeof copy.en | typeof copy.fr): string {
  const labels: Record<string, string> = {
    SCHEDULED: t.statusScheduled,
    CHECKED_IN: t.statusCheckedIn,
    IN_PROGRESS: t.statusInProgress,
    COMPLETED: t.statusCompleted,
    CANCELLED: t.statusCancelled,
    NO_SHOW: t.statusNoShow,
  };
  return labels[status] ?? status;
}

function formattedDate(value: string, language: Language, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-GB', {
    ...options,
    timeZone: 'Africa/Douala',
  }).format(dateFromString(value));
}

function formattedClinicTime(value: string, language: Language): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-GB', {
    timeZone: 'Africa/Douala',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function AppointmentWorkspacePage({
  language,
  mode,
  isDoctor,
  isCashier,
  backTo,
}: {
  language: Language;
  mode: 'calendar' | 'queue';
  isDoctor: boolean;
  isCashier: boolean;
  backTo: string;
}) {
  return mode === 'calendar'
    ? <AppointmentCalendar language={language} isDoctor={isDoctor} isCashier={isCashier} backTo={backTo} />
    : <ConsultationQueue language={language} isDoctor={isDoctor} backTo={backTo} />;
}

function AppointmentCalendar({
  language,
  isDoctor,
  isCashier,
  backTo,
}: {
  language: Language;
  isDoctor: boolean;
  isCashier: boolean;
  backTo: string;
}) {
  const t = copy[language];
  const [selectedDate, setSelectedDate] = useState(clinicToday);
  const [view, setView] = useState<CalendarView>('day');
  const [doctorId, setDoctorId] = useState('');
  const [status, setStatus] = useState('');
  const [appointments, setAppointments] = useState<AppointmentRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const appointmentRequestSequence = useRef(0);

  function invalidateAppointments() {
    appointmentRequestSequence.current += 1;
    setAppointments(null);
    setLoading(false);
    setError('');
  }

  async function loadAppointments(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestSequence = ++appointmentRequestSequence.current;
    setError('');
    if (!isValidDate(selectedDate)) {
      setError(t.dateRequired);
      return;
    }
    if (!isDoctor && !isUuid(doctorId.trim())) {
      setError(t.doctorIdRequired);
      return;
    }
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) {
      setError(t.missingToken);
      return;
    }

    const query = new URLSearchParams();
    if (!isDoctor) query.set('doctorId', doctorId.trim());
    const range = getDateRange(selectedDate, view);
    if (view === 'day') query.set('date', range.from);
    else {
      query.set('from', range.from);
      query.set('to', range.to);
    }
    if (status) query.set('status', status);

    setAppointments(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/appointments?${query}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      });
      const rows = await responseData(response, (value) => parseAppointment(value, isCashier), t.invalidResponse);
      if (requestSequence !== appointmentRequestSequence.current) return;
      setAppointments(rows);
    } catch (requestError) {
      if (requestSequence !== appointmentRequestSequence.current) return;
      setError(requestError instanceof TypeError
        ? t.networkError
        : requestError instanceof Error ? requestError.message : t.requestError);
    } finally {
      if (requestSequence === appointmentRequestSequence.current) setLoading(false);
    }
  }

  const range = getDateRange(selectedDate, view);
  const appointmentsByDate = new Map<string, AppointmentRow[]>();
  for (const appointment of appointments ?? []) {
    appointmentsByDate.set(appointment.appointmentDate, [
      ...(appointmentsByDate.get(appointment.appointmentDate) ?? []),
      appointment,
    ]);
  }

  return (
    <div className="portal-workspace page-enter appointment-workspace">
      <Link to={backTo} className="portal-back-link">← {t.back}</Link>
      <header className="portal-section-heading workspace-heading">
        <div>
          <p className="eyebrow">{t.appointments}</p>
          <h1>{t.calendarTitle}</h1>
          <p>{t.calendarIntro}</p>
        </div>
      </header>

      <section className="admin-panel appointment-panel" aria-label={t.calendarTitle}>
        <form className="appointment-filters" onSubmit={(event) => void loadAppointments(event)}>
          <label>
            <span>{t.view}</span>
            <select value={view} onChange={(event) => {
              setView(event.target.value as CalendarView);
              invalidateAppointments();
            }}>
              <option value="day">{t.day}</option>
              <option value="week">{t.week}</option>
              <option value="month">{t.month}</option>
            </select>
          </label>
          <label>
            <span>{t.date}</span>
            <input type="date" required value={selectedDate} onChange={(event) => {
              setSelectedDate(event.target.value);
              invalidateAppointments();
            }} />
          </label>
          {!isDoctor && (
            <div className="appointment-filter-field">
              <label htmlFor="appointment-doctor-id">{t.doctorId}</label>
              <input
                id="appointment-doctor-id"
                type="text"
                required
                inputMode="text"
                autoComplete="off"
                value={doctorId}
                aria-describedby="appointment-doctor-hint"
                onChange={(event) => {
                  setDoctorId(event.target.value);
                  invalidateAppointments();
                }}
              />
              <small id="appointment-doctor-hint">{t.doctorIdHint}</small>
            </div>
          )}
          <label>
            <span>{t.status}</span>
            <select value={status} onChange={(event) => {
              setStatus(event.target.value);
              invalidateAppointments();
            }}>
              <option value="">{t.allStatuses}</option>
              {APPOINTMENT_STATUSES.map((item) => (
                <option key={item} value={item}>{appointmentStatus(item, t)}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="button button-primary" disabled={loading}>
            {loading ? t.loading : t.showAppointments}
          </button>
        </form>

        {error && <p className="identity-alert identity-alert-error" role="alert">{error}</p>}

        {appointments === null && !loading ? (
          <p className="appointment-empty">{t.chooseFilters}</p>
        ) : loading ? (
          <p className="appointment-empty" role="status">{t.loading}</p>
        ) : appointments?.length === 0 ? (
          <p className="appointment-empty" role="status">{t.noAppointments}</p>
        ) : (
          <section className="appointment-results" aria-label={t.appointments} aria-live="polite">
            <div className="appointment-results-heading">
              <h2>{formattedDate(range.from, language, { dateStyle: 'medium' })}{range.from !== range.to
                ? ` – ${formattedDate(range.to, language, { dateStyle: 'medium' })}`
                : ''}</h2>
              <span>{appointments?.length} {t.appointments.toLocaleLowerCase(language)}</span>
            </div>
            {view === 'month' ? (
              <div className="appointment-month-scroll">
                <div className="appointment-month-grid">
                  {t.dayNames.map((day) => <div className="appointment-weekday" key={day}>{day}</div>)}
                  {monthCells(selectedDate).map((cell, index) => {
                    if (!cell) return <div className="appointment-day-cell appointment-day-cell-empty" key={`empty-${index}`} aria-hidden="true" />;
                    return (
                      <CalendarDay
                        key={cell}
                        date={cell}
                        appointments={appointmentsByDate.get(cell) ?? []}
                        language={language}
                        t={t}
                        isCashier={isCashier}
                        monthCell
                      />
                    );
                  })}
                </div>
              </div>
            ) : view === 'week' ? (
              <div className="appointment-week-grid">
                {dateSequence(range.from, 7).map((date) => (
                  <CalendarDay
                    key={date}
                    date={date}
                    appointments={appointmentsByDate.get(date) ?? []}
                    language={language}
                    t={t}
                    isCashier={isCashier}
                  />
                ))}
              </div>
            ) : (
              <CalendarDay
                date={range.from}
                appointments={appointmentsByDate.get(range.from) ?? []}
                language={language}
                t={t}
                isCashier={isCashier}
              />
            )}
          </section>
        )}
      </section>
    </div>
  );
}

function monthCells(date: string): Array<string | null> {
  const selected = dateFromString(date);
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1, 12);
  const days = new Date(selected.getFullYear(), selected.getMonth() + 1, 0, 12).getDate();
  const offset = (first.getDay() + 6) % 7;
  return [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: days }, (_, index) => dateString(new Date(selected.getFullYear(), selected.getMonth(), index + 1, 12))),
  ];
}

function dateSequence(start: string, days: number): string[] {
  const date = dateFromString(start);
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(date);
    day.setDate(day.getDate() + index);
    return dateString(day);
  });
}

function CalendarDay({
  date,
  appointments,
  language,
  t,
  isCashier,
  monthCell = false,
}: {
  date: string;
  appointments: AppointmentRow[];
  language: Language;
  t: typeof copy.en | typeof copy.fr;
  isCashier: boolean;
  monthCell?: boolean;
}) {
  return (
    <section className={`appointment-day-cell${monthCell ? ' appointment-month-cell' : ''}`} aria-label={formattedDate(date, language, { dateStyle: 'full' })}>
      <h3>{monthCell
        ? <><span className="appointment-month-number">{Number(date.slice(-2))}</span><span className="sr-only">{formattedDate(date, language, { dateStyle: 'full' })}</span></>
        : formattedDate(date, language, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
      {appointments.length === 0 ? (
        <p className="appointment-day-empty">—</p>
      ) : (
        <ul className="appointment-day-list">
          {appointments.map((appointment) => (
            <li className="appointment-card" key={appointment.appointmentId ?? `${appointment.appointmentDate}-${appointment.timeSlot}`}>
              <strong className="appointment-card-time">{appointment.timeSlot}</strong>
              {!isCashier && (
                <span className="appointment-card-patient">{appointment.patientName ?? t.patientUnavailable}</span>
              )}
              {!isCashier && appointment.appointmentId && (
                <span className="appointment-card-id">
                  <span>{t.appointmentId}</span>
                  <code className="appointment-copyable-id" aria-label={`${t.appointmentId}: ${appointment.appointmentId}`}>
                    {appointment.appointmentId}
                  </code>
                </span>
              )}
              <span>{appointment.appointmentType}</span>
              <span className={`appointment-status status-${appointment.status.toLowerCase()}`}>{appointmentStatus(appointment.status, t)}</span>
              {!isCashier && appointment.isWalkIn && <span className="appointment-walk-in">{t.walkIn}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ConsultationQueue({
  language,
  isDoctor,
  backTo,
}: {
  language: Language;
  isDoctor: boolean;
  backTo: string;
}) {
  const t = copy[language];
  const [selectedDate, setSelectedDate] = useState(clinicToday);
  const [doctorId, setDoctorId] = useState('');
  const [queueRows, setQueueRows] = useState<QueueRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState('');
  const [streamEnabled, setStreamEnabled] = useState(false);
  const [streamStatus, setStreamStatus] = useState<'idle' | 'connecting' | 'live' | 'fallback'>('idle');
  const [streamFailure, setStreamFailure] = useState('');
  const queueRequestSequence = useRef(0);

  const refreshQueue = useCallback(async () => {
    const requestSequence = ++queueRequestSequence.current;
    setError('');
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) {
      setError(t.missingToken);
      return;
    }

    const query = new URLSearchParams({ date: selectedDate });
    if (!isDoctor) query.set('doctorId', doctorId.trim());
    setQueueRows(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/queue?${query}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      });
      const rows = await responseData(response, parseQueueRow, t.invalidResponse);
      if (requestSequence !== queueRequestSequence.current) return;
      setQueueRows(rows);
      setLastUpdated(new Date().toISOString());
      setStreamEnabled(true);
    } catch (requestError) {
      if (requestSequence !== queueRequestSequence.current) return;
      setError(requestError instanceof TypeError
        ? t.networkError
        : requestError instanceof Error ? requestError.message : t.requestError);
    } finally {
      if (requestSequence === queueRequestSequence.current) setLoading(false);
    }
  }, [doctorId, isDoctor, selectedDate, t]);

  function loadQueue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!isValidDate(selectedDate)) {
      setError(t.dateRequired);
      return;
    }
    if (!isDoctor && !isUuid(doctorId.trim())) {
      setError(t.doctorIdRequired);
      return;
    }
    void refreshQueue();
  }

  useEffect(() => {
    if (!streamEnabled) return undefined;
    const controller = new AbortController();
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) {
      setStreamStatus('fallback');
      setStreamFailure(t.missingToken);
      return () => controller.abort();
    }
    const query = new URLSearchParams({ date: selectedDate });
    if (!isDoctor) query.set('doctorId', doctorId.trim());

    async function consumeQueueEvents() {
      setStreamStatus('connecting');
      setStreamFailure('');
      try {
        const response = await fetch(`${API_BASE_URL}/api/v1/queue/stream?${query}`, {
          headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Queue stream failed (HTTP ${response.status}).`);
        if (!response.body) throw new Error('Queue stream returned no event stream.');

        setStreamStatus('live');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let separator = buffer.indexOf('\n\n');
            while (separator !== -1) {
              const block = buffer.slice(0, separator);
              buffer = buffer.slice(separator + 2);
              if (block.split('\n').some((line) => ['event: ready', 'event: queue.updated'].includes(line.trim()))) {
                void refreshQueue();
              }
              separator = buffer.indexOf('\n\n');
            }
          }
        } finally {
          reader.releaseLock();
        }
        if (!controller.signal.aborted) setStreamStatus('fallback');
        if (!controller.signal.aborted) setStreamFailure('The event stream closed.');
      } catch (streamError) {
        if (!controller.signal.aborted) {
          setStreamStatus('fallback');
          setStreamFailure(streamError instanceof Error ? streamError.message : String(streamError));
        }
      }
    }

    void consumeQueueEvents();
    return () => controller.abort();
  }, [doctorId, isDoctor, refreshQueue, selectedDate, streamEnabled]);

  return (
    <div className="portal-workspace page-enter appointment-workspace">
      <Link to={backTo} className="portal-back-link">← {t.back}</Link>
      <header className="portal-section-heading workspace-heading">
        <div>
          <p className="eyebrow">{t.queue}</p>
          <h1>{t.queueTitle}</h1>
          <p>{t.queueIntro}</p>
        </div>
      </header>

      <section className="admin-panel appointment-panel" aria-label={t.queueTitle}>
        <form className="appointment-filters appointment-queue-filters" onSubmit={(event) => void loadQueue(event)}>
          <label>
            <span>{t.date}</span>
            <input type="date" required value={selectedDate} onChange={(event) => {
              setSelectedDate(event.target.value);
              queueRequestSequence.current += 1;
              setLoading(false);
              setQueueRows(null);
              setLastUpdated('');
              setStreamEnabled(false);
              setStreamStatus('idle');
              setStreamFailure('');
            }} />
          </label>
          {!isDoctor && (
            <div className="appointment-filter-field">
              <label htmlFor="queue-doctor-id">{t.doctorId}</label>
              <input
                id="queue-doctor-id"
                type="text"
                required
                autoComplete="off"
                value={doctorId}
                aria-describedby="queue-doctor-hint"
                onChange={(event) => {
                  setDoctorId(event.target.value);
                  queueRequestSequence.current += 1;
                  setLoading(false);
                  setQueueRows(null);
                  setLastUpdated('');
                  setStreamEnabled(false);
                  setStreamStatus('idle');
                  setStreamFailure('');
                }}
              />
              <small id="queue-doctor-hint">{t.doctorIdHint}</small>
            </div>
          )}
          <button type="submit" className="button button-primary" disabled={loading}>
            {loading ? t.loading : t.refreshQueue}
          </button>
        </form>

        {error && <p className="identity-alert identity-alert-error" role="alert">{error}</p>}
        {lastUpdated && queueRows !== null && (
          <p className="appointment-last-updated">{t.updated}: {formattedClinicTime(lastUpdated, language)}</p>
        )}
        {streamEnabled && (
          <p className={`appointment-live-status appointment-live-${streamStatus}`} role="status" aria-live="polite">
            {streamStatus === 'live' ? t.liveUpdates
              : streamStatus === 'connecting' || streamStatus === 'idle' ? t.streamConnecting
                : `${t.manualRefreshFallback}${streamFailure ? ` (${streamFailure})` : ''}`}
          </p>
        )}

        {queueRows === null && !loading ? (
          <p className="appointment-empty">{t.chooseQueue}</p>
        ) : loading ? (
          <p className="appointment-empty" role="status">{t.loading}</p>
        ) : queueRows?.length === 0 ? (
          <p className="appointment-empty" role="status">{t.noQueue}</p>
        ) : (
          <div className="appointment-queue-table-wrap">
            <table className="appointment-queue-table">
              <thead>
                <tr>
                  <th scope="col">{t.queueNumber}</th>
                  <th scope="col">{t.position}</th>
                  <th scope="col">{t.queueEntryId}</th>
                  <th scope="col">{t.patient}</th>
                  <th scope="col">{t.visitType}</th>
                  <th scope="col">{t.entryType}</th>
                  <th scope="col">{t.state}</th>
                  <th scope="col">{t.checkedIn}</th>
                  <th scope="col">{t.estimatedWait}</th>
                </tr>
              </thead>
              <tbody>
                {queueRows?.map((row) => (
                  <tr key={row.queueEntryId}>
                    <td data-label={t.queueNumber}><strong>#{row.queueNumber}</strong></td>
                    <td data-label={t.position}>{row.position}</td>
                    <td data-label={t.queueEntryId}>
                      <code className="appointment-copyable-id" aria-label={`${t.queueEntryId}: ${row.queueEntryId}`}>{row.queueEntryId}</code>
                    </td>
                    <td data-label={t.patient}>{row.patientDisplay ?? t.patientUnavailable}</td>
                    <td data-label={t.visitType}>{row.appointmentType}</td>
                    <td data-label={t.entryType}>{row.entryType}</td>
                    <td data-label={t.state}><span className={`appointment-status status-${row.status.toLowerCase()}`}>{row.status}</span></td>
                    <td data-label={t.checkedIn}>{formattedClinicTime(row.checkedInAt, language)}</td>
                    <td data-label={t.estimatedWait}>{row.estimatedWaitMinutes} {t.minutes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
