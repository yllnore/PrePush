import { z } from "zod";

// ── Types & Schemas ──

export const FILE_TYPE_OPTIONS = [
  "auto",
  ".env",
  "Dockerfile",
  "docker-compose.yml",
  "package.json",
  ".gitignore",
  "config",
] as const;

export type FileTypeOption = (typeof FILE_TYPE_OPTIONS)[number];
export type Severity = "critical" | "warning" | "info";
export type DecisionStatus = "hold" | "review" | "safe";
export type ChecklistStatus = "pass" | "fail" | "check" | "na";

export type RuleId =
  | "SEC-01"
  | "SEC-02"
  | "SEC-03"
  | "SEC-04"
  | "SEC-05"
  | "CFG-01"
  | "CFG-02"
  | "CFG-03"
  | "CFG-04"
  | "CFG-05"
  | "CFG-06"
  | "CFG-07"
  | "CFG-08"
  | "CFG-09"
  | "CFG-10"
  | "INFO-PLACEHOLDER";

export interface CoreRuleMeta {
  id: Exclude<RuleId, "INFO-PLACEHOLDER">;
  category: "Secret" | "Git Hygiene" | "Container" | "Web Security" | "App Config" | "CI/CD" | "Infra / IaC";
  shortLabel: string;
  description: string;
  severity: "critical" | "warning";
  targetFiles: string;
}

export interface ScanFinding {
  id: string;
  ruleId: RuleId;
  severity: Severity;
  category: string;
  title: string;
  fileName: string;
  line: number;
  maskedSnippet: string;
  impact: string;
  patch: string;
  quickFixStep: string;
}

export interface RedactedEntry {
  fileName: string;
  line: number;
  maskedLine: string;
  ruleId: RuleId;
}

export interface ChecklistItem {
  id: string;
  label: string;
  status: ChecklistStatus;
}

export interface ScannedFileSummary {
  path: string;
  scope: "Root" | "Subfolder";
  note: string;
  status: "pass" | "critical" | "warning" | "info";
}

export interface ScanResult {
  status: DecisionStatus;
  counts: {
    critical: number;
    warning: number;
    info: number;
  };
  findings: ScanFinding[];
  redactedCount: number;
  redactedPreview: RedactedEntry[];
  maskedPayloadText: string;
  checklist: ChecklistItem[];
  scannedFiles: ScannedFileSummary[];
  detectedFileType: Exclude<FileTypeOption, "auto">;
  mode: "text" | "github" | "files";
  repoUrl?: string;
  presetId?: string;
  durationMs: number;
  ruleEngineMs: number;
  aiStatus: "enriched" | "fallback" | "not_needed";
  aiFallbackReason?: string;
}

export interface ScanErrorPayload {
  code:
    | "EMPTY_INPUT"
    | "PAYLOAD_TOO_LARGE"
    | "TOO_MANY_LINES"
    | "INVALID_GITHUB_URL"
    | "GITHUB_NOT_FOUND"
    | "GITHUB_RATE_LIMIT"
    | "GITHUB_NO_CONFIG_FILES"
    | "RATE_LIMITED"
    | "SCAN_FAILED";
  title: string;
  message: string;
}

export const scanRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("text"),
    content: z.string(),
    fileType: z.enum(FILE_TYPE_OPTIONS).default("auto"),
    fileName: z.string().max(120).optional(),
    presetId: z.string().max(64).optional(),
    simulateFallback: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal("github"),
    repoUrl: z.string().trim().max(300),
    simulateFallback: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal("files"),
    files: z
      .array(
        z.object({
          path: z.string().trim().min(1).max(200),
          content: z.string(),
        })
      )
      .min(1)
      .max(10),
    simulateFallback: z.boolean().optional(),
  }),
]);

export type ScanRequest = z.infer<typeof scanRequestSchema>;

export const MAX_PAYLOAD_BYTES = 100 * 1024; // 100 KB
export const MAX_PAYLOAD_LINES = 2000;
export const MAX_GITHUB_FILES = 10;
