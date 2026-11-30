import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { POST } from "@/app/api/scan/route";
import { generateEnvExample, generateGitignoreSuggestion } from "@/lib/scanner/generators";
import { containsUnmaskedSecret } from "@/lib/scanner/rules";
import type { ScanErrorPayload, ScanResult } from "@/lib/scanner/types";
import { resetRateLimits } from "@/lib/server/rate-limit";

// ── Fixtures ──

const OPENAI = "sk-proj-A1b2C3d4E5f6G7h8I9j0K1l2M3n4";
const GHP = "ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const DB_PASSWORD = "Tr0ub4dor9xK2pLm";
const PRIVATE_KEY_BODY = "MIIEowIBAAKCAQEA9x8y7z6w5v4u3t2s1r0q";

const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };

function filesRequest(files: Array<{ path: string; content: string }>, ip = "203.0.113.88") {
  return new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ mode: "files", files }),
  });
}

beforeEach(() => {
  resetRateLimits();
  process.env = { ...savedEnv };
  delete process.env.GEMINI_API_KEY;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

// ── Multi-File Scan (mode: "files") ──

describe("multi-file scan mode", () => {
  it("scans multiple valid files across Root and Subfolder with zero secret leaks", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const sentPayloads: string[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? init.body : "";
      sentPayloads.push(body);
      const sent = JSON.parse(JSON.parse(body).contents[0].parts[0].text) as Array<{ id: string }>;
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    enrichments: sent.map((item) => ({
                      id: item.id,
                      impact: "Penjelasan ringkas dari Gemini.",
                      patch: "KEY=YOUR_KEY",
                    })),
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as typeof fetch;

    const response = await POST(
      filesRequest([
        { path: ".env", content: `OPENAI_API_KEY=${OPENAI}\nDEBUG=true\n` },
        { path: "apps/api/Dockerfile", content: "FROM node:latest\nCMD [\"node\", \"index.js\"]\n" },
        { path: ".gitignore", content: ".env\nnode_modules/\n" },
      ])
    );

    const json = (await response.json()) as ScanResult;
    assert.equal(response.status, 200);
    assert.equal(json.mode, "files");
    assert.equal(json.status, "hold");
    assert.equal(json.aiStatus, "enriched");
    assert.equal(json.scannedFiles.length, 3);
    assert.equal(json.scannedFiles[0].scope, "Root");
    assert.equal(json.scannedFiles[1].scope, "Subfolder");

    const serializedResponse = JSON.stringify(json);
    assert.ok(!serializedResponse.includes(OPENAI), "raw secret leaked in response");
    assert.ok(sentPayloads.length === 1 && !sentPayloads[0].includes(OPENAI), "raw secret leaked to AI");
    assert.ok(sentPayloads[0].includes("***REDACTED***"));
  });

  it("rejects more than 10 files", async () => {
    const tooMany = Array.from({ length: 11 }, (_, idx) => ({
      path: `file-${idx}.env`,
      content: "APP_ENV=production\n",
    }));

    const response = await POST(filesRequest(tooMany));
    const json = (await response.json()) as ScanErrorPayload;
    assert.equal(response.status, 400);
    assert.equal(json.code, "SCAN_FAILED");
  });

  it("rejects payloads whose combined byte size exceeds 100 KB", async () => {
    const chunk = "APP_SETTING=safe_value_1234567890\n".repeat(1600);
    const response = await POST(
      filesRequest([
        { path: "a.env", content: chunk },
        { path: "b.env", content: chunk },
      ])
    );
    const json = (await response.json()) as ScanErrorPayload;
    assert.equal(response.status, 413);
    assert.equal(json.code, "PAYLOAD_TOO_LARGE");
  });

  it("rejects path traversal, absolute paths, and control characters", async () => {
    const badPaths = [
      "../.env",
      "apps/../../etc/passwd",
      "/etc/passwd",
      "C:\\secrets\\.env",
      "bad\u0000file.env",
    ];

    for (const badPath of badPaths) {
      const response = await POST(filesRequest([{ path: badPath, content: "DEBUG=false\n" }]));
      const json = (await response.json()) as ScanErrorPayload;
      assert.equal(response.status, 400, `expected 400 for ${badPath}`);
      assert.equal(json.code, "SCAN_FAILED");
    }
  });

  it("rejects when all uploaded files are empty", async () => {
    const response = await POST(
      filesRequest([
        { path: ".env", content: "   \n  " },
        { path: ".gitignore", content: "" },
      ])
    );
    const json = (await response.json()) as ScanErrorPayload;
    assert.equal(response.status, 400);
    assert.equal(json.code, "EMPTY_INPUT");
  });

  it("rejects binary or NUL-byte content on the server in files mode", async () => {
    const response = await POST(
      filesRequest([
        { path: "image.png", content: "PNG\u0000\u0001\u0002binary" },
      ])
    );
    const json = (await response.json()) as ScanErrorPayload;
    assert.equal(response.status, 400);
    assert.equal(json.code, "SCAN_FAILED");
  });
});

// ── Generators (.env.example & .gitignore) ──

describe("generateEnvExample", () => {
  it("preserves comments and blank lines while replacing all secret values with safe placeholders", () => {
    const input = [
      "# App config",
      `OPENAI_API_KEY=${OPENAI}`,
      `GITHUB_TOKEN="${GHP}"`,
      "",
      `DATABASE_URL=postgres://app:${DB_PASSWORD}@db.internal:5432/app`,
      `export PRIVATE_KEY="-----BEGIN PRIVATE KEY-----`,
      PRIVATE_KEY_BODY,
      `-----END PRIVATE KEY-----"`,
      "DEBUG=true",
    ].join("\n");

    const result = generateEnvExample(input);
    assert.equal(result.variableCount, 5);
    assert.ok(result.content.includes("# App config"));
    assert.ok(result.content.includes("OPENAI_API_KEY=YOUR_OPENAI_API_KEY"));
    assert.ok(result.content.includes("GITHUB_TOKEN=YOUR_GITHUB_TOKEN"));
    assert.ok(result.content.includes("DATABASE_URL=YOUR_DATABASE_URL"));
    assert.ok(result.content.includes("export PRIVATE_KEY=YOUR_PRIVATE_KEY"));
    assert.ok(result.content.includes("DEBUG=YOUR_DEBUG"));

    for (const secret of [OPENAI, GHP, DB_PASSWORD, PRIVATE_KEY_BODY]) {
      assert.ok(!result.content.includes(secret), "raw secret leaked in .env.example");
    }
    assert.equal(containsUnmaskedSecret(result.content), false);
  });

  it("redacts secrets and PEM headers inside comment lines and strips all control characters", () => {
    const input = [
      `# Old key: OPENAI_API_KEY=${OPENAI}`,
      `# Backup token ${GHP}`,
      "# -----BEGIN RSA PRIVATE KEY-----",
      "# Clean\u0000\u0007 comment",
      "APP_NAME=myapp",
    ].join("\n");

    const result = generateEnvExample(input);
    assert.equal(result.variableCount, 1);
    assert.ok(!result.content.includes(OPENAI), "commented OpenAI key leaked");
    assert.ok(!result.content.includes(GHP), "commented GitHub token leaked");
    assert.ok(!result.content.includes("BEGIN RSA PRIVATE KEY"), "commented PEM header leaked");
    assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(result.content), "control characters remained");
    assert.equal(containsUnmaskedSecret(result.content), false);
  });
});

describe("generateGitignoreSuggestion", () => {
  it("generates essential entries without duplicating rules already present", () => {
    const existing = [".env", "/node_modules/", "# build", ".next"].join("\n");
    const result = generateGitignoreSuggestion(existing, ["main.tf", ".env"]);

    assert.equal(result.isComplete, false);
    assert.ok(!result.addedEntries.includes(".env"));
    assert.ok(!result.addedEntries.includes("node_modules/"));
    assert.ok(!result.addedEntries.includes(".next/"));
    assert.ok(result.addedEntries.includes(".env.*"));
    assert.ok(result.addedEntries.includes("!.env.example"));
    assert.ok(result.addedEntries.includes("*.pem"));
    assert.ok(result.addedEntries.includes("*.key"));
    assert.ok(result.addedEntries.includes(".DS_Store"));
    assert.ok(result.addedEntries.includes("terraform.tfstate*"));

    assert.equal(result.content.match(/^\.env$/gm)?.length, 1);
  });

  it("returns isComplete: true when all essential entries already exist", () => {
    const complete = [
      ".env",
      ".env.*",
      "!.env.example",
      "*.pem",
      "*.key",
      "node_modules/",
      ".next/",
      ".DS_Store",
    ].join("\n");

    const result = generateGitignoreSuggestion(complete);
    assert.equal(result.isComplete, true);
    assert.deepEqual(result.addedEntries, []);
    assert.equal(result.content, complete);
  });
});
