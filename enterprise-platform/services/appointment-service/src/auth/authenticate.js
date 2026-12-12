import { createPublicKey } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { forbidden, unauthorized } from '../http/errors.js';
import { ALL_ROLES, isAllowed } from './permissions.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Builds a token verifier from config. Identity tokens require the configured
 * issuer and staff API audience; local HS256 tokens remain available for tests.
 */
export function createTokenVerifier({
  jwtSecret, jwksUrl, identityJwtPublicKey, jwtIssuer = '',
  staffApiAudience = 'cliniccare-staff-apis',
}) {
  let key;
  let algorithms;
  let audience;
  if (identityJwtPublicKey) {
    key = createPublicKey(identityJwtPublicKey);
    algorithms = ['RS256'];
    audience = staffApiAudience;
  } else if (jwksUrl) {
    key = createRemoteJWKSet(new URL(jwksUrl));
    algorithms = ['RS256', 'ES256'];
    audience = staffApiAudience;
  } else if (jwtSecret) {
    key = new TextEncoder().encode(jwtSecret);
    algorithms = ['HS256'];
  } else {
    throw new Error('Either JWT_SECRET or JWKS_URL must be configured');
  }

  return async function verify(token) {
    const { payload } = await jwtVerify(token, key, {
      algorithms,
      ...(jwtIssuer ? { issuer: jwtIssuer } : {}),
      ...(audience ? { audience } : {}),
    });
    const role = payload.role;
    if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) {
      throw new Error('token sub is not a UUID');
    }
    if (!ALL_ROLES.includes(role)) {
      throw new Error('token role is not recognised');
    }
    const deniedPermissions = payload.deniedPermissions ?? [];
    if (!Array.isArray(deniedPermissions) || deniedPermissions.some((action) => typeof action !== 'string')) {
      throw new Error('token deniedPermissions claim is invalid');
    }
    if (payload.permissions !== undefined
      && (!Array.isArray(payload.permissions) || payload.permissions.some((action) => typeof action !== 'string'))) {
      throw new Error('token permissions claim is invalid');
    }
    return {
      userId: payload.sub.toLowerCase(),
      role,
      tokenExpiresAt: payload.exp,
      ...(payload.permissions === undefined ? {} : { permissions: payload.permissions }),
      deniedPermissions,
      name: typeof payload.name === 'string' ? payload.name : (typeof payload.username === 'string' ? payload.username : null),
      lang: payload.lang === 'fr' ? 'fr' : 'en',
    };
  };
}

/** Requires a valid `Authorization: Bearer <token>` and sets `req.user`. */
export function authenticate(verify) {
  return async (req, _res, next) => {
    const header = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) return next(unauthorized());
    try {
      // correlationId rides along with the caller so audit records can carry it (SRS-INT-24).
      req.user = { ...(await verify(match[1].trim())), correlationId: req.id ?? null };
      req.token = match[1].trim();
      return next();
    } catch {
      return next(unauthorized('The bearer token is invalid or expired'));
    }
  };
}

/** Allows the request only if the caller's role holds `action` in the §1.4 matrix. */
export function authorize(action) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if ((Array.isArray(req.user.permissions) && !req.user.permissions.includes(action))
      || req.user.deniedPermissions?.includes(action)) return next(forbidden());
    if (!isAllowed(action, req.user.role)) return next(forbidden());
    return next();
  };
}
