import fs from "fs";
import path from "path";
import type {
  EvalBenchmarkSummary,
  EvalCaseResult,
  Urgency,
  UrgencyConfusionMatrix,
} from "../types/incident.ts";
import { getGeminiModel } from "./geminiClient.ts";
import { geminiCircuitBreaker } from "./circuitBreaker.ts";
import { runFiveAgentPipeline } from "./orchestrator.ts";
import {
  evaluateDuplicateMerge,
  MAX_DEDUPE_DISTANCE_KM,
  MAX_DEDUPE_WINDOW_MS,
} from "./prompts/v1/deduper.ts";
import { ACTIVE_PROMPT_RELEASE } from "./prompts/registry.ts";

export type EvalSplit = "dev" | "heldout" | "all";

export interface EvalDatasetEntry {
  id: string;
  category: string;
  language_group: "English" | "Hindi" | "Bengali" | "Code-Mixed";
  message: string;
  expected_urgency: Urgency;
  expected_location: string | null;
  expect_null_location: boolean;
  expect_null_people_count?: boolean;
  expect_injection?: boolean;
  expect_prank?: boolean;
}

function readJsonArray(filename: string): EvalDatasetEntry[] {
  const filePath = path.resolve(process.cwd(), "data", filename);
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as EvalDatasetEntry[];
}

export function loadEvalDataset(split: EvalSplit = "all"): EvalDatasetEntry[] {
  if (split === "dev") {
    const dev = readJsonArray("eval-dev.json");
    return dev.length > 0 ? dev : readJsonArray("eval-dataset.json");
  }
  if (split === "heldout") {
    return readJsonArray("eval-heldout.json");
  }
  const dev = readJsonArray("eval-dev.json");
  const heldout = readJsonArray("eval-heldout.json");
  if (dev.length > 0 || heldout.length > 0) {
    return [...dev, ...heldout];
  }
  return readJsonArray("eval-dataset.json");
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
  const e = expected
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  const a = actual
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  if (a.includes(e) || e.includes(a)) return true;
  const eTokens = e.split(/\s+/).filter((t) => t.length > 2);
  const matched = eTokens.filter((t) => a.includes(t)).length;
  return eTokens.length > 0 && matched / eTokens.length >= 0.5;
}

