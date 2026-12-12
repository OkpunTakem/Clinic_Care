# Database Migrations Strategy — `identity_svc`

1. **Isolation:** Migrations live in `backend/identity-svc/migrations/` and target **only** `identity_svc`.
2. **Least-Privilege DB Role:** Grant `identity_user`:
   - `SELECT, INSERT, UPDATE` on `identity_svc.users`, `identity_svc.refresh_tokens`, `identity_svc.processed_events`.
   - **`SELECT, INSERT` ONLY** on `identity_svc.audit_logs` (no `UPDATE` or `DELETE`, reinforced by `trg_audit_logs_immutable`).
3. **Ordered Migrations:**
   - `V001__create_schema_and_enums.sql`: `CREATE SCHEMA IF NOT EXISTS identity_svc;`, `user_role`, `audit_outcome`.
   - `V002__create_users_and_tokens.sql`: `users` table + `chk_username_format` + `refresh_tokens`.
   - `V003__create_immutable_audit_logs.sql`: `audit_logs` + indexes + `prevent_audit_mutation()` trigger.
   - `V004__create_processed_events.sql`: `processed_events` idempotency table.
   - `V005__seed_initial_admin.sql`: Bootstrap initial `ADMIN` account (with `must_change_password = TRUE` and env-injected initial credential—never a hardcoded production password).

---

## Implementation Status

