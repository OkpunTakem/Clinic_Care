import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ACCESS_TOKEN_KEY } from './api';
import { AdminWorkspace, type IdentityUser } from './IdentityPortal';

const admin: IdentityUser = {
  userId: '00000000-0000-4000-8000-000000000001',
  username: 'admin_one',
  fullName: 'Admin One',
  role: 'ADMIN',
  roles: ['ADMIN'],
  profiles: ['ADMIN'],
  permissions: ['IDENTITY_LIST_USERS', 'IDENTITY_VIEW_AUDIT'],
  deniedPermissions: [],
  isActive: true,
  activatedAt: new Date().toISOString(),
  activationStatus: 'ACTIVE',
};

const nurse: IdentityUser = {
  ...admin,
  userId: '00000000-0000-4000-8000-000000000002',
  username: 'nurse_amina',
  fullName: 'Amina Nurse',
  role: 'NURSE',
  roles: ['NURSE'],
  profiles: ['NURSE'],
  permissions: ['register', 'search'],
  activationStatus: 'PENDING',
};

const fetchMock = vi.fn<typeof fetch>();

function response(data: unknown) {
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem(ACCESS_TOKEN_KEY, 'test-access-token');
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input), 'http://localhost');
    const page = Number(url.searchParams.get('page') ?? '1');
    if (url.pathname === '/api/v1/users/permissions') {
      if (url.searchParams.has('profiles')) return response({ items: [] });
      return response({ availableProfiles: [{ id: 'ADMIN', name: 'Admin', roles: ['ADMIN'], permissions: [] }] });
    }
    if (url.pathname === '/api/v1/users') {
      return response({
        items: page === 1 ? [admin] : [nurse],
        pagination: { page, pageSize: 1, total: 2, totalPages: 2 },
      });
    }
    if (url.pathname === '/api/v1/audit-logs') {
      return response({
        items: [{
          auditId: String(page),
          userId: admin.userId,
          timestamp: `2026-01-0${page}T00:00:00.000Z`,
          action: page === 1 ? 'USER_CREATED' : 'USER_ACTIVATED',
          resourceType: 'USER',
          outcome: 'SUCCESS',
        }],
        pagination: { page, pageSize: 1, total: 2, totalPages: 2 },
      });
    }
    return response({});
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Admin workspace', () => {
  it('links Admin users with Billing tariff permissions to the Billing workspace', async () => {
    render(
      <MemoryRouter>
        <AdminWorkspace
          user={{ ...admin, permissions: [...admin.permissions, 'BILLING_VIEW_TARIFFS'] }}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );

    const billingLink = await screen.findByRole('link', { name: 'Billing tariffs' });
    expect(billingLink.getAttribute('href')).toBe('/billing');
  });

  it('links Admins to appointment operations only when an operational permission is effective', async () => {
    render(
      <MemoryRouter>
        <AdminWorkspace
          user={{ ...admin, permissions: [...admin.permissions, 'VIEW_QUEUE'] }}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );

    const link = await screen.findByRole('link', { name: 'Appointment operations' });
    expect(link.getAttribute('href')).toBe('/portals/admin/work/appointment-operations');

    cleanup();
    render(
      <MemoryRouter>
        <AdminWorkspace
          user={{ ...admin, permissions: [...admin.permissions, 'VIEW_QUEUE'], deniedPermissions: ['VIEW_QUEUE'] }}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: 'Appointment operations' })).toBeNull();
  });

  it('links Admins with the deactivation permission to patient record corrections', async () => {
    render(
      <MemoryRouter>
        <AdminWorkspace
          user={{ ...admin, permissions: [...admin.permissions, 'deactivate'] }}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );

    const link = await screen.findByRole('link', { name: 'Patient record corrections' });
    expect(link.getAttribute('href')).toBe('/portals/admin/work/patient-administration');

    cleanup();
    render(
      <MemoryRouter>
        <AdminWorkspace
          user={{ ...admin, permissions: [...admin.permissions, 'deactivate'], deniedPermissions: ['deactivate'] }}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: 'Patient record corrections' })).toBeNull();
  });

  it('paginates through all users and audit records', async () => {
    render(<AdminWorkspace user={admin} onLogout={vi.fn()} />);

    expect(await screen.findByText('Admin One')).toBeTruthy();
    expect(screen.getByText('2 accounts · page 1 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Amina Nurse')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reset password' })).toBeNull();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/users?page=2'),
      expect.any(Object),
    ));

    fireEvent.click(screen.getByRole('button', { name: 'Audit history' }));
    expect(await screen.findByText('USER_CREATED')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('USER_ACTIVATED')).toBeTruthy();
  });

  it('requires an administrator permission and confirmation to reset another user password', async () => {
    const originalHandler = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname.endsWith('/reset-password')) {
        expect(init?.method).toBe('POST');
        expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-access-token' });
        return response({ temporaryPassword: 'one-time-temporary-password' });
      }
      return originalHandler ? originalHandler(input, init) : response({});
    });

    render(
      <MemoryRouter>
        <AdminWorkspace
          user={{ ...admin, permissions: [...admin.permissions, 'IDENTITY_RESET_PASSWORD'] }}
          onLogout={vi.fn()}
        />
      </MemoryRouter>,
    );

    await screen.findByText('Admin One');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Amina Nurse');
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(screen.getByRole('group', { name: 'Confirm password reset' })).toBeTruthy();
    expect(screen.getByText(/still marked “Needs confirmation” in the API contract/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));

    expect(await screen.findByText('one-time-temporary-password')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('shown once below');
  });

  it('creates staff accounts in People & access with explicit delivery and a manual-link handoff', async () => {
    let createPayload: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/users/permissions') {
        return response(url.searchParams.has('profiles')
          ? { items: [{ code: 'PATIENT_READ', portal: 'patients', roles: ['NURSE'] }] }
          : { availableProfiles: [{ id: 'NURSE', name: 'Nurse', roles: ['NURSE'], permissions: ['PATIENT_READ'] }] });
      }
      if (url.pathname === '/api/v1/users' && init?.method === 'POST') {
        createPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return response({
          user: { userId: 'new-user', username: 'new_nurse', fullName: 'New Nurse' },
          invitation: {
            deliveryStatus: 'manual',
            failureCode: 'PROVIDER_NOT_CONFIGURED',
            expiresAt: '2026-12-13T00:00:00.000Z',
            activationUrl: 'https://clinic.example.test/activate?token=one-time-token',
          },
        });
      }
      if (url.pathname === '/api/v1/users') {
        return response({ items: [admin], pagination: { page: 1, pageSize: 1, total: 1, totalPages: 1 } });
      }
      return response({});
    });

    render(<AdminWorkspace user={admin} onLogout={vi.fn()} />);
    expect(await screen.findByText('Admin One')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Create a staff account' })).toBeTruthy();
    expect(screen.queryByText('Profile Settings')).toBeNull();
    expect(screen.getByRole('button', { name: 'User Settings' })).toBeTruthy();
    expect(screen.getByLabelText(/Phone number/).hasAttribute('required')).toBe(true);

    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'new_nurse' } });
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'New Nurse' } });
    fireEvent.change(screen.getByLabelText(/Phone number/), { target: { value: '+237600000000' } });
    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'nurse@example.test' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Nurse/ }));

    fireEvent.click(await screen.findByText('Restrict individual permissions'));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Deny PATIENT_READ' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Send invitation by email' }));
    const form = screen.getByRole('form', { name: 'Create staff account' });
    fireEvent.click(within(form).getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('status', { name: 'Invitation status' })).toBeTruthy();
    expect(createPayload).toMatchObject({
      username: 'new_nurse',
      fullName: 'New Nurse',
      phone: '+237600000000',
      email: 'nurse@example.test',
      deliveryChannel: 'EMAIL',
      profiles: ['NURSE'],
      deniedPermissions: ['PATIENT_READ'],
    });
    expect(screen.getByText('https://clinic.example.test/activate?token=one-time-token')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy activation link' })).toBeTruthy();
  });

  it('keeps account creation available and reports an invalid profile-permissions response', async () => {
    const originalHandler = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/v1/users/permissions' && url.searchParams.has('profiles')) {
        return response({ items: null });
      }
      return originalHandler ? originalHandler(input, init) : response({});
    });

    render(<AdminWorkspace user={admin} onLogout={vi.fn()} />);
    expect(await screen.findByText('Admin One')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Admin/ }));

    expect((await screen.findByRole('alert')).textContent).toContain('Unable to load permissions for the selected profiles.');
    expect(screen.getByRole('heading', { name: 'Create a staff account' })).toBeTruthy();
  });

  it('localizes the account creation form in French', async () => {
    render(<AdminWorkspace user={admin} onLogout={vi.fn()} language="fr" />);
    expect(await screen.findByText('Admin One')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Créer un compte du personnel' })).toBeTruthy();
    expect(screen.getByLabelText(/Numéro de téléphone/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Activation du compte' })).toBeTruthy();
  });

  it('loads the selected account detail before editing it', async () => {
    const originalHandler = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === `/api/v1/users/${admin.userId}`) return response(admin);
      return originalHandler ? originalHandler(input, init) : response({});
    });

    render(<AdminWorkspace user={admin} onLogout={vi.fn()} />);
    await screen.findByText('Admin One');
    fireEvent.click(screen.getByRole('button', { name: 'Edit access' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/api/v1/users/${admin.userId}`),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-access-token' }) }),
    ));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/users/permissions?profiles=ADMIN'),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-access-token' }) }),
    ));
    expect(await screen.findByRole('heading', { name: 'Edit staff access' })).toBeTruthy();
    expect(screen.queryByText('Profile Settings')).toBeNull();
  });
});
