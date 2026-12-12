# API

All JSON success responses use `{ "status": "success", "data": ..., "meta": ... }`; metadata includes `requestId` and timestamp. Errors use `{ "status": "error", "error": { "code", "message", ... } }`. `X-Correlation-ID` is accepted when it is a valid UUID, otherwise a new value is generated and returned.

## Staff API

Base path: `/api/v1/patients`. All routes require a staff-realm Bearer token unless noted. Roles are specified in `src/config/role-policy.js`.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /` | ADMIN, NURSE | Register patient. Returns 201 for new record; duplicate candidate conflict may include candidates. |
| `GET /` | All staff roles | Search by `q`, `clinicId`, `phone`, and/or `dob`; supports `page` and `pageSize`. |
| `GET /:patientId` | Staff with signed `get` permission | Fetch role-appropriate patient projection. The default Admin bundle does not include `get`. |
| `GET /:patientId/appointment-validation` | ADMIN or NURSE with signed `CHECK_IN` or `ADD_WALK_IN` | Validate that the patient is active; returns only `{ active: true }`, with no patient details. Missing or inactive patients return 404. |
| `PUT /:patientId` | ADMIN, NURSE | Update permitted patient fields. |
| `DELETE /:patientId` | Any authenticated staff token | Always refused; returns `ERR_DELETION_NOT_ALLOWED`. |
| `PATCH /:patientId/deactivate` | ADMIN | Set INACTIVE or DECEASED with reason. |
| `GET /:patientId/barcode` | ADMIN, NURSE | Return patient card data and CODE_128 value. |
| `GET /:patientId/history` | DOCTOR, NURSE, CASHIER (category-limited) | Fetch paginated downstream history. |
| `PUT /:patientId/photo` | ADMIN, NURSE | Upload raw JPEG body (max 2 MiB). |
| `GET /:patientId/photo` | ADMIN, NURSE, DOCTOR | Download JPEG. |
| `POST /offline-registrations` | ADMIN, NURSE | Sync 1–100 offline registration operations. |

The frontend exposes an authenticated Nurse manual JSON submission form for
`POST /offline-registrations`. It submits already prepared, ordered,
idempotency-keyed operations and displays per-operation results; it does not
provide offline capture, local storage, or queue/replay. The separate Admin
deactivation correction is accessible only through the `deactivate` permission,
requires a reason, and does not grant patient-record read access.

The staff API requires JSON request bodies for JSON writes; photo upload is `image/jpeg`. Search defaults to page 1 and page size 20, capped by `SEARCH_MAX_PAGE_SIZE` (default 100). UUID search is additionally restricted to ADMIN/NURSE/DOCTOR.

For staff routes, if the verified JWT contains `permissions`, the action must be listed; matching codes in `deniedPermissions` are denied. Both veto before role authorization. Old tokens without `permissions` retain role behavior; role mappings and object-level access remain unchanged.

The appointment-validation route requires an explicit signed `CHECK_IN` or `ADD_WALK_IN` claim in addition to the ADMIN/NURSE role. It does not grant or require the general `get` permission and returns no demographic fields.

## Patient portal API

Base path: `/api/v1`. Auth routes are public; protected routes require a patient-realm access Bearer token.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /patient-auth/register` | Public | Create portal registration and start phone verification. |
| `POST /patient-auth/login` | Public | Login with ClinicCare ID or phone and password. |
| `POST /patient-auth/otp/request` | Public | Request phone-verification or password-reset OTP. |
| `POST /patient-auth/otp/verify` | Public | Verify OTP; password-reset verification returns a reset-scoped token. |
| `POST /patient-auth/password/reset` | Public, reset token required in body | Change password, clear lock state, revoke refresh tokens. |
| `POST /patient-auth/refresh` | Public, refresh token in body | Rotate refresh token and issue new access token. |
| `POST /patient-auth/logout` | Patient access token | Revoke the matching refresh token. |
| `GET /patient-portal/me` | Patient access token | Return the authenticated patient's own profile. |
| `PATCH /patient-portal/me` | Patient access token | Update supported own-profile fields. |
| `POST /patient-portal/me/photo` | Patient access token | Upload raw JPEG body (max 2 MiB). |
| `GET /patient-portal/me/photo` | Patient access token | Download own JPEG. |

## HTML pages

- Staff pages: `/staff/patients` (search), `/new`, `/:patientId`, `/:patientId/edit`, `/:patientId/deactivate`, `/:patientId/card`, `/:patientId/history`, and `/:patientId/photo`.
- Portal pages: `/portal/register`, `/verify-phone`, `/login`, `/forgot-password`, `/reset-password`, `/me`, `/me/edit`, and `/me/photo`; logout is `POST /portal/logout`.
- Page mutations use origin checks. Staff pages require staff cookie authentication; patient profile pages require patient cookie authentication.

## Common behavior

- `GET /health` is an unauthenticated liveness endpoint.
- Payload limits are 1 MiB for JSON/form bodies and 2 MiB for JPEG.
- Error codes/status mappings are summarized in [validation and errors](../04-security-quality/validation-and-errors.md).
