# Runbook — Laboratory Management (M4)

> Operational procedures for the Laboratory Service (Node.js microservice)

---

## 1. Service Overview

| Item | Value |
|------|-------|
| Service name | `laboratory-service` |
| Default port | `3004` |
| Database | PostgreSQL (`lab_db`) |
| Runtime | Node.js ≥ 18 LTS |
| Deployment | On-premises only (SRS-CON-01) |
| Health check | `GET /health` |

---

## 2. Starting / Stopping the Service

### Start

```bash
cd /opt/cliniccare/laboratory-service
NODE_ENV=production node dist/main.js
```

Or via process manager (PM2):

```bash
pm2 start ecosystem.config.js --only laboratory-service
pm2 save
```

### Stop

```bash
pm2 stop laboratory-service
```

### Restart

```bash
pm2 restart laboratory-service
```

### View logs (PM2)

```bash
pm2 logs laboratory-service --lines 100
```

---

## 3. Health Check

```bash
curl -s http://localhost:3004/health | jq
```

Expected response:

```json
{
  "status": "healthy",
  "database": "connected",
  "eventBus": "connected",
  "version": "1.0.0"
}
```

If `database` or `eventBus` shows `disconnected`, follow the relevant section below.

---

## 4. Database Connection Issues

**Symptom:** Health check returns `"database": "disconnected"` or service fails to start.

**Steps:**

1. Verify PostgreSQL is running:
   ```bash
   systemctl status postgresql
   ```

2. Test connection manually:
   ```bash
   psql -h $LAB_DB_HOST -U $LAB_DB_USER -d $LAB_DB_NAME -c "SELECT 1;"
   ```

3. Check environment variables are set:
   ```bash
   echo $LAB_DB_HOST $LAB_DB_PORT $LAB_DB_NAME $LAB_DB_USER
   ```

4. Check connection pool — if connections exhausted, restart service to release:
   ```bash
   pm2 restart laboratory-service
   ```

5. If DB is down, escalate to infrastructure team. The service will not process requests.

---

## 5. Event Bus Connection Issues

**Symptom:** Health check returns `"eventBus": "disconnected"`; `lab.request.created.v1` events are not consumed.

**Steps:**

1. Verify message broker is running (e.g., RabbitMQ):
   ```bash
   systemctl status rabbitmq-server
   ```

2. Check broker management UI for queue status:
   - Queue `lab.request.created` should be present and consuming.

3. Restart the service to reconnect:
   ```bash
   pm2 restart laboratory-service
   ```

4. Check for dead-letter queue buildup — events that failed processing accumulate in `lab.request.created.dlq`. Investigate errors before replaying.

---

## 6. Stuck Lab Requests

**Symptom:** Lab requests remain in an intermediate status (e.g., `SPECIMEN_RECEIVED`) for an unexpected duration.

**Investigation:**

```sql
-- Find requests stuck in an intermediate status for > 24 hours
SELECT lab_request_id, status, urgency, requested_at, updated_at
FROM lab_request
WHERE status IN ('SPECIMEN_RECEIVED', 'IN_PROGRESS', 'RESULT_PENDING_VALIDATION')
  AND updated_at < NOW() - INTERVAL '24 hours'
ORDER BY urgency DESC, updated_at ASC;
```

**Resolution:**
- If genuinely stuck (staff error or system issue), notify lab staff to continue processing via the UI.
- Do NOT manually update status in the DB — this bypasses application logic, audit trail, and event publishing.

---

## 7. Failed Event: `lab.result.validated.v1` Not Published

**Symptom:** Result is AVAILABLE in the database but the requesting doctor did not receive a notification.

**Steps:**

1. Check the audit log for `LAB_RESULT_AVAILABLE` event — confirms the transition completed.

2. Check the event bus dead-letter queue for publish failures.

3. If the event was never published (e.g., service crashed between DB commit and event publish):
   - Identify the affected `labRequestId`.
   - Re-trigger the event publish via an admin endpoint or by replaying from the audit log.
   - Notify the requesting doctor manually if urgent.

---

## 8. PHI Encryption Key Replacement

Key rotation is **not supported** (`OD-LAB-010`). Stored values use AES-256-GCM and the service has no old-key fallback;
replacing `LAB_PHI_ENCRYPTION_KEY` makes existing encrypted values unreadable. No re-encryption script or process is
available.

Keep the current key securely backed up and unchanged. Do not replace, revoke, or rotate it until a supported,
tested re-encryption process and recovery procedure are approved. If the key is changed accidentally, restore the
previous key immediately; do not attempt to validate or rewrite stored ciphertext using a replacement key.

---

## 9. Database Backup

```bash
# Full backup of lab_db
pg_dump -h $LAB_DB_HOST -U $LAB_DB_USER -F c -b -v \
    -f /backups/lab_db_$(date +%Y%m%d_%H%M%S).dump $LAB_DB_NAME
```

Backups should run nightly via cron. PHI is included — backup files must be stored securely (encrypted at rest) and access restricted.

---

## 10. Applying Migrations

See `05-operations/migrations.md` for full migration runbook. Quick reference:

```bash
# Check pending migrations
flyway -url=jdbc:postgresql://$LAB_DB_HOST:$LAB_DB_PORT/$LAB_DB_NAME \
       -user=$LAB_DB_USER -password=$LAB_DB_PASSWORD info

# Apply pending migrations
flyway -url=jdbc:postgresql://$LAB_DB_HOST:$LAB_DB_PORT/$LAB_DB_NAME \
       -user=$LAB_DB_USER -password=$LAB_DB_PASSWORD migrate
```

**Always back up the database before applying migrations.**

---

## 11. Escalation Contacts

| Issue | Escalate to |
|-------|------------|
| Database down | Infrastructure / DBA team |
| Event bus down | Infrastructure team |
| PHI data breach suspected | Security officer + clinic management |
| Application bug in lab result validation | Development team |
| Laboratory staff cannot access worklist | IT support → check JWT auth service |
