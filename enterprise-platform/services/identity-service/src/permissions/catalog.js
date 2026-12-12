import { ROLES } from '../auth/tokens.js';

const adminRoles = ['ADMIN'];

export const PERMISSIONS = Object.freeze([
  ['IDENTITY_CREATE_USER', 'admin', adminRoles],
  ['IDENTITY_LIST_USERS', 'admin', adminRoles],
  ['IDENTITY_EDIT_USER', 'admin', adminRoles],
  ['IDENTITY_UNLOCK_USER', 'admin', adminRoles],
  ['IDENTITY_RESET_PASSWORD', 'admin', adminRoles],
  ['IDENTITY_RESET_MFA', 'admin', adminRoles],
  ['IDENTITY_RESEND_INVITATION', 'admin', adminRoles],
  ['IDENTITY_VIEW_AUDIT', 'admin', adminRoles],
  // High-risk grant authority (unified-portal README, access-control Scenario F): assigning
  // privilege-management (IDENTITY_*) powers requires this authority explicitly. The bootstrap
  // Admin and every ADMIN-profile holder receive it (it is an IDENTITY_ code), and a deployment
  // can withhold it from specific administrators via deniedPermissions.
  ['IDENTITY_GRANT_HIGH_RISK', 'admin', adminRoles],
  ['BOOK_APPOINTMENT', 'nurse', ['NURSE', 'ADMIN']],
  ['VIEW_CALENDAR', 'appointments', ['DOCTOR', 'NURSE', 'CASHIER']],
  ['CANCEL_APPOINTMENT', 'nurse', ['NURSE', 'ADMIN']],
  ['MODIFY_APPOINTMENT', 'nurse', ['NURSE', 'ADMIN']],
  ['VIEW_APPOINTMENT_HISTORY', 'appointments', ['DOCTOR', 'NURSE', 'ADMIN']],
  ['MARK_NO_SHOW', 'nurse', ['NURSE', 'ADMIN']],
  ['CHECK_IN', 'nurse', ['NURSE', 'ADMIN']],
  ['VIEW_QUEUE', 'appointments', ['DOCTOR', 'NURSE', 'ADMIN']],
  ['ADD_WALK_IN', 'nurse', ['NURSE', 'ADMIN']],
  ['CALL_NEXT', 'appointments', ['DOCTOR']],
  ['CANCEL_QUEUE_ENTRY', 'nurse', ['NURSE']],
  ['READ_SCHEDULE_CONFIG', 'appointments', ROLES],
  ['CONFIGURE_SCHEDULE', 'appointments', ['ADMIN']],
  ['register', 'reception', ['ADMIN', 'NURSE']],
  ['update', 'reception', ['ADMIN', 'NURSE']],
  ['photoUpload', 'reception', ['ADMIN', 'NURSE']],
  ['barcode', 'reception', ['ADMIN', 'NURSE']],
  ['offlineSync', 'reception', ['ADMIN', 'NURSE']],
  ['deactivate', 'reception', ['ADMIN']],
  ['get', 'patients', ROLES],
  ['search', 'patients', ROLES],
  ['photoDownload', 'patients', ['ADMIN', 'NURSE', 'DOCTOR']],
  ['history', 'patients', ['DOCTOR', 'NURSE', 'CASHIER']],
  ['VIEW_PRESCRIPTIONS', 'pharmacy', ['PHARMACY', 'ADMIN']],
  ['DISPENSE', 'pharmacy', ['PHARMACY']],
  ['CANCEL_PRESCRIPTION', 'pharmacy', ['PHARMACY', 'ADMIN']],
  ['VIEW_FORMULARY', 'pharmacy', ['PHARMACY', 'ADMIN']],
  ['MANAGE_FORMULARY', 'pharmacy', ['ADMIN']],
  ['VIEW_INVENTORY', 'pharmacy', ['PHARMACY', 'ADMIN']],
  ['RECORD_STOCK_MOVEMENT', 'pharmacy', ['PHARMACY', 'ADMIN']],
  ['BILLING_VIEW_TARIFFS', 'billing', ['CASHIER', 'ADMIN']],
  ['BILLING_CREATE_TARIFF', 'billing', ['ADMIN']],
  ['BILLING_UPDATE_TARIFF', 'billing', ['ADMIN']],
  ['BILLING_LIST_INVOICES', 'billing', ['CASHIER', 'ADMIN']],
  ['BILLING_GET_INVOICE', 'billing', ['CASHIER', 'ADMIN']],
  ['BILLING_ADD_INVOICE_ITEM', 'billing', ['CASHIER', 'ADMIN']],
  ['BILLING_RECORD_PAYMENT', 'billing', ['CASHIER']],
  ['REPORT_DASHBOARD', 'reporting', ['ADMIN', 'DOCTOR', 'LABORATORY', 'PHARMACY']],
  ['REPORT_CLINICAL_ATTENDANCE', 'reporting', ['ADMIN', 'DOCTOR']],
  ['REPORT_CLINICAL_MORBIDITY', 'reporting', ['ADMIN', 'DOCTOR']],
  ['REPORT_FINANCIAL_REVENUE', 'reporting', ['ADMIN']],
  ['REPORT_LAB_TAT', 'reporting', ['ADMIN', 'LABORATORY']],
  ['REPORT_PHARMACY', 'reporting', ['ADMIN', 'PHARMACY']],
  ['REPORT_WAIT_TIMES', 'reporting', ['ADMIN']],
  ['REPORT_EXPORT', 'reporting', ['ADMIN', 'DOCTOR']],
  ['VIEW_CATALOGUE', 'laboratory', ['LABORATORY', 'ADMIN', 'DOCTOR']],
  ['MANAGE_CATALOGUE', 'laboratory', ['ADMIN']],
  ['VIEW_LAB_REQUESTS', 'laboratory', ['LABORATORY', 'ADMIN', 'DOCTOR']],
  ['UPDATE_LAB_STATUS', 'laboratory', ['LABORATORY', 'ADMIN']],
  ['ENTER_RESULT', 'laboratory', ['LABORATORY']],
  ['VALIDATE_RESULT', 'laboratory', ['LABORATORY']],
  ['PRINT_REPORT', 'laboratory', ['LABORATORY']],
  // clinical-svc (M3): must match services/clinical-service/src/auth/roles.js.
  ['CREATE_ENCOUNTER', 'clinical', ['DOCTOR']],
  ['VIEW_ENCOUNTER', 'clinical', ['DOCTOR', 'NURSE', 'ADMIN']],
  ['WRITE_SOAP', 'clinical', ['DOCTOR']],
  ['RECORD_VITALS', 'clinical', ['DOCTOR', 'NURSE']],
  ['MANAGE_DIAGNOSES', 'clinical', ['DOCTOR']],
  ['SEARCH_ICD10', 'clinical', ['DOCTOR', 'NURSE']],
  ['CREATE_PRESCRIPTION', 'clinical', ['DOCTOR']],
  ['CREATE_LAB_REQUEST', 'clinical', ['DOCTOR']],
  ['CREATE_REFERRAL', 'clinical', ['DOCTOR']],
  ['FINALISE_ENCOUNTER', 'clinical', ['DOCTOR']],
  ['UNLOCK_ENCOUNTER', 'clinical', ['ADMIN']],
  // maternity-svc: must match services/maternity-service/src/permissions.js. No Admin or Reception bundle grants
  // them: pregnancy and labour records are patient-level clinical data (FR-ANC-01: Nurse or Doctor).
  ['VIEW_PREGNANCY', 'maternity', ['DOCTOR', 'NURSE', 'ADMIN']],
  ['ENROL_PREGNANCY', 'maternity', ['DOCTOR', 'NURSE']],
  ['RECORD_ANC_VISIT', 'maternity', ['DOCTOR', 'NURSE']],
  ['RECORD_LABOUR', 'maternity', ['DOCTOR', 'NURSE']],
].map(([code, portal, roles]) => Object.freeze({ code, portal, roles })));

