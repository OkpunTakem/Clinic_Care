// WHAT: Enforces action permissions from the single role policy.
// COVERS: role based access control
// USES: role-policy.js and AppError
import { can } from '../config/role-policy.js';
import { AppError } from '../domain/errors.js';

export function authorize(action) {
  return (req, res, next) => !(Array.isArray(req.user?.permissions) && !req.user.permissions.includes(action))
    && !req.user?.deniedPermissions?.includes(action) && can(req.user?.role, action)
    ? next() : next(new AppError('ERR_FORBIDDEN', 'You are not allowed to perform this action.'));
}

export function authorizeAny(actions) {
  return (req, res, next) => actions.some((action) =>
    Array.isArray(req.user?.permissions)
    && req.user.permissions.includes(action)
    && !req.user?.deniedPermissions?.includes(action)
    && can(req.user?.role, action))
    ? next() : next(new AppError('ERR_FORBIDDEN', 'You are not allowed to perform this action.'));
}
