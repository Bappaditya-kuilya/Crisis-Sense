import type { Request, Response, NextFunction } from "express";

interface WindowBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_BUCKETS = 1000;

/**
 * Resolves a non-spoofable client identifier for rate limiting.
 * Never trusts client-controlled leftmost X-Forwarded-For entries unless explicitly behind
 * a trusted reverse proxy (req.ip with Express trust proxy), falling back to socket remoteAddress.
 */
export function resolveRateLimitClientIp(req: Request): string {
  const socketIp = req.socket?.remoteAddress;
  const expressIp = typeof req.ip === "string" && req.ip.trim().length > 0 ? req.ip.trim() : null;
  const raw = expressIp || socketIp || "local";
  return raw.replace(/^::ffff:/, "").slice(0, 64);
}

/**
 * Lightweight in-memory sliding-window rate limiter with strict bounded LRU eviction.
 * Prevents abuse, header-spoofing bypasses, unbounded memory growth, and runaway Gemini spend.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  name: string;
  maxBuckets?: number;
}) {
  const buckets = new Map<string, WindowBucket>();
  const { windowMs, maxRequests, name } = options;
  const maxBuckets = Math.max(10, options.maxBuckets ?? DEFAULT_MAX_BUCKETS);

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const ip = resolveRateLimitClientIp(req);
    const key = `${name}:${ip}`;
    const now = Date.now();

    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      // Evict expired entries first, then oldest entry if still at hard capacity
      if (buckets.size >= maxBuckets) {
        for (const [k, b] of buckets.entries()) {
          if (now >= b.resetAt) buckets.delete(k);
        }
        while (buckets.size >= maxBuckets) {
          const oldestKey = buckets.keys().next().value;
          if (!oldestKey) break;
          buckets.delete(oldestKey);
        }
      }
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    } else {
      // Refresh LRU position on active key
      buckets.delete(key);
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, maxRequests - bucket.count);
    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > maxRequests) {
      res.status(429).json({
        error: "Rate limit exceeded. Please wait briefly before sending additional requests.",
        retry_after_seconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      });
      return;
    }

    next();
  };
}