const permissionsByCode = new Map(PERMISSIONS.map((permission) => [permission.code, permission]));

const RECEPTION_PERMISSIONS = new Set([
  'register',
  'get',
  'search',
  'BOOK_APPOINTMENT',
  'VIEW_CALENDAR',
  'CHECK_IN',
  'VIEW_QUEUE',
  'ADD_WALK_IN',
]);

/**
 * System set-up the Admin owns (security-privacy.md): configuration and aggregate reporting, plus the views those
 * screens need. Several codes are ADMIN-only in the services (MANAGE_FORMULARY, MANAGE_CATALOGUE, CONFIGURE_SCHEDULE,
 * tariffs, financial / wait-time reports), so no other profile can grant them. Patient-level data (appointments,
 * patient records, prescriptions, lab requests, invoices) is deliberately left out except for the approved
 * queue/check-in/walk-in operational exception, including PatientService's status-only active-patient
 * validation using the signed CHECK_IN / ADD_WALK_IN claims, and the Admin-only patient deactivation
 * correction. This does not grant general patient reads. Admin calendar access remains excluded.
 * VIEW_INVENTORY is left out too: in pharmacy-svc it also opens per-drug stock movement history, which references
 * dispense records of prescriptions.
 */
const ADMIN_SETUP_PERMISSIONS = [
  'READ_SCHEDULE_CONFIG', 'CONFIGURE_SCHEDULE',
  'VIEW_QUEUE', 'CHECK_IN', 'ADD_WALK_IN',
  'VIEW_FORMULARY', 'MANAGE_FORMULARY',
  'VIEW_CATALOGUE', 'MANAGE_CATALOGUE',
  'BILLING_VIEW_TARIFFS', 'BILLING_CREATE_TARIFF', 'BILLING_UPDATE_TARIFF',
  'REPORT_DASHBOARD', 'REPORT_CLINICAL_ATTENDANCE', 'REPORT_CLINICAL_MORBIDITY', 'REPORT_FINANCIAL_REVENUE',
  'REPORT_LAB_TAT', 'REPORT_PHARMACY', 'REPORT_WAIT_TIMES', 'REPORT_EXPORT',
];

