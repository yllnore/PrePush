import { CORE_RULES, detectFileType, runDeterministicScan } from "@/lib/scanner/rules";
import type { DecisionStatus, RuleId } from "@/lib/scanner/types";
import { SAMPLES, type CorpusSample } from "./samples";

// ── Types ──

export interface SampleRow {
  id: string;
  description: string;
  kind: CorpusSample["kind"];
  expected: string[];
  found: string[];
  missed: string[];
  unexpected: string[];
  expectedStatus: DecisionStatus;
  actualStatus: DecisionStatus;
  leakedSecrets: string[];
  ruleEngineMs: number;
}

export interface CorpusMetrics {
  samples: number;
  positives: number;
  negatives: number;
  expectedHits: number;
  truePositives: number;
  falseNegatives: number;
  falsePositives: number;
  recall: number;
  falseDiscoveryRate: number;
  cleanSampleFpRate: number;
  statusMismatches: number;
  leakedSecretCount: number;
  maxRuleEngineMs: number;
}

export interface PerfReport {
  payloadBytes: number;
  lines: number;
  p95Ms: number;
  maxMs: number;
  pathologicalMs: number;
}

// ── Helpers ──

const SEVERITY_BY_RULE = new Map<string, "critical" | "warning">(CORE_RULES.map((rule) => [rule.id, rule.severity]));

function expectedStatusFor(expect: CorpusSample["expect"]): DecisionStatus {
  const severities = expect.map((id) => SEVERITY_BY_RULE.get(id));
  if (severities.includes("critical")) return "hold";
  if (severities.includes("warning")) return "review";
  return "safe";
}

// ── Corpus evaluation ──

export function evaluateCorpus(samples: CorpusSample[] = SAMPLES): { rows: SampleRow[]; metrics: CorpusMetrics } {
  const rows: SampleRow[] = samples.map((sample) => {
    const result = runDeterministicScan({
      files: sample.files.map((file) => ({
        path: file.path,
        content: file.content,
        fileType: detectFileType(file.content, "auto", file.path),
        scope: "Root" as const,
      })),
      mode: sample.files.length > 1 ? "github" : "text",
      repoHasCommittedDotEnv: sample.repoHasCommittedDotEnv,
    });

    const found = [...new Set(result.findings.filter((f) => f.severity !== "info").map((f) => f.ruleId as string))].sort();
    const expected = [...new Set<string>(sample.expect)].sort();
    const serialized = JSON.stringify(result);

    return {
      id: sample.id,
      description: sample.description,
      kind: sample.kind,
      expected,
      found,
      missed: expected.filter((id) => !found.includes(id)),
      unexpected: found.filter((id) => !expected.includes(id)),
      expectedStatus: expectedStatusFor(sample.expect),
      actualStatus: result.status,
      leakedSecrets: sample.secrets.filter((secret) => serialized.includes(secret)),
      ruleEngineMs: result.ruleEngineMs,
    };
  });

  const expectedHits = rows.reduce((sum, row) => sum + row.expected.length, 0);
  const falseNegatives = rows.reduce((sum, row) => sum + row.missed.length, 0);
  const falsePositives = rows.reduce((sum, row) => sum + row.unexpected.length, 0);
  const truePositives = expectedHits - falseNegatives;
  const negatives = rows.filter((row) => row.kind === "negative");

  return {
    rows,
    metrics: {
      samples: rows.length,
      positives: rows.length - negatives.length,
      negatives: negatives.length,
      expectedHits,
      truePositives,
      falseNegatives,
      falsePositives,
      recall: expectedHits === 0 ? 1 : truePositives / expectedHits,
      falseDiscoveryRate: truePositives + falsePositives === 0 ? 0 : falsePositives / (truePositives + falsePositives),
      cleanSampleFpRate: negatives.length === 0 ? 0 : negatives.filter((row) => row.found.length > 0).length / negatives.length,
      statusMismatches: rows.filter((row) => row.expectedStatus !== row.actualStatus).length,
      leakedSecretCount: rows.reduce((sum, row) => sum + row.leakedSecrets.length, 0),
      maxRuleEngineMs: Math.max(...rows.map((row) => row.ruleEngineMs)),
    },
  };
}

// ── Performance benchmark (100 KB / 2.000 baris, plus satu baris patologis) ──

export function benchmarkRuleEngine(runs = 30): PerfReport {
  const unit = [
    "APP_NAME=prepush-benchmark",
    "OPENAI_API_KEY=sk-proj-A1b2C3d4E5f6G7h8I9j0K1l2M3n4",
    "DATABASE_URL=postgres://app:Tr0ub4dor9xK2pLm@db.internal:5432/app",
    "CORS_ORIGIN=https://app.contoh.id",
    "# komentar biasa untuk mengisi ukuran payload agar mendekati batas 100 KB",
  ];
  const lines: string[] = [];
  while (lines.length < 2000) lines.push(unit[lines.length % unit.length]);
  const content = lines.join("\n");

  const timings: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    runDeterministicScan({
      files: [{ path: ".env", content, fileType: ".env", scope: "Root" }],
      mode: "text",
    });
    timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);

  const pathological = `postgres://${":".repeat(50_000)}${"a".repeat(50_000)}`;
  const pathStart = performance.now();
  runDeterministicScan({
    files: [{ path: ".env", content: pathological, fileType: ".env", scope: "Root" }],
    mode: "text",
  });

  return {
    payloadBytes: Buffer.byteLength(content, "utf8"),
    lines: lines.length,
    p95Ms: timings[Math.min(timings.length - 1, Math.ceil(timings.length * 0.95) - 1)],
    maxMs: timings[timings.length - 1],
    pathologicalMs: performance.now() - pathStart,
  };
}

export type { RuleId };
