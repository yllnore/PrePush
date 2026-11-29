import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { POST } from "@/app/api/scan/route";
import { checkRateLimit, resetRateLimits } from "@/lib/server/rate-limit";
import type { ScanErrorPayload, ScanResult } from "@/lib/scanner/types";
import { evaluateCorpus } from "./corpus/evaluate";

// ── Fixtures ──

const OPENAI = "sk-proj-A1b2C3d4E5f6G7h8I9j0K1l2M3n4";
const GHP = "ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const DB_PASSWORD = "Tr0ub4dor9xK2pLm";
const LEAKY_ENV = [`OPENAI_API_KEY=${OPENAI}`, `GITHUB_TOKEN=${GHP}`, `DATABASE_URL=postgres://app:${DB_PASSWORD}@db.internal:5432/app`, "DEBUG=true"].join("\n");
const SAFE_ENV = "OPENAI_API_KEY=your_api_key_here\nDEBUG=false\n";

const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };

interface FetchCall {
  url: string;
  headers: Record<string, string>;
  body: string;
}

function scanRequest(body: unknown, ip = "203.0.113.7", extraHeaders: Record<string, string> = {}) {
  return new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip, ...extraHeaders },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function scanText(content: string, ip?: string) {
  const response = await POST(scanRequest({ mode: "text", content, fileType: ".env", fileName: ".env" }, ip));
  return { response, json: (await response.json()) as ScanResult & ScanErrorPayload };
}

function mockFetch(handler: (call: FetchCall, init: RequestInit | undefined) => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: FetchCall = {
      url: String(input),
      headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)),
      body: typeof init?.body === "string" ? init.body : "",
    };
    calls.push(call);
    return handler(call, init);
  }) as typeof fetch;
  return calls;
}

function geminiReply(text: string) {
  return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
}

function enrichAll(call: FetchCall, make: (id: string) => { impact: string; patch: string } = () => ({ impact: "Dampak nyata dari Gemini untuk temuan ini.", patch: "KEY=CHANGE_ME" })) {
  const sent = JSON.parse(JSON.parse(call.body).contents[0].parts[0].text) as Array<{ id: string }>;
  return geminiReply(JSON.stringify({ enrichments: sent.map((item) => ({ id: item.id, ...make(item.id) })) }));
}

