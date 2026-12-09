import test from "node:test";
import assert from "node:assert/strict";
import { ApiCircuitBreaker, BoundedTtlCache } from "../src/server/circuitBreaker";

test("circuit breaker trips after threshold failures, cools down to half_open, and closes on success", () => {
  const breaker = new ApiCircuitBreaker(3, 10_000);
  const t0 = 1_000_000;

  assert.equal(breaker.canRequest(t0), true);
  breaker.recordFailure(t0);
  breaker.recordFailure(t0 + 100);
  assert.equal(breaker.snapshot(t0 + 100).state, "closed");

  // 3rd failure opens circuit
  breaker.recordFailure(t0 + 200);
  assert.equal(breaker.snapshot(t0 + 200).state, "open");
  assert.equal(breaker.canRequest(t0 + 5_000), false);

  // After cooldown -> half_open probe allowed
  assert.equal(breaker.canRequest(t0 + 10_201), true);
  assert.equal(breaker.snapshot(t0 + 10_201).state, "half_open");

  // Success resets to closed
  breaker.recordSuccess();
  assert.equal(breaker.snapshot(t0 + 10_300).state, "closed");
  assert.equal(breaker.snapshot(t0 + 10_300).consecutive_failures, 0);
});

test("circuit breaker trips immediately on HTTP 429 rate-limit failure", () => {
  const breaker = new ApiCircuitBreaker(3, 60_000);
  const t0 = 2_000_000;
  breaker.recordFailure(t0, true);
  assert.equal(breaker.snapshot(t0).state, "open");
  assert.equal(breaker.canRequest(t0 + 1_000), false);
});

test("bounded TTL cache returns hits within TTL, expires after TTL, and evicts oldest entry at maxEntries", () => {
  const cache = new BoundedTtlCache<string>(1_000, 2);
  const t0 = 5_000_000;

  cache.set("a", "alpha", t0);
  cache.set("b", "beta", t0);
  assert.equal(cache.get("a", t0 + 500), "alpha");

  // Adding "c" should evict least-recently-used "b" (since "a" was just touched)
  cache.set("c", "gamma", t0 + 600);
  assert.equal(cache.get("b", t0 + 700), undefined);
  assert.equal(cache.get("a", t0 + 700), "alpha");
  assert.equal(cache.get("c", t0 + 700), "gamma");

  // After TTL expires
  assert.equal(cache.get("a", t0 + 1_500), undefined);
  assert.ok(cache.stats().hits >= 3);
});
