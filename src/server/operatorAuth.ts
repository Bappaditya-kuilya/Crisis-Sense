import crypto from "crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";

function sha256Digest(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function timingSafeTokenEquals(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  return crypto.timingSafeEqual(sha256Digest(candidate), sha256Digest(expected));
}

function extractOperatorToken(req: Request): string | null {
  const headerKey = req.header("x-operator-key");
  if (typeof headerKey === "string" && headerKey.trim().length > 0) {
    return headerKey.trim();
  }
  const auth = req.header("authorization");
  if (typeof auth === "string") {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * Optional server-side operator write guard for control-room mutations.
 * - When `OPERATOR_API_KEY` is configured in the environment, all state-mutating
 *   operator routes require a matching `X-Operator-Key` or `Authorization: Bearer` token
 *   verified via constant-time comparison.
 * - When `OPERATOR_API_KEY` is unset (local preview / demo mode), requests pass through
 *   so evaluators can test human verification without extra credentials.
 * - Citizen intake routes (`/api/triage`, `/api/webhooks/twilio-sms`) remain intentionally
 *   unauthenticated and protected by sliding-window rate limits + SecurityGuard.
 */
export function createOperatorWriteGuard(options?: {
  getExpectedKey?: () => string | undefined;
}): RequestHandler {
  const resolveKey = options?.getExpectedKey ?? (() => process.env.OPERATOR_API_KEY);

  return function operatorWriteGuard(req: Request, res: Response, next: NextFunction): void {
    const expected = resolveKey()?.trim();
    if (!expected) {
      next();
      return;
    }

    const provided = extractOperatorToken(req);
    if (!provided || !timingSafeTokenEquals(provided, expected)) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="CrisisSense Operator"');
      res.status(401).json({
        error: "Operator authentication required for control-room write action.",
      });
      return;
    }

    next();
  };
}
