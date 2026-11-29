import { generatePrMarkdown } from "../scanner/markdown";
import { containsUnmaskedSecret, detectFileType, runDeterministicScan, type ScannedInputFile } from "../scanner/rules";
import type { ScanResult } from "../scanner/types";

// ── Constants ──

export const PR_BOT_COMMENT_MARKER = "<!-- prepush-pr-bot:v1 -->";

const TARGET_BASENAME_RE =
  /^(?:\.env(?:\.[A-Za-z0-9_.-]+)?|\.gitignore|Dockerfile(?:\.[A-Za-z0-9_-]+)?|docker-compose\.ya?ml|compose\.ya?ml|package\.json|[A-Za-z0-9_.-]+\.tf)$/i;

const WORKFLOW_PATH_RE = /^\.github\/workflows\/[^/]+\.ya?ml$/i;
const IGNORED_PATH_RE = /(?:^|\/)(?:node_modules|\.next|\.git)(?:\/|$)/;

// ── File Filtering ──

/** Returns true when a repo-relative path is a config, container, env, or workflow target for PrePush PR Bot. */
export function isTargetPrFile(filePath: string): boolean {
  if (!filePath || filePath.includes("\0")) {
    return false;
  }
  const normalized = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = normalized.split("/");
  if (!normalized || segments.some((seg) => seg === "." || seg === "..") || IGNORED_PATH_RE.test(normalized)) {
    return false;
  }

  if (WORKFLOW_PATH_RE.test(normalized)) {
    return true;
  }

  const baseName = normalized.split("/").pop() ?? "";
  return TARGET_BASENAME_RE.test(baseName);
}

// ── PR Scanner & Formatter ──

export interface PrFileInput {
  path: string;
  content: string;
}

export interface PrScanOutput {
  result: ScanResult;
  commentBody: string;
  hasCritical: boolean;
}

/** Runs the stateless PrePush Rule Engine on PR config files and builds a redacted PR comment. */
export function scanPrFiles(params: {
  files: PrFileInput[];
  repoUrl?: string;
  prNumber?: number;
}): PrScanOutput {
  const start = performance.now();
  const targetFiles = params.files.filter((f) => isTargetPrFile(f.path));

  const mapped: ScannedInputFile[] = targetFiles.map((file) => {
    const normalizedPath = file.path.replace(/\\/g, "/").replace(/^\/+/, "");
    return {
      path: normalizedPath,
      content: file.content,
      fileType: detectFileType(file.content, "auto", normalizedPath),
      scope: normalizedPath.includes("/") ? "Subfolder" : "Root",
    };
  });

  const repoHasCommittedDotEnv = mapped.some((file) => /(?:^|\/)\.env$/i.test(file.path));

  const deterministic = runDeterministicScan({
    files: mapped,
    mode: "github",
    repoUrl: params.repoUrl,
    repoHasCommittedDotEnv,
  });

  const result: ScanResult = {
    ...deterministic,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
    aiStatus: "not_needed",
  };

  const markdown = generatePrMarkdown(result);
  const prContextLine = params.prNumber
    ? `_Dipindai otomatis oleh PrePush PR Bot untuk PR #${params.prNumber} (${mapped.length} file konfigurasi)._`
    : `_Dipindai otomatis oleh PrePush PR Bot (${mapped.length} file konfigurasi)._`;

  const commentBody = `${PR_BOT_COMMENT_MARKER}\n${markdown}\n\n${prContextLine}\n`;

  if (containsUnmaskedSecret(commentBody)) {
    throw new Error("PR comment output failed secret leak guard.");
  }

  return {
    result,
    commentBody,
    hasCritical: result.counts.critical > 0,
  };
}

// ── GitHub PR Comment Upsert ──

interface GitHubIssueComment {
  id: number;
  body?: string;
  html_url?: string;
  user?: {
    type?: string;
  };
}

export async function upsertPrComment(params: {
  owner: string;
  repo: string;
  prNumber: number;
  body: string;
  token: string;
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
}): Promise<{ action: "created" | "updated"; commentId: number; htmlUrl?: string }> {
  if (containsUnmaskedSecret(params.body)) {
    throw new Error("Refusing to post PR comment: unmasked secret detected.");
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const apiBase = (params.apiBaseUrl ?? "https://api.github.com").replace(/\/+$/, "");
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${params.token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
    "User-Agent": "PrePush-PR-Bot",
  };

  const listUrl = `${apiBase}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/issues/${params.prNumber}/comments?per_page=100`;
  const listRes = await fetchFn(listUrl, { method: "GET", headers });
  if (!listRes.ok) {
    throw new Error(`Failed to list PR comments: HTTP ${listRes.status}`);
  }

  const comments = (await listRes.json()) as GitHubIssueComment[];
  const existing = comments.find(
    (c) =>
      typeof c.body === "string" &&
      c.body.includes(PR_BOT_COMMENT_MARKER) &&
      (!c.user || c.user.type === "Bot"),
  );

  if (existing) {
    const patchUrl = `${apiBase}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/issues/comments/${existing.id}`;
    const patchRes = await fetchFn(patchUrl, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ body: params.body }),
    });
    if (!patchRes.ok) {
      throw new Error(`Failed to update PR comment ${existing.id}: HTTP ${patchRes.status}`);
    }
    const updated = (await patchRes.json()) as GitHubIssueComment;
    return { action: "updated", commentId: updated.id, htmlUrl: updated.html_url };
  }

  const createUrl = `${apiBase}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/issues/${params.prNumber}/comments`;
  const createRes = await fetchFn(createUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({ body: params.body }),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to create PR comment: HTTP ${createRes.status}`);
  }
  const created = (await createRes.json()) as GitHubIssueComment;
  return { action: "created", commentId: created.id, htmlUrl: created.html_url };
}
