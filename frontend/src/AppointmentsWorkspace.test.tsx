import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ACCESS_TOKEN_KEY } from './api';
import { AppointmentsPage, formatClinicDate, formatClinicTime } from './AppointmentsWorkspace';
import { PortalWorkspacePage } from './PortalPages';
import type { ApiOperationEntry } from './types';

const fetchMock = vi.fn<typeof fetch>();
const DOCTOR_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';

const NURSE = ['search', 'BOOK_APPOINTMENT', 'VIEW_CALENDAR', 'CHECK_IN', 'VIEW_QUEUE', 'ADD_WALK_IN'];
const DOCTOR = ['VIEW_CALENDAR', 'VIEW_QUEUE'];

const ok = (data: unknown) => new Response(JSON.stringify({ status: 'success', data, meta: {} }), { status: 200 });
const fail = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ status: 'error', data: null, error: { code, message } }), { status });

const appointment = {
  appointmentId: 'aaaa1111-1111-4111-8111-111111111111',
  patientId: PATIENT_ID,
  patientName: 'Ngwa Miracleanne Fomunyam',
  doctorId: DOCTOR_ID,
  appointmentDate: '2027-01-11',
  timeSlot: '09:00',
  appointmentType: 'OPD',
  status: 'SCHEDULED',
  isWalkIn: false,
  reason: 'Follow-up visit',
};

const queueRow = {
  queueEntryId: 'bbbb2222-2222-4222-8222-222222222222',
  appointmentId: appointment.appointmentId,
  queueNumber: 4,
  position: 1,
  patientDisplay: 'Ngwa M.',
  appointmentType: 'OPD',
  entryType: 'APPOINTMENT',
  status: 'WAITING',
  checkedInAt: '2027-01-11T08:05:00.000Z',
  estimatedWaitMinutes: 0,
};

function renderPage(mode: 'calendar' | 'queue', permissions = NURSE, decisionStatus?: 'ready' | 'proposed' | 'unavailable') {
  return render(
    <MemoryRouter>
      <AppointmentsPage
        language="en"
        mode={mode}
        backTo="/portals/nurse/work/appointments-queue"
        decisionStatus={decisionStatus}
        canLeaveDoctorIdBlank={permissions === DOCTOR}
      />
    </MemoryRouter>,
  );
}

function lastCall() {
  const [input, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return {
    url: new URL(String(input), window.location.origin),
    headers: (init?.headers ?? {}) as Record<string, string>,
  };
}

function submitToday() {
  fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: DOCTOR_ID } });
  fireEvent.click(screen.getByRole('button', { name: 'Load' }));
}

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem(ACCESS_TOKEN_KEY, 'staff-access-token');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('appointment helpers', () => {
  it('formats clinic dates and times without shifting a date-only value across a time zone', () => {
    expect(formatClinicDate('2027-01-11', 'en')).toBe('11 Jan 2027');
    expect(formatClinicDate(null, 'en')).toBe('—');
    expect(formatClinicDate('not-a-date', 'en')).toBe('not-a-date');
    expect(formatClinicTime('2027-01-11T08:05:00.000Z', 'en')).toMatch(/^\d{2}:\d{2}$/);
    expect(formatClinicTime(undefined, 'en')).toBe('—');
  });
});

describe('appointment calendar', () => {
  it('loads GET /api/v1/appointments with the day and bearer token, and renders the rows', async () => {
    fetchMock.mockResolvedValueOnce(ok([appointment]));
    renderPage('calendar');
    submitToday();

    expect(await screen.findByText('Ngwa Miracleanne Fomunyam')).toBeTruthy();
    const { url, headers } = lastCall();
    expect(url.pathname).toBe('/api/v1/appointments');
    expect(url.searchParams.get('doctorId')).toBe(DOCTOR_ID);
    expect(url.searchParams.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(url.searchParams.has('from')).toBe(false);
    expect(headers.Authorization).toBe('Bearer staff-access-token');
    // Rendered from the contract's own fields, with the clinical reason included for a clinician.
    expect(screen.getByText('09:00')).toBeTruthy();
    expect(screen.getByText('Follow-up visit')).toBeTruthy();
    // "Scheduled" is also a filter option, so assert the row renders it as a status pill.
    expect(screen.getAllByText('Scheduled').some((node) => node.className.includes('status-pill'))).toBe(true);
  });

  it('sends from/to for a range and refuses a range longer than the contract allows', async () => {
    fetchMock.mockResolvedValueOnce(ok([appointment]));
    renderPage('calendar');
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: DOCTOR_ID } });
    fireEvent.click(screen.getByLabelText(/Search a date range/));

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2027-01-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(await screen.findByText('Ngwa Miracleanne Fomunyam')).toBeTruthy();
    expect(lastCall().url.searchParams.get('from')).toBe('2027-01-01');
    expect(lastCall().url.searchParams.get('to')).toBe('2027-01-31');

    // 32 days is one more than the contract's 31-day cap: refused before any request is made.
    const before = fetchMock.mock.calls.length;
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(await screen.findByText(/A range is at most 31 days/)).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('will not call the service with a malformed doctor or patient ID', async () => {
    renderPage('calendar');
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: 'not-a-uuid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(await screen.findByText('Enter a valid doctor ID (UUID).')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Patient ID'), { target: { value: 'xyz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(await screen.findByText('Enter a valid patient ID (UUID).')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes a comma-separated status filter and reports an empty day honestly', async () => {
    fetchMock.mockResolvedValueOnce(ok([]));
    renderPage('calendar');
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: DOCTOR_ID } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'SCHEDULED' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));

    expect(await screen.findByText('No appointment matches this view.')).toBeTruthy();
    expect(lastCall().url.searchParams.get('status')).toBe('SCHEDULED');
  });
});