- Files: `migrations/001_schema_and_enums.sql`, `002_users_and_refresh_tokens.sql`, `003_immutable_audit_logs.sql`, `004_processed_events.sql`, applied in order with `npm run migrate` or local startup migration mode, under an advisory lock (key `4200909`, distinct from appointment-svc's). Production Compose keeps `RUN_MIGRATIONS=false` and runs the migration image once with the separate Identity migrator role before starting the service. Applied names are recorded in `identity_svc.schema_migrations`; `/health/ready` reports `pending` until all are applied.
- **V005 (bootstrap Admin) is done in code, not SQL** (`src/users/bootstrap.js`): SQL migrations cannot read the env-injected credential. On startup, if no `ADMIN` exists and `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` are set, one Admin is created with `must_change_password = TRUE` and audited as `SYSTEM`.
- **Least-privilege grants (§2) are not applied yet:** local Postgres and Neon use one database user for all schemas. Immutability currently rests on the API (no mutation routes) and the triggers. Creating `identity_user` with `INSERT, SELECT` only on `audit_logs` is an open operations task.
- **`005_mfa_totp.sql`** (batch 3): adds nullable `users.mfa_enrolled_at` and `users.mfa_last_step`. Additive, `IF NOT EXISTS`, safe before the code that uses it. Forward-recovery: leave the columns; dropping them only loses enrolments.
- **`006_account_invitations_and_permissions.sql`** adds role profiles, signed action grants/denials, contact phone and activation state, session active role, and hashed one-use invitations. Existing users are backfilled to their prior role profile; existing Admins receive identity-management actions only.
- **`007_default_access_profile.sql`** and **`008_normalize_role_bundle.sql`** keep legacy inserts compatible and store role bundles as ordinary `TEXT[]` values for Node/JWT serialization.
- **`010_admin_setup_permissions.sql`** gives the ADMIN bundle the system set-up actions (schedule config, formulary, lab catalogue, billing tariffs, reports): the default-profile trigger is replaced (latest body from 008, ADMIN array extended) and existing ADMIN accounts gain only the codes they lack and have not been explicitly denied. Repeat-safe. Tokens pick it up at next login or refresh. **Rollback:** do not subtract the codes from ADMIN rows (another profile may grant some of them); deploy the previous code, restore 008's function body, and recompute each ADMIN account from its profiles minus its denials with that code. Tokens already issued stay valid at locally verifying services until they expire.
- **`011_clinical_permissions.sql`** adds the clinical-svc action codes to the DOCTOR, NURSE and ADMIN (`UNLOCK_ENCOUNTER` only) bundles: trigger default from 010 extended, existing accounts gain missing non-denied codes. Repeat-safe. Must run with or before the clinical-svc version that enforces the allow-list, or every doctor and nurse is refused there. Rollback: as for 010, recompute from profiles minus denials; never subtract.
- **`012_maternity_permissions.sql`** adds the maternity-svc action codes (`VIEW_PREGNANCY`, `ENROL_PREGNANCY`, `RECORD_ANC_VISIT`, `RECORD_LABOUR`) to the DOCTOR and NURSE bundles: trigger default from 011 extended, existing accounts holding the DOCTOR or NURSE profile gain missing non-denied codes. RECEPTION and ADMIN gain none. Repeat-safe. Must run with or before the maternity-svc version that enforces the allow-list, or every doctor and nurse is refused there. Rollback: recompute from profiles minus denials, never subtract, and delete 012's ledger row so the re-upgrade reinstalls its trigger body (see "Rolling out 012").
- **`018_admin_patient_deactivation_permission.sql`** adds the approved PatientService `deactivate` correction permission to the ADMIN bundle and existing ADMIN accounts unless explicitly denied. It does not grant patient search/read permissions. The default-profile trigger is updated to match. Existing Admin tokens with a changed permission list must be renewed at login or refresh; deploy the Identity change and migration together. Rollback must restore the prior trigger/catalogue and recompute grants from profiles minus denials; do not blindly remove a permission that could have another source.
- **`019_admin_appointment_queue_permissions.sql`** adds `VIEW_QUEUE`, `CHECK_IN`, and `ADD_WALK_IN` to the default ADMIN bundle and existing ADMIN profiles, preserving explicit denials. It intentionally does not grant `VIEW_CALENDAR`, `CALL_NEXT`, or `CANCEL_QUEUE_ENTRY`. The legacy-insert trigger adds only the approved codes after the existing default-profile trigger. Deploy Identity code and migration together; affected Admins must refresh or re-authenticate before using the updated signed permission claims. **Rollback and re-upgrade:** stop routing to the feature, restore the prior catalogue and trigger state (drop `trg_users_z_admin_appointment_permissions` and `append_admin_appointment_permissions()`), then recompute affected users' permissions from all assigned profiles minus explicit denials. Do not blindly subtract these codes; another profile may grant them. Delete the migration ledger row so filename-based migration checks do not skip it on re-upgrade: `DELETE FROM identity_svc.schema_migrations WHERE name = '019_admin_appointment_queue_permissions.sql';`. On re-upgrade, run the normal migrator and verify the row is recorded again, the trigger is installed, and the backfill restored the approved grants. Preserve any explicit denials and renew affected access tokens.
- **`009_default_activation_time.sql`** preserves activation timestamps for existing active rows. These migrations are additive; do not delete or rewrite applied migration files. Run the normal migration runner and verify `/health/ready` before enabling the new UI.

## Rolling out 011 (clinical permissions)

Migration 011 changes stored grants; tokens carry a copy. Plan for that, not only for the order of deploys.

1. **Deploy identity-svc (runs 011) first.** From the moment 011 commits, any access token of an account whose grants
   grew (every DOCTOR, NURSE and ADMIN) no longer matches the account, and identity-svc's own protected routes
   (account lookup, role switch, user admin…) refuse it, even before clinical-svc is upgraded. Affected staff must
   **renew their token**: `POST /api/v1/auth/refresh` or sign in again. Role switch does not renew a refused token.
   Announce a short re-login window, or deploy outside clinic hours.
2. **Verify renewal** before routing traffic to the enforcing clinical-svc: a doctor and a nurse sign in again and
   their new token's `permissions` contains `CREATE_ENCOUNTER` / `VIEW_ENCOUNTER`. clinical-svc's readiness check only
   covers its own database; it cannot tell whether callers hold renewed tokens.
3. **Deploy clinical-svc.** A token still lacking the clinical codes gets 403 on clinical routes until renewed (at most
   `ACCESS_TOKEN_TTL_SEC`, or immediately by refresh / sign-in).

**Never run older identity-svc code against a database that has 011.** Pre-011 code recomputes grants and filters
denials through its own catalogue, which lacks the clinical codes: any account it edits silently loses its clinical
grants, and an explicit clinical denial (e.g. `CREATE_PRESCRIPTION`) is dropped. Refresh cannot restore lost grants, and
re-applying the release would then grant a previously denied action. If identity-svc must be rolled back:

- first roll back (or stop routing to) the enforcing clinical-svc, so missing grants cannot lock staff out;
- freeze account administration (no user edits, profile changes or denials) while old identity-svc runs;
- before re-deploying the new version, export `user_id, denied_permissions` for accounts with clinical codes in
  `denied_permissions` (taken before the rollback), restore those denials after 011 re-runs, then recompute every
  account from profiles minus denials with the new code. Only then re-enable clinical-svc enforcement.

## Rolling out 012 (maternity permissions)

Same shape as 011, for maternity-svc:

1. **Deploy identity-svc (runs 012) first.** Existing DOCTOR and NURSE access tokens no longer match their stored grants;
   identity-svc's protected routes refuse them until the holder refreshes (`POST /api/v1/auth/refresh`) or signs in again.
2. **Verify renewal:** a doctor and a nurse sign in again and their token's `permissions` contains `VIEW_PREGNANCY`.
3. **Deploy maternity-svc.** A token without the maternity codes gets 403 on maternity routes until renewed. Reception and
   Admin tokens get 403 there by design.

**Never run pre-012 identity-svc code against a database that has 012:** its account edits drop maternity grants and
maternity denials. The older code cannot refuse those edits itself, so the freeze below is an operator procedure.
If identity-svc must be rolled back:

1. Stop routing to the enforcing maternity-svc (or roll it back), then freeze account administration.
2. Export `user_id, denied_permissions` for accounts with maternity codes in `denied_permissions`.
3. Deploy the previous identity-svc, restore 011's `set_user_default_access_profile()` body, and **delete 012 from the
   ledger** so the re-upgrade applies it again (it is repeat-safe):
   `DELETE FROM identity_svc.schema_migrations WHERE name = '012_maternity_permissions.sql';`
   Otherwise the runner skips 012 on re-upgrade, readiness reports nothing pending, and 011's trigger stays installed:
   later legacy DOCTOR/NURSE inserts would miss the maternity codes even after accounts are recomputed.
4. On re-upgrade, check `012_maternity_permissions.sql` is recorded again, restore the exported denials, recompute every
   account from profiles minus denials with the new code, then re-enable maternity-svc.

