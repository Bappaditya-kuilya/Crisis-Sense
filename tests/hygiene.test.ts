import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { TRANSLATIONS } from "../src/i18n/translations";

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

test("i18n key parity: EN, HI, and BN translation dictionaries have identical keys and non-empty values", () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const hiKeys = Object.keys(TRANSLATIONS.hi).sort();
  const bnKeys = Object.keys(TRANSLATIONS.bn).sort();

  assert.deepEqual(hiKeys, enKeys, "Hindi dictionary keys must match English keys");
  assert.deepEqual(bnKeys, enKeys, "Bengali dictionary keys must match English keys");

  for (const lang of ["en", "hi", "bn"] as const) {
    for (const key of enKeys) {
      const val = TRANSLATIONS[lang][key as keyof typeof TRANSLATIONS.en];
      assert.equal(typeof val, "string");
      assert.ok(val.trim().length > 0, `Empty translation for ${lang}.${key}`);
    }
  }
});

test("static security hygiene: zero raw HTML sinks, zero hardcoded secrets, zero client Gemini imports", () => {
  const srcRoot = path.resolve(process.cwd(), "src");
  const allSrcFiles = [...walkFiles(srcRoot), path.resolve(process.cwd(), "server.ts")];

  for (const file of allSrcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(process.cwd(), file);

    assert.equal(
      /dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\(/.test(content),
      false,
      `Prohibited raw HTML sink found in ${rel}`,
    );

    assert.equal(
      /AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{24,}|ghp_[A-Za-z0-9]{24,}/.test(content),
      false,
      `Hardcoded credential pattern detected in ${rel}`,
    );

    const isClientFile = rel !== "server.ts" && !rel.startsWith(`src${path.sep}server${path.sep}`);
    if (isClientFile) {
      assert.equal(
        /@google\/genai/.test(content),
        false,
        `Client file ${rel} must never import @google/genai`,
      );
      assert.equal(
        /GEMINI_API_KEY/.test(content),
        false,
        `Client file ${rel} must never reference GEMINI_API_KEY`,
      );
    }
  }

  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf8");
  assert.match(serverSrc, /app\.disable\(["']x-powered-by["']\)/);
});

test("versioned prompt documentation, CI workflow, Dockerfile, lockfile, SQLite gitignore, and modular pipeline files exist", () => {
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "README.md")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "SECURITY.md")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "prompts/v1.0.0.md")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "prompts/v2.3.0.md")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "Dockerfile")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), ".github/workflows/ci.yml")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "package-lock.json")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "bun.lock")), false);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "src/server/csp.ts")), true);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "src/server/operatorAuth.ts")), true);
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), "src/server/pipeline/visionStage.ts")),
    true,
  );
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), "src/server/pipeline/llmStages.ts")),
    true,
  );
  assert.equal(fs.existsSync(path.resolve(process.cwd(), "src/hooks/useOperatorAuth.ts")), true);
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), "src/hooks/useSimulationReplay.ts")),
    true,
  );
  assert.equal(
    fs.existsSync(path.resolve(process.cwd(), "src/components/ActiveWorkspace.tsx")),
    true,
  );

  const gitignore = fs.readFileSync(path.resolve(process.cwd(), ".gitignore"), "utf8");
  assert.match(gitignore, /\*\.sqlite/);
  assert.match(gitignore, /\*\.sqlite-wal/);
  assert.match(gitignore, /\*\.sqlite-shm/);
});
