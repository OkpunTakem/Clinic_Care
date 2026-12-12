/**
 * In-process Server-Sent Events hub for live queue updates (FR-APT-03, TC-APT-006).
 *
 * Clients subscribe per doctor and day and receive a small `queue.updated`
 * notice, then re-fetch GET /api/queue. The notice carries no patient data, so
 * the GET endpoint's access rules stay the single place that decides what each
 * caller may see.
 *
 * Limitation: subscribers live in this process' memory, which is fine for one
 * appointment-svc instance on the clinic LAN. Running several replicas would
 * need a shared channel (e.g. Postgres LISTEN/NOTIFY or the OD-08 event bus).
 */
export class QueueHub {
  constructor({ heartbeatMs = 25_000 } = {}) {
    this.channels = new Map(); // `${doctorId}:${date}` → Set<res>
    this.heartbeatMs = heartbeatMs;
  }

  static key(doctorId, date) {
    return `${doctorId}:${date}`;
  }

  /** Attaches an Express response as an SSE stream until disconnect or token expiry. */
  subscribe(req, res, { doctorId, date }) {
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    this.#send(res, 'ready', { doctorId, queueDate: date });

    const key = QueueHub.key(doctorId, date);
    if (!this.channels.has(key)) this.channels.set(key, new Set());
    const subscribers = this.channels.get(key);
    subscribers.add(res);

    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), this.heartbeatMs);
    const expiresAt = req.user.tokenExpiresAt * 1000;
    let authorityExpiry;
    const closeAtExpiry = () => {
      const remainingMs = expiresAt - Date.now();
      if (remainingMs <= 0) {
        res.end();
        return;
      }
      authorityExpiry = setTimeout(closeAtExpiry, Math.min(remainingMs, 2_147_483_647));
      authorityExpiry.unref?.();
    };
    closeAtExpiry();
    res.on('close', () => {
      clearInterval(heartbeat);
      clearTimeout(authorityExpiry);
      subscribers.delete(res);
      if (subscribers.size === 0) this.channels.delete(key);
    });
  }

  /** Tells every subscriber of this doctor's queue for this day to refresh. */
  notify(doctorId, date, reason) {
    const subscribers = this.channels.get(QueueHub.key(doctorId, date));
    if (!subscribers) return 0;
    const data = { doctorId, queueDate: date, reason, at: new Date().toISOString() };
    for (const res of subscribers) this.#send(res, 'queue.updated', data);
    return subscribers.size;
  }

  subscriberCount() {
    let n = 0;
    for (const s of this.channels.values()) n += s.size;
    return n;
  }

  #send(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}