beforeEach(() => {
  resetRateLimits();
  process.env = { ...savedEnv };
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  delete process.env.GEMINI_TIMEOUT_MS;
  delete process.env.SCAN_RATE_LIMIT_MAX;
  delete process.env.GITHUB_SCAN_RATE_LIMIT_MAX;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

// ── Rate limiting ──

describe("rate limit", () => {
  it("blocks the request after the limit and frees it when the window slides", () => {
    const policy = { limit: 3, windowMs: 60_000 };
    for (let i = 0; i < 3; i++) assert.equal(checkRateLimit("ip", policy, 1_000 + i).allowed, true);
    const blocked = checkRateLimit("ip", policy, 2_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 58 && blocked.retryAfterSec <= 60);
    assert.equal(checkRateLimit("other-ip", policy, 2_000).allowed, true);
    assert.equal(checkRateLimit("ip", policy, 61_500).allowed, true);
  });

  it("returns 429 RATE_LIMITED with Retry-After on the 11th scan from one IP only", async () => {
    for (let i = 0; i < 10; i++) {
      const { response } = await scanText(SAFE_ENV, "198.51.100.1");
      assert.equal(response.status, 200);
    }
    const { response, json } = await scanText(SAFE_ENV, "198.51.100.1");
    assert.equal(response.status, 429);
    assert.equal(json.code, "RATE_LIMITED");
    assert.ok(Number(response.headers.get("retry-after")) >= 1);

    const other = await scanText(SAFE_ENV, "198.51.100.2");
    assert.equal(other.response.status, 200);
  });
});

// ── Request validation ──

describe("request validation", () => {
  it("rejects an oversized body with 413 before parsing it", async () => {
    const response = await POST(scanRequest({ mode: "text", content: "A=1\n".repeat(80_000) }));
    assert.equal(response.status, 413);
    assert.equal(((await response.json()) as ScanErrorPayload).code, "PAYLOAD_TOO_LARGE");
  });

  it("rejects a lying content-length header with 413", async () => {
    const response = await POST(scanRequest({ mode: "text", content: "A=1" }, "203.0.113.9", { "content-length": "9999999" }));
    assert.equal(response.status, 413);
  });

  it("rejects invalid JSON with 400", async () => {
    const response = await POST(scanRequest("{not json"));
    assert.equal(response.status, 400);
  });

  it("rejects empty text with EMPTY_INPUT", async () => {
    const { response, json } = await scanText("   ");
    assert.equal(response.status, 400);
    assert.equal(json.code, "EMPTY_INPUT");
  });
});

// ── Gemini integration ──

describe("gemini enrichment", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
  });

  it("sends only masked data, authenticates by header, and merges the structured reply", async () => {
    const calls = mockFetch((call) => enrichAll(call));
    const { response, json } = await scanText(LEAKY_ENV);

    assert.equal(response.status, 200);
    assert.equal(json.aiStatus, "enriched");
    assert.equal(calls.length, 1);

    const [call] = calls;
    for (const secret of [OPENAI, GHP, DB_PASSWORD]) assert.ok(!call.body.includes(secret), "raw secret reached the AI payload");
    assert.ok(call.body.includes("***REDACTED***"));
    assert.ok(!call.url.includes("test-gemini-key"), "API key must not be in the URL");
    assert.equal(call.headers["x-goog-api-key"], "test-gemini-key");
    assert.ok(call.url.includes("/v1beta/models/gemini-flash-lite-latest:generateContent"));

    const request = JSON.parse(call.body);
    assert.equal(request.generationConfig.responseMimeType, "application/json");
    assert.ok(request.generationConfig.responseSchema);

    assert.ok(json.findings.some((f) => f.impact === "Dampak nyata dari Gemini untuk temuan ini."));
    assert.ok(!JSON.stringify(json).includes(OPENAI));
  });

  it("honours GEMINI_MODEL", async () => {
    process.env.GEMINI_MODEL = "gemini-custom-flash";
    const calls = mockFetch((call) => enrichAll(call));
    await scanText(LEAKY_ENV);
    assert.ok(calls[0].url.includes("/models/gemini-custom-flash:generateContent"));
  });

  it("does not call Gemini when only info findings exist", async () => {
    const calls = mockFetch(() => geminiReply("{}"));
    const { json } = await scanText("OPENAI_API_KEY=your_api_key_here\nDATABASE_URL=postgres://user:CHANGE_ME@localhost:5432/app_dev\n");
    assert.equal(json.aiStatus, "not_needed");
    assert.equal(calls.length, 0);
  });

  const fallbackCases: Array<[string, () => Response | Promise<Response>]> = [
    ["HTTP 500", () => new Response("boom", { status: 500 })],
    ["HTTP 429 quota", () => new Response("quota", { status: 429 })],
    ["empty candidates", () => Response.json({ candidates: [] })],
    ["non-JSON text", () => geminiReply("maaf saya tidak bisa")],
    ["schema mismatch", () => geminiReply(JSON.stringify({ enrichments: [{ id: 1 }] }))],
    ["network failure", () => Promise.reject(new TypeError("fetch failed"))],
  ];
  for (const [name, reply] of fallbackCases) {
    it(`falls back with full rule-engine output on ${name}`, async () => {
      mockFetch(reply);
      const { response, json } = await scanText(LEAKY_ENV);
      assert.equal(response.status, 200);
      assert.equal(json.aiStatus, "fallback");
      assert.ok(json.aiFallbackReason);
      assert.equal(json.status, "hold");
      assert.ok(json.counts.critical >= 3);
    });
  }

  it("times out at GEMINI_TIMEOUT_MS and still returns the rule-engine result", async () => {
    process.env.GEMINI_TIMEOUT_MS = "1000";
    mockFetch(
      (_call, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "TimeoutError")));
        })
    );
    const started = performance.now();
    const { json } = await scanText(LEAKY_ENV);
    const elapsed = performance.now() - started;
    assert.equal(json.aiStatus, "fallback");
    assert.ok(elapsed < 2500, `fallback took ${Math.round(elapsed)} ms`);
  });

  it("drops AI output that contains a secret-shaped value or an unknown id", async () => {
    mockFetch((call) => {
      const sent = JSON.parse(JSON.parse(call.body).contents[0].parts[0].text) as Array<{ id: string }>;
      return geminiReply(
        JSON.stringify({
          enrichments: [
            { id: sent[0].id, impact: "Dampak dengan token bocor di dalamnya.", patch: `GITHUB_TOKEN=${GHP}` },
            { id: "not-a-real-id", impact: "Temuan karangan model AI.", patch: "KEY=CHANGE_ME" },
          ],
        })
      );
    });
    const { json } = await scanText(LEAKY_ENV);
    assert.equal(json.aiStatus, "fallback");
    assert.ok(!JSON.stringify(json).includes(GHP));
  });

  it("keeps valid enrichments when the model returns only some ids", async () => {
    mockFetch((call) => {
      const sent = JSON.parse(JSON.parse(call.body).contents[0].parts[0].text) as Array<{ id: string }>;
      return geminiReply(JSON.stringify({ enrichments: [{ id: sent[0].id, impact: "Penjelasan valid hanya untuk satu temuan.", patch: "KEY=CHANGE_ME" }] }));
    });
    const { json } = await scanText(LEAKY_ENV);
    assert.equal(json.aiStatus, "enriched");
    assert.equal(json.findings.filter((f) => f.impact === "Penjelasan valid hanya untuk satu temuan.").length, 1);
  });

  it("falls back immediately without GEMINI_API_KEY and makes no network call", async () => {
    delete process.env.GEMINI_API_KEY;
    const calls = mockFetch(() => geminiReply("{}"));
    const { json } = await scanText(LEAKY_ENV);
    assert.equal(json.aiStatus, "fallback");
    assert.equal(calls.length, 0);
  });

  it("never lets the model's em dash through", async () => {
    mockFetch((call) => enrichAll(call, () => ({ impact: "Dampak serius — segera rotasi kunci.", patch: "KEY=CHANGE_ME # aman — ganti" })));
    const { json } = await scanText(LEAKY_ENV);
    assert.ok(!JSON.stringify(json).includes("—"));
  });
});

