import { benchmarkRuleEngine, evaluateCorpus } from "./corpus/evaluate";

// ── Report ──

const { rows, metrics } = evaluateCorpus();
const perf = benchmarkRuleEngine();

for (const row of rows) {
  const problems = [
    row.missed.length ? `MISSED ${row.missed.join(",")}` : "",
    row.unexpected.length ? `UNEXPECTED ${row.unexpected.join(",")}` : "",
    row.expectedStatus !== row.actualStatus ? `STATUS ${row.actualStatus} (want ${row.expectedStatus})` : "",
    row.leakedSecrets.length ? `LEAK x${row.leakedSecrets.length}` : "",
  ].filter(Boolean);
  console.log(`${problems.length ? "FAIL" : "ok  "} ${row.id} ${row.description}${problems.length ? `  -> ${problems.join(" | ")}` : ""}`);
}

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
console.log("\n── Metrics ──");
console.log(`Samples: ${metrics.samples} (${metrics.positives} positif, ${metrics.negatives} negatif)`);
console.log(`Recall: ${pct(metrics.recall)} (${metrics.truePositives}/${metrics.expectedHits}), target >= 95%`);
console.log(`False discovery rate: ${pct(metrics.falseDiscoveryRate)}, target <= 10%`);
console.log(`Clean-sample FP rate: ${pct(metrics.cleanSampleFpRate)}`);
console.log(`Status mismatches: ${metrics.statusMismatches}`);
console.log(`Secret leaks in output: ${metrics.leakedSecretCount}, target 0`);
console.log(`Rule engine: p95 ${perf.p95Ms.toFixed(1)} ms, max ${perf.maxMs.toFixed(1)} ms on ${perf.lines} lines / ${(perf.payloadBytes / 1024).toFixed(0)} KB, target < 500 ms`);
console.log(`Pathological 100 KB single line: ${perf.pathologicalMs.toFixed(1)} ms`);

const failed =
  metrics.recall < 0.95 ||
  metrics.falseDiscoveryRate > 0.1 ||
  metrics.leakedSecretCount > 0 ||
  metrics.statusMismatches > 0 ||
  perf.p95Ms >= 500;
process.exit(failed ? 1 : 0);
