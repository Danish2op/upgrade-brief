// A fixed window limit per client address, in this process's memory. Several processes would need a shared store.

export function createRateLimit(limit: number, windowMs = 60_000, maxClients = 5_000) {
  let windowStart = 0;
  let counts = new Map<string, number>();
  // Seconds to wait, or 0 when the request may pass.
  return function secondsToWait(client: string, now = Date.now()): number {
    if (now - windowStart >= windowMs) {
      windowStart = now;
      counts = new Map();
    }
    const count = (counts.get(client) ?? 0) + 1;
    if (count > limit || (count === 1 && counts.size >= maxClients)) {
      return Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
    }
    counts.set(client, count);
    return 0;
  };
}
