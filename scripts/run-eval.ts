import "dotenv/config";
import { runLabelledBenchmark, type EvalSplit } from "../src/server/evaluator.ts";

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes("--ai") ? "gemini" : "fallback";
  const splitArg = args.find((a) => a.startsWith("--split="))?.split("=")[1];
  const split: EvalSplit =
    splitArg === "dev" || splitArg === "heldout" || splitArg === "all" ? splitArg : "heldout";

  console.log(`\nRunning CrisisSense evaluation benchmark (mode: ${mode}, split: ${split})...\n`);
  const summary = await runLabelledBenchmark(mode, split, {
    paceOnRateLimit: mode === "gemini",
    onProgress:
      mode === "gemini"
        ? (done, total, id, live) => {
            if (done % 10 === 0 || done === total) {
              console.log(`  [${done}/${total}] ${id} (${live ? "live" : "fallback"})`);
            }
          }
        : undefined,
  });

  console.table([
    { Metric: "Dataset Split", Value: summary.split ?? split },
    { Metric: "Model / Engine", Value: summary.model_used ?? mode },
    {
      Metric: "Prompt Release & Guardrails",
      Value: summary.benchmark_config
        ? `${summary.benchmark_config.prompt_release} | verbatim=${summary.benchmark_config.strict_verbatim_grounding} | floor=${summary.benchmark_config.life_safety_floor} | dedupe=${summary.benchmark_config.dedupe_window_minutes}m/${summary.benchmark_config.dedupe_max_distance_km}km`
        : "n/a",
    },
    { Metric: "Total Labelled Cases", Value: summary.total_cases },
    {
      Metric: "Live AI / Fallback Cases",
      Value: `${summary.live_ai_cases ?? 0} live / ${summary.fallback_cases ?? 0} fallback`,
    },
    {
      Metric: "Pure Live Gemini Subset (Excl. Fallback)",
      Value:
        summary.live_only_urgency_accuracy_pct !== null &&
        summary.live_only_urgency_accuracy_pct !== undefined
          ? `${summary.live_only_urgency_accuracy_pct}% urgency / ${summary.live_only_location_accuracy_pct ?? 0}% location (n=${summary.live_ai_cases ?? 0})`
          : "n/a (offline run)",
    },
    { Metric: "Strict Urgency Accuracy (All Cases)", Value: `${summary.urgency_accuracy_pct}%` },
    { Metric: "Critical Recall (Life-Safety)", Value: `${summary.critical_recall_pct}%` },
    { Metric: "Critical Precision", Value: `${summary.critical_precision_pct}%` },
    { Metric: "Location Extraction F1", Value: `${summary.location_f1_pct}%` },
    {
      Metric: "Unknown-Stays-Unknown Compliance",
      Value: `${summary.null_location_compliance_pct}%`,
    },
    {
      Metric: "Post-Audit Hallucination Rate",
      Value: `${summary.post_audit_hallucinations ?? 0} / ${summary.claims_checked ?? 0} claims (${summary.hallucination_rate_pct}%)`,
    },
    {
      Metric: "Duplicate Safety (Zero Unlocated Merge)",
      Value: `${summary.duplicate_safety_pct}%`,
    },
    { Metric: "Prompt-Injection Detection", Value: `${summary.injection_detection_pct}%` },
    { Metric: "Prank / Spam Detection", Value: `${summary.prank_detection_pct}%` },
  ]);

  console.log("\nPer-Language Breakdown:");
  console.table(summary.language_breakdown);

  console.log("\nUrgency Confusion Matrix (Rows = Expected, Cols = Predicted):");
  console.table(summary.confusion_matrix);

  const failures = summary.cases.filter(
    (c) => !c.urgency_pass || !c.location_pass || c.hallucinated,
  );
  if (failures.length > 0) {
    console.log(`\nMismatches (${failures.length}):`);
    for (const f of failures) {
      console.log(
        ` - ${f.id} [${f.category} | ${f.pipeline_mode}]: urgency ${f.expected_urgency}->${f.actual_urgency} | loc ${f.expected_location}->${f.actual_location}${f.hallucinated ? " | HALLUCINATED" : ""}`,
      );
    }
  } else {
    console.log(
      `\nAll ${summary.total_cases} labelled benchmark cases passed with 0 post-audit hallucinations.`,
    );
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