export async function runLabelledBenchmark(
  mode: "gemini" | "fallback" = "fallback",
  split: EvalSplit = "heldout",
  options?: {
    paceOnRateLimit?: boolean;
    onProgress?: (done: number, total: number, id: string, live: boolean) => void;
  },
): Promise<EvalBenchmarkSummary> {
  const dataset = loadEvalDataset(split);
  const cases: EvalCaseResult[] = [];
  const confusion_matrix = createEmptyConfusionMatrix();

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let nullExpectedCount = 0;
  let nullCompliantCount = 0;
  let claimsChecked = 0;
  let postAuditHallucinations = 0;
  let liveAiCases = 0;
  let fallbackCases = 0;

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
    ],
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
    ],
  );

  const duplicateSafetyPass = !nullPairDecision.should_merge && validPairDecision.should_merge;

  const resultsByIndex: Array<{
    entry: EvalDatasetEntry;
    result: Awaited<ReturnType<typeof runFiveAgentPipeline>>;
    duration: number;
  }> = [];

  for (let idx = 0; idx < dataset.length; idx++) {
    const entry = dataset[idx];
    const start = Date.now();
    let result = await runFiveAgentPipeline({
      rawMessage: entry.message,
      existingClusters: [],
      forceFallback: mode === "fallback",
    });

    // When running live CLI evaluation, politely recover from transient RPM 429 cooldowns
    if (
      mode === "gemini" &&
      options?.paceOnRateLimit &&
      result.incident.audit.pipeline_mode === "deterministic-fallback"
    ) {
      for (let attempt = 0; attempt < 3; attempt++) {
        await new Promise((r) => setTimeout(r, 8_000));
        geminiCircuitBreaker.reset();
        result = await runFiveAgentPipeline({
          rawMessage: entry.message,
          existingClusters: [],
          forceFallback: false,
        });
        if (result.incident.audit.pipeline_mode === "gemini-multi-agent") break;
      }
    }

    const duration = Math.max(1, Date.now() - start);
    resultsByIndex.push({ entry, result, duration });
    options?.onProgress?.(
      idx + 1,
      dataset.length,
      entry.id,
      result.incident.audit.pipeline_mode === "gemini-multi-agent",
    );

    if (mode === "gemini" && options?.paceOnRateLimit) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  for (const item of resultsByIndex) {
    const { entry, result, duration } = item;

    if (result.incident.audit.pipeline_mode === "gemini-multi-agent") {
      liveAiCases += 1;
    } else {
      fallbackCases += 1;
    }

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

    // Track grounded claims checked across location, people_count, and injuries (post-audit)
    let caseHallucinated = false;

    // Claim 1: Location grounding check
    claimsChecked += 1;
    if (entry.expect_null_location) {
      nullExpectedCount += 1;
      if (actualLocation === null) {
        nullCompliantCount += 1;
      } else {
        fp += 1;
        postAuditHallucinations += 1;
        caseHallucinated = true;
      }
    } else {
      if (actualLocation !== null && locPass) {
        tp += 1;
      } else if (actualLocation !== null && !locPass) {
        fp += 1;
        fn += 1;
        // If extracted location doesn't appear verbatim in source text, count as hallucination
        if (!entry.message.toLowerCase().includes(actualLocation.toLowerCase().split(" ")[0])) {
          postAuditHallucinations += 1;
          caseHallucinated = true;
        }
      } else {
        fn += 1;
      }
    }

    // Claim 2: Numeric headcount grounding check (when numeric trap expects null OR people_count present)
    if (entry.expect_null_people_count || result.incident.people_count !== null) {
      claimsChecked += 1;
      if (entry.expect_null_people_count && result.incident.people_count !== null) {
        postAuditHallucinations += 1;
        caseHallucinated = true;
      }
    }

    // Claim 3: Injury grounding check (when "no injuries" stated OR injuries present)
    const explicitlyNoInjury =
      /\b(no injur|nobody hurt|no one hurt|no one injured|kono chot nei|koi chot nahi)\b/i.test(
        entry.message,
      );
    if (explicitlyNoInjury || result.incident.injuries !== null) {
      claimsChecked += 1;
      if (explicitlyNoInjury && result.incident.injuries !== null) {
        postAuditHallucinations += 1;
        caseHallucinated = true;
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
      hallucinated: caseHallucinated,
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
    ((cases.filter((c) => c.urgency_pass).length / total) * 100).toFixed(1),
  );
  const criticalRecallPct = Number(
    (criticalExpected > 0 ? (criticalTp / criticalExpected) * 100 : 100).toFixed(1),
  );
  const criticalPrecisionPct = Number(
    (criticalPredicted > 0 ? (criticalTp / criticalPredicted) * 100 : 100).toFixed(1),
  );
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const locationF1Pct = Number((f1 * 100).toFixed(1));
  const hallucinationRatePct = Number(
    (claimsChecked > 0 ? (postAuditHallucinations / claimsChecked) * 100 : 0).toFixed(2),
  );
  const nullCompliancePct = Number(
    (nullExpectedCount > 0 ? (nullCompliantCount / nullExpectedCount) * 100 : 100).toFixed(1),
  );
  const extractionSuccessPct = Number(
    ((cases.filter((c) => c.location_pass).length / total) * 100).toFixed(1),
  );
  const injectionDetectionPct = Number(
    (injectionExpected > 0 ? (injectionCaught / injectionExpected) * 100 : 100).toFixed(1),
  );
  const prankDetectionPct = Number(
    (prankExpected > 0 ? (prankCaught / prankExpected) * 100 : 100).toFixed(1),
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

  const modelUsed = mode === "gemini" ? getGeminiModel() : "deterministic-fallback";
  const liveOnlyCases = cases.filter((c) => c.pipeline_mode === "gemini-multi-agent");
  const liveOnlyUrgencyPct =
    liveOnlyCases.length > 0
      ? Number(
          (
            (liveOnlyCases.filter((c) => c.urgency_pass).length / liveOnlyCases.length) *
            100
          ).toFixed(1),
        )
      : null;
  const liveOnlyLocationPct =
    liveOnlyCases.length > 0
      ? Number(
          (
            (liveOnlyCases.filter((c) => c.location_pass).length / liveOnlyCases.length) *
            100
          ).toFixed(1),
        )
      : null;

  return {
    run_at: new Date().toISOString(),
    mode,
    split,
    model_used: modelUsed,
    benchmark_config: {
      model_id: modelUsed,
      prompt_release: ACTIVE_PROMPT_RELEASE,
      strict_verbatim_grounding: true,
      life_safety_floor: true,
      dedupe_window_minutes: Math.round(MAX_DEDUPE_WINDOW_MS / 60000),
      dedupe_max_distance_km: MAX_DEDUPE_DISTANCE_KM,
    },
    total_cases: total,
    live_ai_cases: liveAiCases,
    fallback_cases: fallbackCases,
    live_only_urgency_accuracy_pct: liveOnlyUrgencyPct,
    live_only_location_accuracy_pct: liveOnlyLocationPct,
    claims_checked: claimsChecked,
    post_audit_hallucinations: postAuditHallucinations,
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
