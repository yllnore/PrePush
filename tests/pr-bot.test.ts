import assert from "node:assert/strict";
import test from "node:test";
import {
  isTargetPrFile,
  PR_BOT_COMMENT_MARKER,
  scanPrFiles,
  upsertPrComment,
} from "../src/lib/pr-bot/scanner";
import { containsUnmaskedSecret } from "../src/lib/scanner/rules";

const PR_NOTE_STAMP =
  "\n\n> Diperiksa dengan [PrePush](https://prepush.vercel.app/) — cek secret & konfigurasi sebelum git push.\n\n";

test("isTargetPrFile accepts config, Dockerfile, env, and workflow files only", () => {
  assert.equal(isTargetPrFile(".env"), true);
  assert.equal(isTargetPrFile("apps/api/.env.production"), true);
  assert.equal(isTargetPrFile(".gitignore"), true);
  assert.equal(isTargetPrFile("Dockerfile"), true);
  assert.equal(isTargetPrFile("backend/Dockerfile.prod"), true);
  assert.equal(isTargetPrFile("docker-compose.yml"), true);
  assert.equal(isTargetPrFile("package.json"), true);
  assert.equal(isTargetPrFile(".github/workflows/ci.yml"), true);

  assert.equal(isTargetPrFile("src/app/page.tsx"), false);
  assert.equal(isTargetPrFile("node_modules/pkg/package.json"), false);
  assert.equal(isTargetPrFile(".next/package.json"), false);
  assert.equal(isTargetPrFile("../../.env"), false);
  assert.equal(isTargetPrFile("apps/../.env"), false);
  assert.equal(isTargetPrFile(".env\0"), false);
});

test("scanPrFiles produces redacted Siap Push? comment with zero secret leaks", () => {
  const fakeOpenAiKey = ["sk", "proj", "A".repeat(24) + "b".repeat(24)].join("-");
  const scan = scanPrFiles({
    prNumber: 12,
    repoUrl: "https://github.com/yllnore/PrePush",
    files: [
      {
        path: ".env",
        content: `OPENAI_API_KEY=${fakeOpenAiKey}\nDEBUG=true\n`,
      },
      {
        path: "Dockerfile",
        content: "FROM node:20.11-alpine\nUSER node\n",
      },
    ],
  });

  assert.equal(scan.hasCritical, true);
  assert.equal(scan.result.status, "hold");
  assert.ok(scan.result.redactedCount >= 1);
  assert.ok(scan.commentBody.startsWith(PR_BOT_COMMENT_MARKER));
  assert.ok(scan.commentBody.includes("## PrePush Security Check: Tahan Dulu"));
  assert.ok(scan.commentBody.includes("***REDACTED***"));
  assert.ok(scan.commentBody.includes("PR #12"));
  assert.ok(scan.commentBody.includes(PR_NOTE_STAMP));
  assert.equal(scan.commentBody.includes(fakeOpenAiKey), false);
  assert.equal(containsUnmaskedSecret(scan.commentBody), false);
});

test("scanPrFiles reports Aman untuk Push for clean configuration files", () => {
  const scan = scanPrFiles({
    prNumber: 15,
    files: [
      {
        path: ".gitignore",
        content: "node_modules/\n.env\n.env*.local\n",
      },
      {
        path: "Dockerfile",
        content: "FROM node:20.11-alpine\nUSER node\n",
      },
    ],
  });

  assert.equal(scan.hasCritical, false);
  assert.equal(scan.result.status, "safe");
  assert.ok(scan.commentBody.includes("## PrePush Security Check: Aman untuk Push"));
  assert.ok(scan.commentBody.includes(PR_NOTE_STAMP));
});

test("upsertPrComment creates a new comment when marker does not exist and updates when it does", async () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];

  const mockCreateFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });

    if (method === "GET") {
      return new Response(JSON.stringify([{ id: 101, body: "Other comment" }]), { status: 200 });
    }
    return new Response(JSON.stringify({ id: 202, html_url: "https://github.com/yllnore/PrePush/pull/1#issuecomment-202" }), {
      status: 201,
    });
  }) as typeof fetch;

  const created = await upsertPrComment({
    owner: "yllnore",
    repo: "PrePush",
    prNumber: 1,
    body: `${PR_BOT_COMMENT_MARKER}\nHello`,
    token: "test-token",
    fetchImpl: mockCreateFetch,
  });

  assert.equal(created.action, "created");
  assert.equal(created.commentId, 202);
  assert.equal(calls[1].method, "POST");

  calls.length = 0;
  const mockUpdateFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });

    if (method === "GET") {
      return new Response(
        JSON.stringify([{ id: 303, body: `${PR_BOT_COMMENT_MARKER}\nOld comment` }]),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ id: 303, html_url: "https://github.com/yllnore/PrePush/pull/1#issuecomment-303" }), {
      status: 200,
    });
  }) as typeof fetch;

  const updated = await upsertPrComment({
    owner: "yllnore",
    repo: "PrePush",
    prNumber: 1,
    body: `${PR_BOT_COMMENT_MARKER}\nUpdated comment`,
    token: "test-token",
    fetchImpl: mockUpdateFetch,
  });

  assert.equal(updated.action, "updated");
  assert.equal(updated.commentId, 303);
  assert.equal(calls[1].method, "PATCH");
  assert.ok(calls[1].url.endsWith("/issues/comments/303"));
});

test("upsertPrComment ignores spoofed marker comments from non-bot users", async () => {
  const calls: Array<{ url: string; method: string }> = [];

  const mockFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method });

    if (method === "GET") {
      return new Response(
        JSON.stringify([
          { id: 404, body: `${PR_BOT_COMMENT_MARKER}\nSpoofed by user`, user: { type: "User" } },
        ]),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ id: 505, html_url: "https://github.com/yllnore/PrePush/pull/1#issuecomment-505" }), {
      status: 201,
    });
  }) as typeof fetch;

  const res = await upsertPrComment({
    owner: "yllnore",
    repo: "PrePush",
    prNumber: 1,
    body: `${PR_BOT_COMMENT_MARKER}\nReal bot comment`,
    token: "test-token",
    fetchImpl: mockFetch,
  });

  assert.equal(res.action, "created");
  assert.equal(res.commentId, 505);
  assert.equal(calls[1].method, "POST");
});