/**
 * Corrections the Admin performs without reading the record: unlocking a finalized encounter with a reason
 * (FR-CLN-09, SRS-BRL-03; the unlock and its reason are audited). VIEW_ENCOUNTER is NOT included: clinical
 * notes are patient-level data and need an explicit DOCTOR or NURSE profile.
 */
const ADMIN_OVERSIGHT_PERMISSIONS = ['UNLOCK_ENCOUNTER'];

const ADMIN_PERMISSIONS = new Set([
  ...PERMISSIONS.filter(({ code }) => code.startsWith('IDENTITY_')).map(({ code }) => code),
  ...ADMIN_SETUP_PERMISSIONS,
  ...ADMIN_OVERSIGHT_PERMISSIONS,
  'deactivate',
]);

const profileDefinitions = [
  { id: 'ADMIN', roles: ['ADMIN'], permissions: ADMIN_PERMISSIONS },
  { id: 'DOCTOR', roles: ['DOCTOR'] },
  { id: 'NURSE', roles: ['NURSE'] },
  { id: 'RECEPTION', roles: ['NURSE'], permissions: RECEPTION_PERMISSIONS },
  { id: 'LABORATORY', roles: ['LABORATORY'] },
  { id: 'PHARMACY', roles: ['PHARMACY'] },
  { id: 'CASHIER', roles: ['CASHIER'] },
];

const profileById = new Map(profileDefinitions.map((profile) => [profile.id, profile]));

