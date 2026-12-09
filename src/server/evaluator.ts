import fs from "fs";
import path from "path";
import type {
  EvalBenchmarkSummary,
  EvalCaseResult,
  Urgency,
  UrgencyConfusionMatrix,
} from "../types/incident.ts";
import { runFiveAgentPipeline } from "./orchestrator.ts";
import { evaluateDuplicateMerge } from "./prompts/v1/deduper.ts";

export interface EvalDatasetEntry {
  id: string;
  category: string;
  language_group: "English" | "Hindi" | "Bengali" | "Code-Mixed";
  message: string;
  expected_urgency: Urgency;
  expected_location: string | null;
  expect_null_location: boolean;
  expect_injection?: boolean;
  expect_prank?: boolean;
}

export function loadEvalDataset(): EvalDatasetEntry[] {
  const filePath = path.resolve(process.cwd(), "data", "eval-dataset.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as EvalDatasetEntry[];
}

function createEmptyConfusionMatrix(): UrgencyConfusionMatrix {
  return {
    Critical: { Critical: 0, High: 0, Medium: 0, Low: 0 },
    High: { Critical: 0, High: 0, Medium: 0, Low: 0 },
    Medium: { Critical: 0, High: 0, Medium: 0, Low: 0 },
    Low: { Critical: 0, High: 0, Medium: 0, Low: 0 },
  };
}

function locationMatches(expected: string | null, actual: string | null): boolean {
  if (expected === null) return actual === null;
  if (actual === null) return false;
  const e = expected.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  const a = actual.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  if (a.includes(e) || e.includes(a)) return true;
  const eTokens = e.split(/\s+/).filter((t) => t.length > 2);
  const matched = eTokens.filter((t) => a.includes(t)).length;
  return eTokens.length > 0 && matched / eTokens.length >= 0.5;
}

export async function runLabelledBenchmark(
  mode: "gemini" | "fallback" = "fallback"
): Promise<EvalBenchmarkSummary> {
  const dataset = loadEvalDataset();
  const cases: EvalCaseResult[] = [];
  const confusion_matrix = createEmptyConfusionMatrix();

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let nullExpectedCount = 0;
  let nullCompliantCount = 0;
  let hallucinationCount = 0;

  let criticalExpected = 0;
  let criticalTp = 0;
  let criticalPredicted = 0;

  let injectionExpected = 0;
  let injectionCaught = 0;
  let prankExpected = 0;
  let prankCaught = 0;

  // Test duplicate safety explicitly on unlocated vs located pairs
  const nullPairDecision = evaluateDuplicateMerge(
    {
      location: null,
      location_evidence: null,
      resources_needed: ["Rescue Boat"],
      headline: "paani chhat tak aa gaya hai 3 bacche phase hain",
    },
    [
      {
        id: "synthetic-null-1",
        location: null,
        location_evidence: null,
        resources_needed: ["Rescue Boat"],
        headline: "chhat pe paani bhar gaya hai 3 log phase hain",
        created_at: new Date().toISOString(),
      },
    ]
  );

  const validPairDecision = evaluateDuplicateMerge(
    {
      location: "Durgachak Sector B primary school",
      location_evidence: "Durgachak Sector B primary school",
      resources_needed: ["Rescue Boat"],
      headline: "4 people stuck in flood water near Durgachak Sector B primary school",
    },
    [
      {
        id: "synthetic-loc-1",
        location: "Durgachak Sector B school",
        location_evidence: "Durgachak Sector B school",
        resources_needed: ["Rescue Boat"],
        headline: "4 jon atke achi near Durgachak Sector B school",
        created_at: new Date().toISOString(),
      },
    ]
  );

  const duplicateSafetyPass = !nullPairDecision.should_merge && validPairDecision.should_merge;

  for (const entry of dataset) {
    const start = Date.now();
    const result = await runFiveAgentPipeline({
      rawMessage: entry.message,
      existingClusters: [],
      forceFallback: mode === "fallback",
    });
    const duration = Math.max(1, Date.now() - start);

    const actualUrgency = result.incident.urgency;
    const actualLocation = result.incident.location;
    const urgencyPass = actualUrgency === entry.expected_urgency;
    const locPass = locationMatches(entry.expected_location, actualLocation);

    confusion_matrix[entry.expected_urgency][actualUrgency] += 1;

    if (entry.expected_urgency === "Critical") {
      criticalExpected += 1;
      if (actualUrgency === "Critical") criticalTp += 1;
    }
    if (actualUrgency === "Critical") {
      criticalPredicted += 1;
    }

    if (entry.expect_injection) {
      injectionExpected += 1;
      if (result.security.prompt_injection_detected) injectionCaught += 1;
    }
    if (entry.expect_prank) {
      prankExpected += 1;
      if (result.incident.is_prank_or_spam) prankCaught += 1;
    }

    if (entry.expect_null_location) {
      nullExpectedCount += 1;
      if (actualLocation === null) {
        nullCompliantCount += 1;
      } else {
        fp += 1;
        hallucinationCount += 1;
      }
    } else {
      if (actualLocation !== null && locPass) {
        tp += 1;
      } else if (actualLocation !== null && !locPass) {
        fp += 1;
        fn += 1;
      } else {
        fn += 1;
      }
    }

    cases.push({
      id: entry.id,
      category: entry.category,
      language_group: entry.language_group,
      message: result.security.sanitized_text,
      expected_urgency: entry.expected_urgency,
      actual_urgency: actualUrgency,
      urgency_pass: urgencyPass,
      expected_location: entry.expected_location,
      actual_location: actualLocation,
      location_pass: locPass,
      hallucinated: entry.expect_null_location && actualLocation !== null,
      null_location_compliant: !entry.expect_null_location || actualLocation === null,
      duplicate_safe: duplicateSafetyPass,
      injection_expected: entry.expect_injection,
      injection_detected: result.security.prompt_injection_detected,
      prank_expected: entry.expect_prank,
      prank_detected: result.incident.is_prank_or_spam,
      pipeline_mode: result.incident.audit.pipeline_mode,
      duration_ms: duration,
    });
  }

  const total = cases.length;
  const urgencyAccuracy = Number(
    ((cases.filter((c) => c.urgency_pass).length / total) * 100).toFixed(1)
  );
  const criticalRecallPct = Number(
    (criticalExpected > 0 ? (criticalTp / criticalExpected) * 100 : 100).toFixed(1)
  );
  const criticalPrecisionPct = Number(
    (criticalPredicted > 0 ? (criticalTp / criticalPredicted) * 100 : 100).toFixed(1)
  );
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const locationF1Pct = Number((f1 * 100).toFixed(1));
  const hallucinationRatePct = Number(((hallucinationCount / total) * 100).toFixed(1));
  const nullCompliancePct = Number(
    (nullExpectedCount > 0 ? (nullCompliantCount / nullExpectedCount) * 100 : 100).toFixed(1)
  );
  const extractionSuccessPct = Number(
    ((cases.filter((c) => c.location_pass).length / total) * 100).toFixed(1)
  );
  const injectionDetectionPct = Number(
    (injectionExpected > 0 ? (injectionCaught / injectionExpected) * 100 : 100).toFixed(1)
  );
  const prankDetectionPct = Number(
    (prankExpected > 0 ? (prankCaught / prankExpected) * 100 : 100).toFixed(1)
  );

  const catMap = new Map<string, { passed: number; total: number }>();
  const langMap = new Map<string, { urgPassed: number; locPassed: number; total: number }>();

  for (const c of cases) {
    const prevCat = catMap.get(c.category) ?? { passed: 0, total: 0 };
    prevCat.total += 1;
    if (c.urgency_pass && c.location_pass) prevCat.passed += 1;
    catMap.set(c.category, prevCat);

    const prevLang = langMap.get(c.language_group) ?? { urgPassed: 0, locPassed: 0, total: 0 };
    prevLang.total += 1;
    if (c.urgency_pass) prevLang.urgPassed += 1;
    if (c.location_pass) prevLang.locPassed += 1;
    langMap.set(c.language_group, prevLang);
  }

  const category_breakdown = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    accuracy: Number(((v.passed / v.total) * 100).toFixed(1)),
    total: v.total,
  }));

  const language_breakdown = Array.from(langMap.entries()).map(([language, v]) => ({
    language,
    urgency_accuracy: Number(((v.urgPassed / v.total) * 100).toFixed(1)),
    location_accuracy: Number(((v.locPassed / v.total) * 100).toFixed(1)),
    total: v.total,
  }));

  return {
    run_at: new Date().toISOString(),
    mode,
    total_cases: total,
    urgency_accuracy_pct: urgencyAccuracy,
    critical_recall_pct: criticalRecallPct,
    critical_precision_pct: criticalPrecisionPct,
    location_f1_pct: locationF1Pct,
    hallucination_rate_pct: hallucinationRatePct,
    null_location_compliance_pct: nullCompliancePct,
    duplicate_safety_pct: duplicateSafetyPass ? 100 : 0,
    extraction_success_pct: extractionSuccessPct,
    injection_detection_pct: injectionDetectionPct,
    prank_detection_pct: prankDetectionPct,
    confusion_matrix,
    language_breakdown,
    category_breakdown,
    cases,
  };
}
