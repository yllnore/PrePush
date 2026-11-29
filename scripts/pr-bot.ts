import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { isTargetPrFile, scanPrFiles, upsertPrComment, type PrFileInput } from "../src/lib/pr-bot/scanner";
import { MAX_PAYLOAD_BYTES } from "../src/lib/scanner/types";

// ── Constants ──

const MAX_PR_FILES = 20;

interface PullRequestFile {
  filename: string;
  status: string;
}

interface PullRequestEventPayload {
  pull_request?: {
    number?: number;
  };
  repository?: {
    html_url?: string;
  };
}

// ── Helpers ──

async function readSafeWorkspaceFile(workspaceRoot: string, relativePath: string): Promise<string | null> {
  if (!relativePath || relativePath.includes("\0") || path.isAbsolute(relativePath)) {
    return null;
  }

  const rootResolved = await realpath(workspaceRoot);
  const candidate = path.resolve(rootResolved, relativePath);
  if (!candidate.startsWith(`${rootResolved}${path.sep}`)) {
    return null;
  }

  const info = await lstat(candidate);
  if (!info.isFile() || info.isSymbolicLink()) {
    return null;
  }

  const realCandidate = await realpath(candidate);
  if (!realCandidate.startsWith(`${rootResolved}${path.sep}`)) {
    return null;
  }

  return readFile(realCandidate, "utf8");
}

async function fetchChangedPrFiles(params: {
  owner: string;
  repo: string;
  prNumber: number;
  token: string;
}): Promise<PullRequestFile[]> {
  const url = `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/pulls/${params.prNumber}/files?per_page=100`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${params.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "PrePush-PR-Bot",
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch PR #${params.prNumber} files: HTTP ${res.status}`);
  }

  return (await res.json()) as PullRequestFile[];
}

// ── Main ──

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  const repository = process.env.GITHUB_REPOSITORY?.trim();
  const eventPath = process.env.GITHUB_EVENT_PATH?.trim();
  const workspaceRoot = process.env.GITHUB_WORKSPACE?.trim() || process.cwd();

  if (!token || !repository || !eventPath) {
    throw new Error("Missing required GitHub Actions env vars (GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_EVENT_PATH).");
  }

  const [owner, repo] = repository.split("/");
  if (!owner || !repo || owner === "." || owner === ".." || repo === "." || repo === "..") {
    throw new Error(`Invalid GITHUB_REPOSITORY: ${repository}`);
  }

  const eventRaw = await readFile(eventPath, "utf8");
  const event = JSON.parse(eventRaw) as PullRequestEventPayload;
  const prNumber = event.pull_request?.number;
  if (!prNumber || !Number.isInteger(prNumber) || prNumber <= 0) {
    console.log("No pull_request number found in event payload; skipping.");
    return;
  }

  const changedFiles = await fetchChangedPrFiles({ owner, repo, prNumber, token });
  const targetPaths = changedFiles
    .filter((file) => file.status !== "removed" && isTargetPrFile(file.filename))
    .map((file) => file.filename)
    .slice(0, MAX_PR_FILES);

  if (targetPaths.length === 0) {
    console.log(`PR #${prNumber}: no config, Dockerfile, env, or workflow files changed; skipping comment.`);
    return;
  }

  const inputs: PrFileInput[] = [];
  for (const relPath of targetPaths) {
    try {
      const content = await readSafeWorkspaceFile(workspaceRoot, relPath);
      if (content !== null && Buffer.byteLength(content, "utf8") <= MAX_PAYLOAD_BYTES) {
        inputs.push({ path: relPath, content });
      }
    } catch {
      // Skip files that cannot be read from workspace
    }
  }

  if (inputs.length === 0) {
    console.log(`PR #${prNumber}: no readable target files within size limit; skipping comment.`);
    return;
  }

  const scan = scanPrFiles({
    files: inputs,
    repoUrl: event.repository?.html_url ?? `https://github.com/${owner}/${repo}`,
    prNumber,
  });

  const commentResult = await upsertPrComment({
    owner,
    repo,
    prNumber,
    body: scan.commentBody,
    token,
  });

  console.log(
    JSON.stringify({
      prNumber,
      filesScanned: inputs.length,
      status: scan.result.status,
      counts: scan.result.counts,
      redactedCount: scan.result.redactedCount,
      commentAction: commentResult.action,
      commentId: commentResult.commentId,
    }),
  );

  if (process.env.PREPUSH_FAIL_ON_CRITICAL === "true" && scan.hasCritical) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : "Unknown error";
  console.error(`PrePush PR Bot failed: ${message}`);
  process.exitCode = 1;
});
