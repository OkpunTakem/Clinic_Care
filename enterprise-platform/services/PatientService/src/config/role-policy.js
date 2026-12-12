// WHAT: Centralizes staff role capabilities and projection decisions.
// COVERS: role-based access control, OPEN(DEC-PAT-15)
// USES: no external modules
export const STAFF_ROLES = ['ADMIN', 'NURSE', 'DOCTOR', 'CASHIER', 'LABORATORY', 'PHARMACY'];
const policy = {
  register: ['ADMIN', 'NURSE'], update: ['ADMIN', 'NURSE'], photoUpload: ['ADMIN', 'NURSE'],
  barcode: ['ADMIN', 'NURSE'], offlineSync: ['ADMIN', 'NURSE'], deactivate: ['ADMIN'],
  get: STAFF_ROLES, search: STAFF_ROLES, uuidSearch: ['ADMIN', 'NURSE', 'DOCTOR'],
  photoDownload: ['ADMIN', 'NURSE', 'DOCTOR'], history: ['DOCTOR', 'NURSE', 'CASHIER'],
  historyAll: ['DOCTOR', 'NURSE'],
  CHECK_IN: ['ADMIN', 'NURSE'], ADD_WALK_IN: ['ADMIN', 'NURSE'],
  fullProjection: ['ADMIN', 'NURSE', 'DOCTOR'],
  showDeactivationReason: ['ADMIN']
};
export const can = (role, action) => Boolean(policy[action]?.includes(role));
export const projectionFor = (role) => can(role, 'fullProjection') ? 'full' : 'limited';
export const rolesFor = (action) => [...(policy[action] ?? [])];
export function historyCategories(role) {
  if (['DOCTOR', 'NURSE'].includes(role)) return ['ENCOUNTER', 'LAB_RESULT', 'PRESCRIPTION', 'PAYMENT'];
  return role === 'CASHIER' ? ['PAYMENT'] : [];
}
