import { redactSecretsInLine } from "@/lib/scanner/rules";

// ── Constants ──

const ENV_ASSIGNMENT_RE = /^(\s*)(export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;

const BASE_GITIGNORE_ENTRIES = [
  ".env",
  ".env.*",
  "!.env.example",
  "*.pem",
  "*.key",
  "node_modules/",
  ".next/",
  ".DS_Store",
] as const;

const TERRAFORM_GITIGNORE_ENTRY = "terraform.tfstate*";

// ── Types ──

export interface EnvExampleResult {
  content: string;
  variableCount: number;
}

export interface GitignoreSuggestionResult {
  content: string;
  addedEntries: string[];
  isComplete: boolean;
}

// ── Helpers ──

function hasUnclosedQuote(rawValue: string): "\"" | "'" | null {
  const trimmed = rawValue.trimStart();
  if (!trimmed.startsWith("\"") && !trimmed.startsWith("'")) {
    return null;
  }

  const quote = trimmed[0] as "\"" | "'";
  let escaped = false;

  for (let i = 1; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (quote === "\"" && ch === "\\" && !escaped) {
      escaped = true;
      continue;
    }
    if (ch === quote && !escaped) {
      return null;
    }
    escaped = false;
  }

  return quote;
}

function isClosingQuoteLine(line: string, quote: "\"" | "'"): boolean {
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote === "\"" && ch === "\\" && !escaped) {
      escaped = true;
      continue;
    }
    if (ch === quote && !escaped) {
      return true;
    }
    escaped = false;
  }
  return false;
}

function normalizeGitignoreEntry(entry: string): string {
  const trimmed = entry.trim();
  const negated = trimmed.startsWith("!");
  const body = (negated ? trimmed.slice(1) : trimmed).replace(/^\/+|\/+$/g, "");
  return `${negated ? "!" : ""}${body}`;
}

function isTerraformRelevant(existingContent?: string, fileNames?: string[]): boolean {
  if (fileNames?.some((name) => /\.tf(?:vars)?$/i.test(name) || /terraform/i.test(name))) {
    return true;
  }
  if (existingContent && /terraform|\.tfstate/i.test(existingContent)) {
    return true;
  }
  return false;
}

// ── Generators ──

/**
 * Parses a `.env` file, keeps comments and blank lines, and replaces every
 * variable value with a safe `YOUR_<KEY>` placeholder so no secrets leak.
 */
export function generateEnvExample(content: string): EnvExampleResult {
  const lines = content.split(/\r?\n/);
  const output: string[] = [];
  let variableCount = 0;
  let pendingQuote: "\"" | "'" | null = null;

  for (const line of lines) {
    if (pendingQuote) {
      if (isClosingQuoteLine(line, pendingQuote)) {
        pendingQuote = null;
      }
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      output.push("");
      continue;
    }

    if (trimmed.startsWith("#")) {
      const sanitized = line.replace(CONTROL_CHAR_RE, "");
      output.push(redactSecretsInLine(sanitized));
      continue;
    }

    const match = line.match(ENV_ASSIGNMENT_RE);
    if (match) {
      const exportPrefix = match[2] ? "export " : "";
      const key = match[3];
      const rawValue = match[4] ?? "";
      pendingQuote = hasUnclosedQuote(rawValue);
      output.push(`${exportPrefix}${key}=YOUR_${key}`);
      variableCount += 1;
    }
  }

  return {
    content: output.length > 0 ? `${output.join("\n")}\n` : "",
    variableCount,
  };
}

/**
 * Suggests essential `.gitignore` entries without duplicating rules already
 * present in `existingContent`.
 */
export function generateGitignoreSuggestion(
  existingContent?: string,
  fileNames?: string[]
): GitignoreSuggestionResult {
  const existing = existingContent ?? "";
  const existingLines = existing.split(/\r?\n/);
  const seen = new Set<string>();

  for (const line of existingLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    seen.add(normalizeGitignoreEntry(trimmed));
  }

  const targetEntries: string[] = [...BASE_GITIGNORE_ENTRIES];
  if (isTerraformRelevant(existingContent, fileNames)) {
    targetEntries.push(TERRAFORM_GITIGNORE_ENTRY);
  }

  const addedEntries = targetEntries.filter((entry) => !seen.has(normalizeGitignoreEntry(entry)));
  const isComplete = addedEntries.length === 0;

  if (isComplete) {
    return {
      content: existing,
      addedEntries: [],
      isComplete: true,
    };
  }

  const trimmedExisting = existing.trimEnd();
  const block = addedEntries.join("\n");
  const nextContent = trimmedExisting
    ? `${trimmedExisting}\n\n# PrePush recommended ignores\n${block}\n`
    : `# PrePush recommended ignores\n${block}\n`;

  return {
    content: nextContent,
    addedEntries,
    isComplete: false,
  };
}