// ── GitHub mode ──

describe("github mode", () => {
  const TREE = [
    { path: ".env", type: "blob", size: 80 },
    { path: ".gitignore", type: "blob", size: 20 },
    { path: "Dockerfile", type: "blob", size: 60 },
    { path: "backend/docker-compose.yml", type: "blob", size: 60 },
    { path: "deep/nested/dir/.env", type: "blob", size: 40 },
    { path: "src/index.ts", type: "blob", size: 40 },
    { path: "docs", type: "tree" },
  ];
  const FILES: Record<string, string> = {
    ".env": `DATABASE_URL=postgres://app:${DB_PASSWORD}@db.internal:5432/app\n`,
    ".gitignore": "node_modules\n.env\n",
    Dockerfile: 'FROM node:20.11-alpine\nUSER node\nCMD ["node", "index.js"]\n',
    "backend/docker-compose.yml": 'services:\n  db:\n    image: postgres:16.3\n    ports:\n      - "127.0.0.1:5432:5432"\n',
  };

  function githubFetch(overrides: { repoStatus?: number; treeStatus?: number; failRaw?: string } = {}) {
    return mockFetch((call) => {
      const url = new URL(call.url);
      if (url.hostname === "api.github.com" && /\/repos\/octo\/demo$/.test(url.pathname)) {
        return overrides.repoStatus ? new Response("", { status: overrides.repoStatus }) : Response.json({ default_branch: "main" });
      }
      if (url.hostname === "api.github.com" && url.pathname.includes("/git/trees/")) {
        return overrides.treeStatus ? new Response("", { status: overrides.treeStatus }) : Response.json({ tree: TREE });
      }
      if (url.hostname === "raw.githubusercontent.com") {
        const path = url.pathname.replace("/octo/demo/main/", "");
        if (overrides.failRaw === path) return Promise.reject(new TypeError("socket hang up"));
        return FILES[path] !== undefined ? new Response(FILES[path]) : new Response("", { status: 404 });
      }
      return new Response("unexpected", { status: 500 });
    });
  }

  const scanRepo = (url = "https://github.com/octo/demo", ip?: string) =>
    POST(scanRequest({ mode: "github", repoUrl: url }, ip)).then(async (response) => ({ response, json: (await response.json()) as ScanResult & ScanErrorPayload }));

  it("scans root and one-level subfolders only, flags the committed .env, and masks the password", async () => {
    githubFetch();
    const { response, json } = await scanRepo();
    assert.equal(response.status, 200);
    assert.deepEqual(json.scannedFiles.map((f) => f.path).sort(), [".env", ".gitignore", "Dockerfile", "backend/docker-compose.yml"]);
    assert.equal(json.status, "hold");
    assert.ok(json.findings.some((f) => f.ruleId === "SEC-05"));
    assert.ok(json.findings.some((f) => f.ruleId === "CFG-01"));
    assert.ok(!JSON.stringify(json).includes(DB_PASSWORD));
  });

  it("survives one raw file failing to download", async () => {
    githubFetch({ failRaw: "Dockerfile" });
    const { response, json } = await scanRepo();
    assert.equal(response.status, 200);
    assert.ok(!json.scannedFiles.some((f) => f.path === "Dockerfile"));
    assert.ok(json.scannedFiles.length >= 3);
  });

  it("maps GitHub 404 and 403 to the documented error codes", async () => {
    githubFetch({ repoStatus: 404 });
    assert.equal((await scanRepo()).json.code, "GITHUB_NOT_FOUND");
    githubFetch({ repoStatus: 403 });
    assert.equal((await scanRepo("https://github.com/octo/demo", "203.0.113.50")).json.code, "GITHUB_RATE_LIMIT");
  });

  it("rejects non-GitHub URLs before any network call", async () => {
    const calls = githubFetch();
    const { response, json } = await scanRepo("https://gitlab.com/octo/demo");
    assert.equal(response.status, 400);
    assert.equal(json.code, "INVALID_GITHUB_URL");
    assert.equal(calls.length, 0);
  });

  it("rejects dot-segment traversal in GitHub owner or repo before any network call", async () => {
    const calls = githubFetch();
    for (const badUrl of ["https://github.com/../demo", "https://github.com/octo/..", "https://github.com/a..b/demo"]) {
      const { response, json } = await scanRepo(badUrl);
      assert.equal(response.status, 400);
      assert.equal(json.code, "INVALID_GITHUB_URL");
    }
    assert.equal(calls.length, 0);
  });

  it("masks key material on the closing PEM line", async () => {
    const pemTail = "MIIEowIBAAKCAQEA1234567890";
    const { response, json } = await scanText(
      `PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nABCD\n${pemTail}-----END PRIVATE KEY-----"`
    );
    assert.equal(response.status, 200);
    assert.equal(json.status, "hold");
    assert.ok(!json.maskedPayloadText.includes(pemTail));
    assert.ok(json.maskedPayloadText.includes("***REDACTED***-----END PRIVATE KEY-----"));
  });

  it("applies the tighter per-IP bucket to GitHub scans", async () => {
    githubFetch();
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await scanRepo("https://github.com/octo/demo", "192.0.2.77")).response.status);
    assert.deepEqual(statuses, [200, 200, 200, 200, 429]);
  });
});

