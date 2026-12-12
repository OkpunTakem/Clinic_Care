import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueueHub } from '../src/queue/realtime.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('QueueHub authority lifetime', () => {
  it('closes the stream and removes its subscription at the verified token expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    const req = new EventEmitter();
    req.user = { tokenExpiresAt: Math.floor(Date.now() / 1000) + 2 };
    const res = new EventEmitter();
    res.status = vi.fn(() => res);
    res.set = vi.fn(() => res);
    res.flushHeaders = vi.fn();
    res.write = vi.fn();
    res.end = vi.fn(() => res.emit('close'));
    const hub = new QueueHub();

    hub.subscribe(req, res, { doctorId: 'doctor-1', date: '2026-12-12' });
    expect(hub.subscriberCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(2000);

    expect(res.end).toHaveBeenCalledOnce();
    expect(hub.subscriberCount()).toBe(0);
  });

  it('does not close before an expiry beyond the maximum timer delay', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    const req = new EventEmitter();
    req.user = { tokenExpiresAt: Math.floor(Date.now() / 1000) + 2_147_483 + 2 };
    const res = new EventEmitter();
    res.status = vi.fn(() => res);
    res.set = vi.fn(() => res);
    res.flushHeaders = vi.fn();
    res.write = vi.fn();
    res.end = vi.fn(() => res.emit('close'));
    const hub = new QueueHub();

    hub.subscribe(req, res, { doctorId: 'doctor-1', date: '2026-12-12' });
    await vi.advanceTimersByTimeAsync(2_147_483_000);
    expect(res.end).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2_000);

    expect(res.end).toHaveBeenCalledOnce();
    expect(hub.subscriberCount()).toBe(0);
  });
});
