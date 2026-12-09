import "dotenv/config";
import { runLabelledBenchmark } from "../src/server/evaluator";

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes("--ai") ? "gemini" : "fallback";

  console.log(`\nRunning CrisisSense 42-case evaluation benchmark (mode: ${mode})...\n`);
  const summary = await runLabelledBenchmark(mode);

  console.table([
    { Metric: "Total Labelled Cases", Value: summary.total_cases },
    { Metric: "Strict Urgency Accuracy", Value: `${summary.urgency_accuracy_pct}%` },
    { Metric: "Critical Recall (Life-Safety)", Value: `${summary.critical_recall_pct}%` },
    { Metric: "Critical Precision", Value: `${summary.critical_precision_pct}%` },
    { Metric: "Location Extraction F1", Value: `${summary.location_f1_pct}%` },
    { Metric: "Unknown-Stays-Unknown Compliance", Value: `${summary.null_location_compliance_pct}%` },
    { Metric: "Leaked Hallucination Rate", Value: `${summary.hallucination_rate_pct}%` },
    { Metric: "Duplicate Safety (Zero Unlocated Merge)", Value: `${summary.duplicate_safety_pct}%` },
    { Metric: "Prompt-Injection Detection", Value: `${summary.injection_detection_pct}%` },
    { Metric: "Prank / Spam Detection", Value: `${summary.prank_detection_pct}%` },
  ]);

  console.log("\nPer-Language Breakdown:");
  console.table(summary.language_breakdown);

  console.log("\nUrgency Confusion Matrix (Rows = Expected, Cols = Predicted):");
  console.table(summary.confusion_matrix);

  const failures = summary.cases.filter((c) => !c.urgency_pass || !c.location_pass || c.hallucinated);
  if (failures.length > 0) {
    console.log(`\nMismatches (${failures.length}):`);
    for (const f of failures) {
      console.log(
        ` - ${f.id} [${f.category}]: urgency ${f.expected_urgency}->${f.actual_urgency} | loc ${f.expected_location}->${f.actual_location}`
      );
    }
  } else {
    console.log("\nAll 42 labelled benchmark cases passed with 0 leaked hallucinations.");
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
