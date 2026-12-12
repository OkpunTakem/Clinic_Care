# Configuration — Laboratory Management (M4)

> Source: SRS §5 Constraints (SRS-CON-01); SRS §8 Functional Requirements; SRS-SEC-06, SRS-SEC-07

---

## 1. Environment Variables

The Laboratory Service is configured via environment variables. Secrets MUST NOT be committed to source control.

### Database

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `LAB_DB_HOST` | Yes | PostgreSQL host | `localhost` |
| `LAB_DB_PORT` | Yes | PostgreSQL port | `5432` |
| `LAB_DB_NAME` | Yes | Database name | `lab_db` |
| `LAB_DB_USER` | Yes | Service account username | `lab_svc_user` |
| `LAB_DB_PASSWORD` | Yes | Service account password | _(secret)_ |
| `LAB_DB_SSL` | No | Enable SSL for DB connection | `true` |
| `LAB_DB_MAX_CONNECTIONS` | No | Connection pool size | `20` |

### Application

| Variable | Required | Description | Default |
|----------|----------|-------------|---------|
| `PORT` | No | HTTP server port | `3004` |
| `NODE_ENV` | Yes | Runtime environment | `production` |
| `LOG_LEVEL` | No | Logging verbosity | `info` |
| `SERVICE_NAME` | No | Service identifier in logs | `laboratory-service` |

### Encryption (SRS-SEC-06)

| Variable | Required | Description |
|----------|----------|-------------|
| `LAB_PHI_ENCRYPTION_KEY` | Yes | 32-byte AES-256-GCM key encoded as 64 hexadecimal characters or Base64; encrypts PHI at rest. Keep the key stable: replacing it makes existing encrypted values unreadable because there is no old-key fallback and re-encryption is not implemented (`OD-LAB-010`). |

> Store the key in a secrets manager or encrypted config store — not in `.env` files committed to source control. Do not replace or rotate this key until a supported re-encryption process is available.

### Event Bus

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `EVENT_BUS_URL` | Yes | Message broker connection URL | `amqp://localhost:5672` |
| `EVENT_BUS_USER` | Yes | Broker username | `lab_svc` |
| `EVENT_BUS_PASSWORD` | Yes | Broker password | _(secret)_ |
| `EVENT_BUS_EXCHANGE` | No | Exchange name | `cliniccare.events` |
| `LAB_REQUEST_QUEUE` | No | Queue name for inbound events | `lab.request.created` |

### Authentication

| Variable | Required | Description |
|----------|----------|-------------|
| `JWKS_URL` | Yes for host-run/production | Identity Service JWKS endpoint reachable from LaboratoryService; for example `http://localhost:3002/api/v1/auth/jwks` on the local host |
| `JWT_ISSUER` | No | Expected `iss` claim; use `identity-svc` for Identity Service tokens |
| `JWT_SECRET` | Local tests only | HS256 test-token secret; do not use as host-run or production authentication |

### File Storage (Report Generation)

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `REPORT_STORAGE_PATH` | Yes | Local filesystem path for generated reports | `/data/lab-reports` |
| `REPORT_BASE_URL` | Yes | Base URL for report file access | `https://clinic.local/lab-reports` |

---

## 2. Database Migrations

Migrations are managed by **Flyway**. See `05-operations/migrations.md` for full details.

```bash
# Run migrations (production)
flyway -url=jdbc:postgresql://$LAB_DB_HOST:$LAB_DB_PORT/$LAB_DB_NAME \
       -user=$LAB_DB_USER \
       -password=$LAB_DB_PASSWORD \
       migrate
```

---

## 3. Android Configuration (SRS-SEC-07)

| Setting | Value |
|---------|-------|
| SQLite encryption | SQLCipher (enabled) |
| SQLCipher key | Derived from device keystore + user credential |
| Sync endpoint | `LAB_SYNC_URL` env var on Android build |
| Offline mode | Enabled for worklist and result entry |

---

## 4. Deployment Constraints (SRS-CON-01)

- **On-premises only.** No cloud connectivity.
- Node.js ≥ 18 LTS required.
- PostgreSQL ≥ 14 required.
- System runs on the clinic's local network; no internet-facing endpoints.

---

## 5. Feature Flags (Operational)

| Flag | Default | Description |
|------|---------|-------------|
| `OFFLINE_MODE_ENABLED` | `true` | Allow offline result entry on Android |
| `PRINT_REPORT_ENABLED` | `true` | Enable report generation endpoint |
| `CATALOGUE_MANAGEMENT_ENABLED` | `true` | Allow ADMIN catalogue operations |