// ── Corpus gate ──

describe("rule engine corpus", () => {
  it("meets the PRD targets: recall >= 95%, false discovery <= 10%, zero leaks", () => {
    const { metrics, rows } = evaluateCorpus();
    const failures = rows.filter((r) => r.missed.length || r.unexpected.length || r.leakedSecrets.length || r.expectedStatus !== r.actualStatus);
    assert.deepEqual(failures.map((r) => r.id), []);
    assert.ok(metrics.recall >= 0.95);
    assert.ok(metrics.falseDiscoveryRate <= 0.1);
    assert.equal(metrics.leakedSecretCount, 0);
    assert.ok(metrics.samples >= 30);
  });

  it("produces zero findings on this repository's own CI and PR Bot workflows", async () => {
    for (const rel of [".github/workflows/ci.yml", ".github/workflows/prepush-pr-bot.yml"]) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      const response = await POST(scanRequest({ mode: "text", content, fileType: "auto", fileName: rel }));
      const json = (await response.json()) as ScanResult;
      assert.equal(response.status, 200);
      assert.equal(json.status, "safe", `${rel} should be safe`);
      assert.equal(json.findings.length, 0, `${rel} triggered unexpected findings`);
    }
  });

  it("never leaks raw secrets in CFG-06..CFG-10 maskedSnippet when a secret shares the same line", async () => {
    const workflowWithSecret = [
      "on: pull_request",
      "jobs:",
      "  test:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      `      - run: echo "\${{ github.event.pull_request.title }}" # ${GHP}`,
    ].join("\n");
    const response = await POST(
      scanRequest({ mode: "text", content: workflowWithSecret, fileType: "auto", fileName: ".github/workflows/test.yml" })
    );
    const json = (await response.json()) as ScanResult;
    assert.equal(response.status, 200);
    assert.ok(json.findings.some((f) => f.ruleId === "CFG-07"));
    assert.ok(!JSON.stringify(json).includes(GHP));
  });
});
