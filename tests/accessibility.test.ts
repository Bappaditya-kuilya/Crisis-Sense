import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { TRANSLATIONS } from "../src/i18n/translations";
import { htmlLangForLocale } from "../src/hooks/useThemeAndLocale";
import { PROMPT_REGISTRY, ACTIVE_PROMPT_RELEASE } from "../src/server/prompts/registry";

test("accessibility: htmlLangForLocale maps EN/HI/BN to valid BCP-47 tags", () => {
  assert.equal(htmlLangForLocale("en"), "en");
  assert.equal(htmlLangForLocale("hi"), "hi");
  assert.equal(htmlLangForLocale("bn"), "bn");
});

test("accessibility: HI and BN dictionaries contain authentic Devanagari and Bengali scripts", () => {
  assert.match(TRANSLATIONS.hi.incidentQueue, /[\u0900-\u097F]/);
  assert.match(TRANSLATIONS.hi.disclaimer, /[\u0900-\u097F]/);
  assert.match(TRANSLATIONS.hi.routeNearest, /[\u0900-\u097F]/);

  assert.match(TRANSLATIONS.bn.incidentQueue, /[\u0980-\u09FF]/);
  assert.match(TRANSLATIONS.bn.disclaimer, /[\u0980-\u09FF]/);
  assert.match(TRANSLATIONS.bn.routeNearest, /[\u0980-\u09FF]/);
});

test("accessibility: global stylesheet honors prefers-reduced-motion", () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), "src/index.css"), "utf8");
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
});

test("accessibility: all dialogs and drawers wire useModalFocusTrap with ARIA dialog semantics", () => {
  const modalFiles = [
    "src/components/IntakeModal.tsx",
    "src/components/IncidentDetailDrawer.tsx",
    "src/components/SitRepModal.tsx",
    "src/components/NotificationCenterDrawer.tsx",
  ];

  for (const rel of modalFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.match(src, /useModalFocusTrap/, `${rel} must use useModalFocusTrap`);
    assert.match(src, /role="dialog"/, `${rel} must declare role="dialog"`);
    assert.match(src, /aria-modal="true"/, `${rel} must declare aria-modal="true"`);
  }
});

test("prompt registry: semantic versions, 7 pipeline modules, and changelogs are complete", () => {
  assert.match(ACTIVE_PROMPT_RELEASE, /^v\d+\.\d+\.\d+$/);
  assert.equal(PROMPT_REGISTRY.active_release, ACTIVE_PROMPT_RELEASE);
  assert.equal(PROMPT_REGISTRY.modules.length, 7);

  for (const mod of PROMPT_REGISTRY.modules) {
    assert.match(mod.active_version, /^v\d+\.\d+\.\d+$/);
    assert.ok(mod.guardrails.length >= 2, `${mod.agent} must document guardrails`);
    assert.ok(mod.changelog.length >= 2, `${mod.agent} must maintain version history`);
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), mod.module_path)),
      true,
      `Missing prompt module file: ${mod.module_path}`,
    );
  }
});
