import assert from "node:assert/strict";
import test from "node:test";
import { parseBulkMessages } from "../src/utils/bulkMessages.ts";
import { validatePhotoFile, MAX_PHOTO_BYTES } from "../src/utils/photoIntake.ts";

test("parseBulkMessages splits one message per line and trims blanks", () => {
  const result = parseBulkMessages("  first report \n\nsecond report  \nthird");
  assert.deepEqual(result, { ok: true, messages: ["first report", "second report", "third"] });
});

test("parseBulkMessages extracts text/message fields from a JSON array", () => {
  const raw = JSON.stringify([
    "plain string",
    { text: "from text field" },
    { message: "from message field" },
    { other: "ignored" },
    42,
    null,
  ]);
  const result = parseBulkMessages(raw);
  assert.deepEqual(result, {
    ok: true,
    messages: ["plain string", "from text field", "from message field"],
  });
});

test("parseBulkMessages rejects malformed JSON arrays with a guidance error", () => {
  const result = parseBulkMessages("[{text: broken json");
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /Invalid JSON array format/);
});

test("parseBulkMessages returns an empty list for blank input", () => {
  assert.deepEqual(parseBulkMessages("   \n  "), { ok: true, messages: [] });
});

test("validatePhotoFile accepts supported types under the size cap", () => {
  assert.equal(validatePhotoFile({ type: "image/jpeg", size: MAX_PHOTO_BYTES }), null);
  assert.equal(validatePhotoFile({ type: "image/webp", size: 1024 }), null);
});

test("validatePhotoFile rejects unsupported types and oversized files", () => {
  assert.match(validatePhotoFile({ type: "image/gif", size: 100 }) ?? "", /JPEG, PNG, or WebP/);
  assert.match(
    validatePhotoFile({ type: "image/png", size: MAX_PHOTO_BYTES + 1 }) ?? "",
    /under 1\.8 MB/,
  );
});
