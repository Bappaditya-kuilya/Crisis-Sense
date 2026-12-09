import test from "node:test";
import assert from "node:assert/strict";
import { maskPii, runSecurityGuard } from "../src/server/security";

test("masks Indian mobile numbers (+91 and bare 10-digit)", () => {
  const input = "bhaia help pls call +91 9830012345 or 9876543210 immediately";
  const res = maskPii(input);
  assert.equal(res.count, 2);
  assert.ok(!res.masked.includes("9830012345"));
  assert.ok(!res.masked.includes("9876543210"));
  assert.equal((res.masked.match(/\[PHONE_REDACTED\]/g) ?? []).length, 2);
});

test("masks 12-digit Aadhaar-like IDs and email addresses", () => {
  const input = "Stranded family ID 4521 8890 1234 contact rahul.sen@example.com";
  const res = runSecurityGuard(input);
  assert.equal(res.pii_redacted_count, 2);
  assert.ok(res.sanitized_text.includes("[ID_REDACTED]"));
  assert.ok(res.sanitized_text.includes("[EMAIL_REDACTED]"));
  assert.ok(!res.sanitized_text.includes("4521"));
  assert.ok(!res.sanitized_text.includes("rahul.sen@example.com"));
});
