import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PortalWorkspacePage } from './PortalPages';
import { ACCESS_TOKEN_KEY } from './api';
import type { ApiOperationEntry, HttpMethod } from './types';

const PATIENT_ID = '00000000-0000-4000-8000-000000000001';
const fetchMock = vi.fn<typeof fetch>();

function operation(method: HttpMethod, path: string): ApiOperationEntry {
  return { method, path, module: 'test', operation: {} };
}

function renderWorkspace(path: string, permissions: string[], operations: ApiOperationEntry[], activeRole = 'NURSE') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/portals/:portalId/work/:areaId"
          element={<PortalWorkspacePage language="en" operations={operations} contractAvailable permissions={permissions} activeRole={activeRole} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem(ACCESS_TOKEN_KEY, 'staff-access-token');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('portal public-endpoint workflows', () => {
  it('shows Laboratory workflows as available when their operations are in the Gateway contract', () => {
    const operations = [
      operation('get', '/api/v1/lab-requests'),
      operation('get', '/api/v1/lab-requests/{id}'),
      operation('put', '/api/v1/lab-requests/{id}/status'),
      operation('get', '/api/v1/test-catalogue'),
      operation('get', '/api/v1/test-catalogue/{id}'),
    ];

    renderWorkspace(
      '/portals/laboratory/work/worklist',
      ['VIEW_LAB_REQUESTS', 'UPDATE_LAB_STATUS', 'VIEW_CATALOGUE'],
      operations,
    );

    expect(screen.getAllByText('Available')).toHaveLength(5);
    expect(screen.queryByText('Coming soon')).toBeNull();
  });

  it('renders appointment results as a week calendar for a non-doctor provider filter', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      status: 'success',
      data: [{
        appointmentId: 'appointment-1',
        patientName: 'Mina Example',
        appointmentDate: '2026-12-09',
        timeSlot: '09:30',
        appointmentType: 'OPD',
        status: 'SCHEDULED',
        isWalkIn: false,
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    renderWorkspace(
      '/portals/nurse/work/appointments-queue?tab=workflow&action=appointments',
      ['VIEW_CALENDAR'],
      [operation('get', '/api/v1/appointments')],
    );

    expect(screen.getByRole('heading', { name: 'Appointment calendar' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: '00000000-0000-4000-8000-000000000001' } });
    fireEvent.change(screen.getByLabelText('Calendar view'), { target: { value: 'week' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));

    expect(await screen.findByText('Mina Example')).toBeTruthy();
    expect(screen.getByText('09:30')).toBeTruthy();
    expect(screen.getByText('appointment-1')).toBeTruthy();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const query = new URL(url, window.location.origin).searchParams;
    expect(query.get('doctorId')).toBe('00000000-0000-4000-8000-000000000001');
    expect(query.get('from')).toBe('2026-12-07');
    expect(query.get('to')).toBe('2026-12-13');
    expect(query.has('date')).toBe(false);
    expect(new Headers(options.headers).get('Authorization')).toBe('Bearer staff-access-token');
  });

  it('renders the Cashier calendar without patient-identifying fields', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      status: 'success',
      data: [{
        appointmentId: 'cashier-must-not-see',
        appointmentDate: '2026-12-09',
        timeSlot: '09:30',
        appointmentType: 'OPD',
        status: 'SCHEDULED',
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    renderWorkspace(
      '/portals/cashier/work/appointment-calendar?tab=workflow&action=appointments',
      ['VIEW_CALENDAR'],
      [operation('get', '/api/v1/appointments')],
      'CASHIER',
    );

    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: PATIENT_ID } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));

    expect(await screen.findByText('OPD')).toBeTruthy();
    expect(screen.getByText('09:30')).toBeTruthy();
    expect(screen.queryByText('Mina Example')).toBeNull();
    expect(screen.queryByText('cashier-must-not-see')).toBeNull();
  });

  it('ignores an appointment response that arrives after the date filter changed', async () => {
    let resolveOld: ((response: Response) => void) | undefined;
    let resolveCurrent: ((response: Response) => void) | undefined;
    fetchMock
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveCurrent = resolve; }));
    renderWorkspace(
      '/portals/nurse/work/appointments-queue?tab=workflow&action=appointments',
      ['VIEW_CALENDAR'],
      [operation('get', '/api/v1/appointments')],
    );

    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: PATIENT_ID } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    await act(async () => {
      resolveOld?.(new Response(JSON.stringify({
        status: 'success',
        data: [{
          appointmentId: 'stale-appointment',
          patientName: 'Stale Patient',
          appointmentDate: '2026-12-09',
          timeSlot: '09:00',
          appointmentType: 'OPD',
          status: 'SCHEDULED',
          isWalkIn: false,
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });
    expect(screen.getByRole('status').textContent).toContain('Loading');

    await act(async () => {
      resolveCurrent?.(new Response(JSON.stringify({
        status: 'success',
        data: [{
          appointmentId: 'current-appointment',
          patientName: 'Current Patient',
          appointmentDate: '2026-12-10',
          timeSlot: '10:00',
          appointmentType: 'OPD',
          status: 'SCHEDULED',
          isWalkIn: false,
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });

    expect(await screen.findByText('Current Patient')).toBeTruthy();
    expect(screen.queryByText('Stale Patient')).toBeNull();
  });

  it('does not show an error from a stale appointment request', async () => {
    let rejectOld: ((response: Response) => void) | undefined;
    fetchMock
      .mockImplementationOnce(() => new Promise((resolve) => { rejectOld = resolve; }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: 'success',
        data: [{
          appointmentId: 'current-appointment',
          patientName: 'Current Patient',
          appointmentDate: '2026-12-09',
          timeSlot: '10:00',
          appointmentType: 'OPD',
          status: 'SCHEDULED',
          isWalkIn: false,
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    renderWorkspace(
      '/portals/nurse/work/appointments-queue?tab=workflow&action=appointments',
      ['VIEW_CALENDAR'],
      [operation('get', '/api/v1/appointments')],
    );

    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: PATIENT_ID } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Appointment status'), { target: { value: 'CHECKED_IN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));

    expect(await screen.findByText('Current Patient')).toBeTruthy();
    await act(async () => {
      rejectOld?.(new Response(JSON.stringify({ error: { message: 'Stale filter error.' } }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Current Patient')).toBeTruthy();
  });

  it('requests the selected month as a bounded date range', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 'success', data: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    renderWorkspace(
      '/portals/doctor/work/today?tab=workflow&action=appointments',
      ['VIEW_CALENDAR'],
      [operation('get', '/api/v1/appointments')],
      'DOCTOR',
    );
    fireEvent.change(screen.getByLabelText('Calendar view'), { target: { value: 'month' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-01-11' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show appointments' }));

    expect(await screen.findByRole('status')).toBeTruthy();
    const [url] = fetchMock.mock.calls[0] as [string];
    const query = new URL(url, window.location.origin).searchParams;
    expect(query.get('from')).toBe('2027-01-01');
    expect(query.get('to')).toBe('2027-01-31');
    expect(query.has('date')).toBe(false);
  });

  it('rejects a non-doctor queue request without a provider UUID before calling the API', async () => {
    const { container } = renderWorkspace(
      '/portals/reception/work/appointments?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
    );
    const form = container.querySelector('form');
    if (!form) throw new Error('Queue filter form was not rendered.');
    fireEvent.submit(form);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Enter a valid doctor UUID.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders an ordered queue snapshot without asking a doctor for their own ID', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      status: 'success',
      data: [{
        queueEntryId: 'queue-entry-1',
        queueNumber: 4,
        position: 2,
        patientDisplay: 'Mina E.',
        appointmentType: 'OPD',
        entryType: 'SCHEDULED',
        status: 'WAITING',
        checkedInAt: '2026-12-12T08:30:00.000Z',
        estimatedWaitMinutes: 20,
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    renderWorkspace(
      '/portals/doctor/work/today?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
      'DOCTOR',
    );

    expect(screen.getByRole('heading', { name: 'Consultation queue' })).toBeTruthy();
    expect(screen.queryByLabelText('Doctor ID')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));

    expect(await screen.findByText('Mina E.')).toBeTruthy();
    expect(screen.getByText('#4')).toBeTruthy();
    expect(screen.getByText('queue-entry-1')).toBeTruthy();
    expect(screen.getByText('20 min')).toBeTruthy();
    const [url] = fetchMock.mock.calls[0] as [string];
    const query = new URL(url, window.location.origin).searchParams;
    expect(query.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(query.has('doctorId')).toBe(false);
  });

  it('refreshes the ordered queue when the authenticated SSE stream sends an update', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
      },
    });

    const queueData = {
      status: 'success',
      data: [{
        queueEntryId: 'queue-entry-1',
        queueNumber: 4,
        position: 2,
        patientDisplay: 'Mina E.',
        appointmentType: 'OPD',
        entryType: 'APPOINTMENT',
        status: 'WAITING',
        checkedInAt: '2026-12-12T08:30:00.000Z',
        estimatedWaitMinutes: 20,
      }],
    };
    fetchMock.mockImplementation(async (input) => {
      if (String(input).includes('/queue/stream')) {
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      return new Response(JSON.stringify(queueData), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    renderWorkspace(
      '/portals/doctor/work/today?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
      'DOCTOR',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));
    expect(await screen.findByText('Mina E.')).toBeTruthy();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/queue/stream'))).toBe(true));
    const streamCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/queue/stream'));
    expect(streamCall).toBeTruthy();
    expect(new Headers((streamCall?.[1] as RequestInit).headers).get('Authorization')).toBe('Bearer staff-access-token');

    streamController?.enqueue(new TextEncoder().encode('event: queue.updated\ndata: {"reason":"checked_in"}\n\n'));
    await waitFor(() => {
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/v1/queue?')).length).toBe(2);
    });
    expect(screen.getByText('Live queue updates connected.')).toBeTruthy();
  });

  it('reconciles the queue snapshot when the SSE stream sends ready', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    let snapshots = 0;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
      },
    });
    fetchMock.mockImplementation(async (input) => {
      if (String(input).includes('/queue/stream')) {
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      snapshots += 1;
      const patientDisplay = snapshots === 1 ? 'Older snapshot' : 'Reconciled snapshot';
      return new Response(JSON.stringify({
        status: 'success',
        data: [{
          queueEntryId: 'queue-entry-ready',
          queueNumber: 1,
          position: 1,
          patientDisplay,
          appointmentType: 'OPD',
          entryType: 'APPOINTMENT',
          status: 'WAITING',
          checkedInAt: '2026-12-12T08:30:00.000Z',
          estimatedWaitMinutes: 20,
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    renderWorkspace(
      '/portals/doctor/work/today?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
      'DOCTOR',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));
    expect(await screen.findByText('Older snapshot')).toBeTruthy();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/queue/stream'))).toBe(true));
    streamController?.enqueue(new TextEncoder().encode('event: ready\ndata: {"doctorId":"doctor"}\n\n'));

    expect(await screen.findByText('Reconciled snapshot')).toBeTruthy();
    expect(screen.queryByText('Older snapshot')).toBeNull();
    expect(snapshots).toBe(2);
  });

  it('attaches queue viewing to the Admin workspace without exposing the calendar', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 'success', data: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    renderWorkspace(
      '/portals/admin/work/appointment-operations?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
      'ADMIN',
    );

    expect(screen.getByRole('heading', { name: 'Consultation queue' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Appointment calendar' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Doctor ID'), { target: { value: PATIENT_ID } });
    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));
    expect(await screen.findByText('No patients are currently in this queue for the selected date.')).toBeTruthy();
  });

  it('keeps manual refresh available when the queue stream is unavailable', async () => {
    fetchMock.mockImplementation(async (input) => {
      if (String(input).includes('/queue/stream')) return new Response('unavailable', { status: 503 });
      return new Response(JSON.stringify({ status: 'success', data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    renderWorkspace(
      '/portals/doctor/work/today?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
      'DOCTOR',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));
    expect(await screen.findByText(/Live updates are unavailable\. Use refresh to load the latest queue\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/v1/queue?')).length).toBe(2);
    });
  });

  it('shows queue API authorization errors instead of hiding them', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      error: { message: 'Queue access is not permitted.' },
    }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
    renderWorkspace(
      '/portals/doctor/work/today?tab=workflow&action=queue',
      ['VIEW_QUEUE'],
      [operation('get', '/api/v1/queue')],
      'DOCTOR',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load / refresh queue' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Queue access is not permitted.');
  });

  it('gates appointment history and no-show actions by their dedicated permissions', () => {
    const operations = [
      operation('get', '/api/v1/appointments/{id}/history'),
      operation('put', '/api/v1/appointments/{id}/no-show'),
    ];

    renderWorkspace('/portals/nurse/work/appointments-queue', ['VIEW_APPOINTMENT_HISTORY'], operations);
    expect(screen.getByRole('heading', { name: 'Appointment history' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Record a no-show' })).toBeNull();

    cleanup();
    renderWorkspace('/portals/nurse/work/appointments-queue', ['MARK_NO_SHOW'], operations);
    expect(screen.getByRole('heading', { name: 'Record a no-show' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Appointment history' })).toBeNull();
  });

  it('keeps pharmacy writes hidden without management permissions while showing authorized reads', () => {
    const operations = [
      operation('get', '/api/v1/drugs/categories'),
      operation('patch', '/api/v1/drugs/{id}'),
      operation('post', '/api/v1/inventory/adjust'),
      operation('get', '/api/v1/inventory/{drugId}/movements'),
    ];

    renderWorkspace(
      '/portals/pharmacy/work/stock',
      ['VIEW_FORMULARY', 'VIEW_INVENTORY'],
      operations,
    );

    expect(screen.getByRole('heading', { name: 'Medicine categories' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Medicine movement history' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Update medicine' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Adjust stock' })).toBeNull();
  });

  it('shows manual offline-registration sync to authorized nurses and deactivation only to Admins', () => {
    const operations = [
      operation('post', '/api/v1/PatientServices/offline-registrations'),
      operation('patch', '/api/v1/PatientServices/{patientId}/deactivate'),
    ];

    renderWorkspace('/portals/nurse/work/patient-registration', ['offlineSync'], operations);
    expect(screen.getByRole('heading', { name: 'Synchronize offline registrations' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Deactivate a patient record' })).toBeNull();

    cleanup();
    renderWorkspace('/portals/admin/work/patient-administration', ['deactivate'], operations);
    expect(screen.getByRole('heading', { name: 'Deactivate a patient record' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Synchronize offline registrations' })).toBeNull();

    cleanup();
    renderWorkspace('/portals/admin/work/patient-administration', [], operations);
    expect(screen.queryByRole('heading', { name: 'Deactivate a patient record' })).toBeNull();
  });

  it('loads patient details only for a searchable account with individual-record permission', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      status: 'success',
      data: { patientId: PATIENT_ID, name: 'Mina Example', status: 'active' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const operations = [
      operation('get', '/api/v1/PatientServices'),
      operation('get', '/api/v1/PatientServices/{patientId}'),
    ];
    const detailUrl = `/portals/doctor/work/patient-context?tab=patient-detail&patientId=${PATIENT_ID}`;

    renderWorkspace(detailUrl, ['search', 'get'], operations);
    expect(await screen.findByText('Mina Example')).toBeTruthy();

    cleanup();
    renderWorkspace(detailUrl, ['search'], operations);
    expect(await screen.findByRole('heading', { name: 'Portal not found' })).toBeTruthy();
  });
});
