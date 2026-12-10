#!/usr/bin/env node
/**
 * Automated WCAG 2.1 Level A / AA Accessibility Audit powered by axe-core.
 *
 * Audits 4 operational views & color themes against `wcag2a`, `wcag2aa`, `wcag21a`, and `wcag21aa`:
 *   1. Control Room Dashboard (Light Theme)
 *   2. Control Room Dashboard (Dark Theme)
 *   3. Trust & Evaluation Analytics
 *   4. Citizen SOS & Offline SMS Portal
 *
 * Usage:
 *   npm run test:a11y
 *   AXE_BASE_URL=http://127.0.0.1:3000 npm run test:a11y
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";

const AXE_SOURCE_PATH = path.resolve(process.cwd(), "node_modules/axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

const SCENARIOS = [
  {
    name: "Control Room Dashboard (Light)",
    path: "/",
    clickSelector: null,
  },
  {
    name: "Control Room Dashboard (Dark)",
    path: "/",
    clickSelector: '[data-testid="theme-toggle-btn"]',
  },
  {
    name: "Trust & Evaluation Analytics",
    path: "/",
    clickSelector: '[data-testid="nav-item-analytics"]',
  },
  {
    name: "Citizen SOS & Offline SMS Portal",
    path: "/?mode=sos",
    clickSelector: null,
  },
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 3099;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/ready`);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/ready`);
}

async function runWithPlaywrightApi(baseUrl, axeSource) {
  let pw;
  try {
    pw = await import("playwright");
  } catch {
    return null;
  }

  const browser = await pw.chromium.launch({ headless: true });
  const results = [];
  try {
    for (const scenario of SCENARIOS) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        bypassCSP: true,
      });
      const page = await context.newPage();
      try {
        await page.goto(`${baseUrl}${scenario.path}`, {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });
        await page.waitForSelector("main", { timeout: 15000 });
        await page.waitForTimeout(900);
        if (scenario.clickSelector) {
          await page.locator(scenario.clickSelector).first().click();
          await page.waitForTimeout(700);
        }
        await page.addScriptTag({ content: axeSource });
        const report = await page.evaluate(async (tags) => {
          // eslint-disable-next-line no-undef
          return await window.axe.run(document, {
            runOnly: { type: "tag", values: tags },
          });
        }, WCAG_TAGS);
        results.push({
          route: scenario.name,
          path: scenario.path,
          violations: report.violations,
          passes: report.passes.length,
          incomplete: report.incomplete.length,
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  return results;
}

function runWithPlaywrightCli(baseUrl) {
  const results = [];

  try {
    for (const scenario of SCENARIOS) {
      const targetUrl = `${baseUrl}${scenario.path}`;
      execFileSync("playwright-cli", ["open", targetUrl], { stdio: "pipe" });
      const clickStep = scenario.clickSelector
        ? `await page.locator(${JSON.stringify(scenario.clickSelector)}).first().click();
           await page.waitForTimeout(700);`
        : "";
      const evalCode = `async (page) => {
        await page.waitForSelector("main", { timeout: 15000 });
        await page.waitForTimeout(900);
        await page.evaluate(() => {
          document.documentElement.classList.remove("dark");
          try { localStorage.removeItem("crisissense_theme"); } catch {}
        });
        await page.waitForTimeout(150);
        ${clickStep}
        await page.addScriptTag({ path: ${JSON.stringify(AXE_SOURCE_PATH)} });
        const report = await page.evaluate(async () => {
          return await window.axe.run(document, {
            runOnly: { type: "tag", values: ${JSON.stringify(WCAG_TAGS)} }
          });
        });
        return JSON.stringify({
          passes: report.passes.length,
          incomplete: report.incomplete.length,
          violations: report.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.map((n) => ({ target: n.target, failureSummary: n.failureSummary }))
          }))
        });
      }`;

      const out = execFileSync("playwright-cli", ["run-code", evalCode], {
        encoding: "utf8",
        maxBuffer: 10 * 1024 * 1024,
      });

      const lines = out.split(/\r?\n/);
      const resIdx = lines.findIndex((l) => l.trim() === "### Result");
      const rawLine = resIdx >= 0 ? (lines[resIdx + 1] ?? "").trim() : "";
      if (!rawLine) {
        throw new Error(`Could not find ### Result line in playwright-cli output:\n${out}`);
      }
      const firstParse = JSON.parse(rawLine);
      const parsed = typeof firstParse === "string" ? JSON.parse(firstParse) : firstParse;
      results.push({
        route: scenario.name,
        path: scenario.path,
        violations: parsed.violations,
        passes: parsed.passes,
        incomplete: parsed.incomplete,
      });
    }
  } finally {
    try {
      execFileSync("playwright-cli", ["close"], { stdio: "ignore" });
    } catch {
      // ignore if already closed
    }
  }

  return results;
}

async function main() {
  if (!fs.existsSync(AXE_SOURCE_PATH)) {
    throw new Error(`axe-core bundle not found at ${AXE_SOURCE_PATH}`);
  }
  const axeSource = fs.readFileSync(AXE_SOURCE_PATH, "utf8");

  let baseUrl = process.env.AXE_BASE_URL;
  let serverProc = null;

  if (!baseUrl) {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    let stderrBuf = "";
    serverProc = spawn(process.execPath, ["server.ts"], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        DATA_DIR: `/tmp/crisissense-axe-${port}`,
      },
      stdio: "pipe",
    });
    serverProc.stderr?.on("data", (chunk) => {
      stderrBuf += String(chunk);
    });
    try {
      await waitForHealth(baseUrl);
    } catch (err) {
      throw new Error(
        `${err instanceof Error ? err.message : String(err)}${stderrBuf ? `\nServer stderr:\n${stderrBuf}` : ""}`
      );
    }
  }

  try {
    let results = await runWithPlaywrightApi(baseUrl, axeSource);
    if (!results) {
      results = runWithPlaywrightCli(baseUrl);
    }

    let totalViolations = 0;
    console.log("\n=== CrisisSense WCAG 2.1 Level A / AA (axe-core) Multi-View Audit ===");
    for (const r of results) {
      const count = r.violations.length;
      totalViolations += count;
      console.log(
        `[${count === 0 ? "PASS" : "FAIL"}] ${r.route} (${r.path}): ${count} violations, ${r.passes} rules passed`
      );
      for (const v of r.violations) {
        console.error(`  - [${v.impact ?? "unknown"}] ${v.id}: ${v.help}`);
        for (const node of v.nodes.slice(0, 5)) {
          console.error(`      target: ${JSON.stringify(node.target)}`);
          if (node.failureSummary) {
            console.error(`      detail: ${node.failureSummary.replace(/\n/g, " ")}`);
          }
        }
      }
    }
    console.log(`Total WCAG 2.1 A/AA violations across ${results.length} views: ${totalViolations}\n`);

    if (totalViolations > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (serverProc) {
      serverProc.kill("SIGTERM");
    }
  }
}

main().catch((err) => {
  console.error("axe-core accessibility audit failed:", err);
  process.exit(1);
});
