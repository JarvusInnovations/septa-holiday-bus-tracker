// A small in-memory rate limiter: a fixed window per key. The game runs on
// one pod, so memory is the right place; limits reset on restart.

export class RateLimiter {
  constructor(windowMs) {
    this.windowMs = windowMs;
    this.windows = new Map();
    this.lastSweepMs = 0;
  }

  /**
   * Count a request against a key. Returns true if it is within the limit.
   */
  hit(key, limit, nowMs = Date.now()) {
    this.sweep(nowMs);
    let entry = this.windows.get(key);
    if (!entry || nowMs >= entry.resetAt) {
      entry = { count: 0, resetAt: nowMs + this.windowMs };
      this.windows.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= limit;
  }

  /** Seconds until a key's window resets. */
  retryAfterSeconds(key, nowMs = Date.now()) {
    const entry = this.windows.get(key);
    return entry ? Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000)) : 1;
  }

  // Forget finished windows now and again, so memory doesn't grow
  sweep(nowMs) {
    if (nowMs - this.lastSweepMs < this.windowMs) return;
    this.lastSweepMs = nowMs;
    for (const [key, entry] of this.windows) {
      if (nowMs >= entry.resetAt) this.windows.delete(key);
    }
  }
}