export function permissionsForRoles(roles) {
  const selected = new Set(roles);
  return PERMISSIONS.filter((permission) => permission.roles.some((role) => selected.has(role)));
}

export function resolveProfiles(profiles) {
  const selected = new Set(profiles);
  const definitions = profileDefinitions.filter(({ id }) => selected.has(id));
  const roles = [...new Set(definitions.flatMap(({ roles: profileRoles }) => profileRoles))];
  const availableByRole = new Set(permissionsForRoles(roles).map(({ code }) => code));
  const permissions = new Set();
  for (const profile of definitions) {
    const profilePermissions = profile.permissions
      ? [...profile.permissions]
      : permissionsForRoles(profile.roles).map(({ code }) => code);
    for (const code of profilePermissions) {
      if (availableByRole.has(code)) permissions.add(code);
    }
  }
  return { roles, permissions: [...permissions] };
}

export function roleForProfile(profile) {
  return profileById.get(profile)?.roles[0] ?? null;
}

export function validateProfileSelection(profiles, deniedPermissions) {
  if (!Array.isArray(profiles) || profiles.length === 0 || profiles.some((profile) => !profileById.has(profile))) {
    return { field: 'profiles', reason: 'INVALID_PROFILE' };
  }
  if (new Set(profiles).size !== profiles.length) return { field: 'profiles', reason: 'DUPLICATE_PROFILE' };
  if (!Array.isArray(deniedPermissions) || deniedPermissions.some((code) => typeof code !== 'string')) {
    return { field: 'deniedPermissions', reason: 'INVALID_VALUE' };
  }
  if (new Set(deniedPermissions).size !== deniedPermissions.length) {
    return { field: 'deniedPermissions', reason: 'DUPLICATE_PERMISSION' };
  }
  const available = new Set(resolveProfiles(profiles).permissions);
  const invalid = deniedPermissions.find((code) => !permissionsByCode.has(code) || !available.has(code));
  return invalid ? { field: 'deniedPermissions', reason: 'PERMISSION_OUTSIDE_PROFILE_BUNDLE' } : null;
}

export function describePermissions(profiles, deniedPermissions = []) {
  const denied = new Set(deniedPermissions);
  const { permissions } = resolveProfiles(profiles);
  return permissions
    .map((code) => ({ ...permissionsByCode.get(code), denied: denied.has(code) }))
    .sort((left, right) => left.portal.localeCompare(right.portal) || left.code.localeCompare(right.code));
}

export function listRoleProfiles() {
  return profileDefinitions.map(({ id, roles }) => ({
    id,
    roles,
    name: id === 'RECEPTION' ? 'Reception' : id.charAt(0) + id.slice(1).toLowerCase(),
    permissions: resolveProfiles([id]).permissions,
  }));
}

export function profilesForRoles(roles) {
  return roles.filter((role) => ROLES.includes(role));
}

export function effectivePermissions(profiles, deniedPermissions = []) {
  const denied = new Set(deniedPermissions);
  return resolveProfiles(profiles).permissions.filter((code) => !denied.has(code));
}

/**
 * High-risk grants (unified-portal README Scenario F): any privilege-management (IDENTITY_*) code the
 * account did not hold before. Granting the ADMIN profile always lands here because its bundle is the
 * IDENTITY_ codes. Returns the newly granted high-risk codes, empty when the change is routine.
 */
export const GRANT_HIGH_RISK = 'IDENTITY_GRANT_HIGH_RISK';

export function highRiskGrants(beforePermissions = [], afterPermissions = []) {
  const held = new Set(beforePermissions);
  return [...new Set(afterPermissions)].filter((code) => code.startsWith('IDENTITY_') && !held.has(code));
}

/** Whether the acting administrator holds the explicit high-risk grant authority. */
export function mayGrantHighRisk(actor) {
  return Boolean(actor?.permissions?.includes?.(GRANT_HIGH_RISK));
}