describe('consultation queue', () => {
  it('loads GET /api/v1/queue for a day and shows the order patients will be called in', async () => {
    fetchMock.mockResolvedValueOnce(ok([queueRow]));
    renderPage('queue');
    submitToday();

    expect(await screen.findByText('Ngwa M.')).toBeTruthy();
    const { url } = lastCall();
    expect(url.pathname).toBe('/api/v1/queue');
    expect(url.searchParams.get('doctorId')).toBe(DOCTOR_ID);
    expect(url.searchParams.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByText('Waiting')).toBeTruthy();
    expect(screen.getByText('0 min')).toBeTruthy();
  });

  it('offers no status filter, because the queue operation has no such parameter', () => {
    renderPage('queue');
    expect(screen.queryByLabelText('Status')).toBeNull();
  });

  it('says the queue is empty rather than showing a blank table', async () => {
    fetchMock.mockResolvedValueOnce(ok([]));
    renderPage('queue');
    submitToday();
    expect(await screen.findByText('Nobody is waiting in this queue on that day.')).toBeTruthy();
  });
});

describe('appointment failure handling', () => {
  it('surfaces the service message, including a 403 as a permission problem', async () => {
    fetchMock.mockResolvedValueOnce(fail(403, 'ERR_FORBIDDEN', 'Forbidden for this role'));
    renderPage('calendar');
    submitToday();
    expect(await screen.findByText('Forbidden for this role')).toBeTruthy();

    cleanup();
    fetchMock.mockResolvedValueOnce(fail(403, 'ERR_FORBIDDEN', ''));
    renderPage('calendar');
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: DOCTOR_ID } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(await screen.findByText(/not allowed to view this/)).toBeTruthy();
  });

  it('rejects a response whose data is not a list instead of rendering nothing', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', data: { items: [] } }), { status: 200 }));
    renderPage('calendar');
    submitToday();
    expect(await screen.findByText('The appointment service returned an unexpected response.')).toBeTruthy();
  });

  it('asks the user to sign in again when there is no token', async () => {
    sessionStorage.clear();
    renderPage('calendar');
    submitToday();
    expect(await screen.findByText(/access token is missing/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('warns when the screen is opened while the operation is still proposed', async () => {
    renderPage('calendar', NURSE, 'proposed');
    expect(screen.getByText(/marks this operation as proposed/)).toBeTruthy();
    cleanup();
    renderPage('calendar', NURSE, 'ready');
    expect(screen.queryByText(/marks this operation as proposed/)).toBeNull();
  });
});

describe('appointment portal access', () => {
  // Decision statuses as published by the unified Gateway contract.
  const operations: ApiOperationEntry[] = [
    ['get', '/api/v1/appointments', 'approved'],
    ['get', '/api/v1/queue', 'approved'],
  ].map(([method, path, status]) => ({
    method: method as ApiOperationEntry['method'],
    path,
    operation: { summary: 'Appointment & queue', 'x-decision-status': status },
    module: 'M2 — Appointment & Queue',
  }));

  function renderWorkspace(permissions: string[], portalId = 'nurse', areaId = 'appointments-queue', tab = '') {
    return render(
      <MemoryRouter initialEntries={[`/portals/${portalId}/work/${areaId}${tab}`]}>
        <Routes>
          <Route
            path="/portals/:portalId/work/:areaId"
            element={<PortalWorkspacePage language="en" operations={operations} contractAvailable permissions={permissions} />}
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  const card = (title: string) => screen.getByRole('heading', { name: title }).closest('article') as HTMLElement;

  it('opens the calendar from the nurse appointments card', async () => {
    renderWorkspace(NURSE);
    expect(card('Appointment calendar').querySelector('a.action-open')).not.toBeNull();
    expect(card('Consultation queue')).toBeDefined();
  });

  it('opens the queue screen through its own tab', async () => {
    fetchMock.mockResolvedValueOnce(ok([queueRow]));
    render(
      <MemoryRouter initialEntries={['/portals/nurse/work/appointments-queue?tab=queue']}>
        <Routes>
          <Route
            path="/portals/:portalId/work/:areaId"
            element={<PortalWorkspacePage language="en" operations={operations} contractAvailable permissions={NURSE} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Consultation queue' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: DOCTOR_ID } });
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    await waitFor(() => expect(lastCall().url.pathname).toBe('/api/v1/queue'));
  });

  it('hides both cards from an account without the appointment permissions', () => {
    renderWorkspace(['search']);
    expect(screen.queryByRole('heading', { name: 'Appointment calendar' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Consultation queue' })).toBeNull();
  });

  it('shows the doctor why the doctor ID is optional, and the nurse why it is not', () => {
    renderWorkspace(DOCTOR, 'doctor', 'today', '?tab=appointments');
    expect(screen.getByText(/their own ID comes from the signed-in token/)).toBeTruthy();
    cleanup();
    renderWorkspace(NURSE, 'nurse', 'appointments-queue', '?tab=appointments');
    expect(screen.queryByText(/their own ID comes from the signed-in token/)).toBeNull();
  });
});
