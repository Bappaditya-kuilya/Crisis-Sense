/**
 * Production resilience layer for Gemini API calls:
 * 1. Circuit Breaker — prevents cascading failures and quota hammering during API outages.
 * 2. 15-minute Bounded LRU Triage Cache — repeated replays (e.g., Simulate Night) cost 0 API calls.
 */

export type CircuitState = "closed" | "open" | "half_open";

export interface CircuitBreakerSnapshot {
  state: CircuitState;
  consecutive_failures: number;
  cooldown_remaining_ms: number;
  total_trips: number;
}

export class ApiCircuitBreaker {
  private state: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedAt = 0;
  private totalTrips = 0;

  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(failureThreshold = 3, cooldownMs = 60_000) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
  }

  canRequest(nowMs = Date.now()): boolean {
    if (this.state === "closed") return true;
    if (this.state === "open") {
      if (nowMs - this.openedAt >= this.cooldownMs) {
        this.state = "half_open";
        return true;
      }
      return false;
    }
    // half_open allows a single probe
    return true;
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.state = "closed";
    this.openedAt = 0;
  }

  recordFailure(nowMs = Date.now(), isRateLimit429 = false): void {
    this.consecutiveFailures += 1;
    // Immediately trip on HTTP 429 rate-limit or after consecutive failures
    if (
      isRateLimit429 ||
      this.consecutiveFailures >= this.failureThreshold ||
      this.state === "half_open"
    ) {
      this.state = "open";
      this.openedAt = nowMs;
      this.totalTrips += 1;
    }
  }

  reset(): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAt = 0;
    this.totalTrips = 0;
  }

  snapshot(nowMs = Date.now()): CircuitBreakerSnapshot {
    const remaining =
      this.state === "open" ? Math.max(0, this.cooldownMs - (nowMs - this.openedAt)) : 0;
    return {
      state: this.state === "open" && remaining === 0 ? "half_open" : this.state,
      consecutive_failures: this.consecutiveFailures,
      cooldown_remaining_ms: remaining,
      total_trips: this.totalTrips,
    };
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private hits = 0;
  private misses = 0;

  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 15 * 60 * 1000, maxEntries = 250) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string, nowMs = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (nowMs >= entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Refresh recency (LRU)
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: string, value: T, nowMs = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: nowMs + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
    this.hits = 0;
    this.misses = 0;
  }

  stats(): { size: number; hits: number; misses: number; hit_rate_pct: number } {
    const total = this.hits + this.misses;
    return {
      size: this.store.size,
      hits: this.hits,
      misses: this.misses,
      hit_rate_pct: total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 0,
    };
  }
}

export const geminiCircuitBreaker = new ApiCircuitBreaker(3, 60_000);
