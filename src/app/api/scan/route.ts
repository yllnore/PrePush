import { NextResponse } from "next/server";
import { enrichFindings } from "@/lib/server/gemini";
import { checkRateLimit, getClientIp, githubPolicy, scanPolicy, type RateLimitDecision } from "@/lib/server/rate-limit";
import { isBinaryContent } from "@/lib/scanner/file-upload";
import { detectFileType, runDeterministicScan, type ScannedInputFile } from "@/lib/scanner/rules";
import {
  MAX_GITHUB_FILES,
  MAX_PAYLOAD_BYTES,
  MAX_PAYLOAD_LINES,
  scanRequestSchema,
  type ScanErrorPayload,
  type ScanResult,
} from "@/lib/scanner/types";

// ── Constants ──

const ALLOWED_SUBFOLDERS = new Set([
  "apps",
  "packages",
  "frontend",
  "backend",
  "server",
  "client",
  "infra",
  "terraform",
  "k8s",
  "deploy",
]);

const TARGET_FILE_RE =
  /^(?:\.env(?:\.example|\.sample|\.local|\.production|\.development)?|\.gitignore|Dockerfile(?:\.[A-Za-z0-9_-]+)?|docker-compose\.ya?ml|compose\.ya?ml|package\.json|[A-Za-z0-9_.-]+\.tf)$/i;

const WORKFLOW_PATH_RE = /^\.github\/workflows\/[^/]+\.ya?ml$/i;

const GITHUB_URL_RE = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i;

// Config files and the JSON envelope never legitimately exceed twice the 100 KB text limit.
const MAX_BODY_BYTES = MAX_PAYLOAD_BYTES * 2 + 4096;

export const runtime = "nodejs";
export const maxDuration = 30;

// ── Helpers ──

function errorResponse(status: number, payload: ScanErrorPayload) {
  return NextResponse.json(payload, { status });
}

function isTargetRepoPath(filePath: string): { match: boolean; scope: "Root" | "Subfolder" } {
  if (WORKFLOW_PATH_RE.test(filePath)) {
    return { match: true, scope: "Subfolder" };
  }
  const parts = filePath.split("/");
  if (parts.length === 1) {
    return { match: TARGET_FILE_RE.test(parts[0]), scope: "Root" };
  }
  if (parts.length === 2 && ALLOWED_SUBFOLDERS.has(parts[0].toLowerCase())) {
    return { match: TARGET_FILE_RE.test(parts[1]), scope: "Subfolder" };
  }
  return { match: false, scope: "Subfolder" };
}

function isValidGitHubSlug(slug: string): boolean {
  return slug !== "." && slug !== ".." && !slug.includes("..");
}

function isSafeRelativeFilePath(filePath: string): boolean {
  if (!filePath || /[\u0000-\u001f\u007f]/.test(filePath)) return false;
  if (filePath.startsWith("/") || filePath.startsWith("\\") || /^[A-Za-z]:/.test(filePath)) {
    return false;
  }
  const segments = filePath.split(/[\\/]/);
  return segments.every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

async function fetchPublicGitHubConfigFiles(repoUrl: string): Promise<
  | { ok: true; files: ScannedInputFile[]; repoHasCommittedDotEnv: boolean; normalizedUrl: string }
  | { ok: false; status: number; error: ScanErrorPayload }
> {
  const match = repoUrl.match(GITHUB_URL_RE);
  if (!match || !isValidGitHubSlug(match[1]) || !isValidGitHubSlug(match[2])) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_GITHUB_URL",
        title: "Format URL GitHub Tidak Valid",
        message:
          "Masukkan URL repositori GitHub publik dengan format https://github.com/owner/repo.",
      },
    };
  }

  const owner = match[1];
  const repo = match[2];
  const normalizedUrl = `https://github.com/${owner}/${repo}`;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "PrePush-Security-Guard",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (repoRes.status === 404) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "GITHUB_NOT_FOUND",
          title: "Repo Privat / 404 (GitHub)",
          message:
            'Repo tidak ditemukan atau bersifat privat. Gunakan tab "Tempel Teks Konfigurasi" untuk memindai file lokal Anda.',
        },
      };
    }

    if (repoRes.status === 403 || repoRes.status === 429) {
      return {
        ok: false,
        status: 429,
        error: {
          code: "GITHUB_RATE_LIMIT",
          title: "GitHub Rate Limit (403)",
          message:
            "Batas akses GitHub sementara tercapai. Coba beberapa menit lagi atau tempel isi file konfigurasi secara langsung.",
        },
      };
    }

    if (!repoRes.ok) {
      return {
        ok: false,
        status: 502,
        error: {
          code: "SCAN_FAILED",
          title: "Gagal Mengakses GitHub API",
          message:
            "Layanan GitHub sedang tidak dapat dihubungi. Coba lagi sebentar atau tempel teks file konfigurasi langsung.",
        },
      };
    }

    const repoData = (await repoRes.json()) as { default_branch?: string };
    const defaultBranch = repoData.default_branch ?? "main";

    const treeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
      {
        headers,
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      }
    );

    if (treeRes.status === 403 || treeRes.status === 429) {
      return {
        ok: false,
        status: 429,
        error: {
          code: "GITHUB_RATE_LIMIT",
          title: "GitHub Rate Limit (403)",
          message:
            "Batas akses GitHub sementara tercapai. Coba beberapa menit lagi atau tempel isi file konfigurasi secara langsung.",
        },
      };
    }

    if (!treeRes.ok) {
      return {
        ok: false,
        status: 502,
        error: {
          code: "SCAN_FAILED",
          title: "Gagal Membaca Struktur Repo",
          message:
            "Struktur file repositori tidak dapat dibaca. Pastikan repositori memiliki commit pada branch utama.",
        },
      };
    }

    const treeData = (await treeRes.json()) as {
      tree?: Array<{ path?: string; type?: string; size?: number }>;
    };

    const candidates = (treeData.tree ?? [])
      .filter((entry) => entry.type === "blob" && typeof entry.path === "string")
      .map((entry) => {
        const path = entry.path as string;
        const target = isTargetRepoPath(path);
        return { path, size: entry.size ?? 0, ...target };
      })
      .filter((entry) => entry.match && entry.size <= MAX_PAYLOAD_BYTES)
      .slice(0, MAX_GITHUB_FILES);

    if (candidates.length === 0) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "GITHUB_NO_CONFIG_FILES",
          title: "Tidak Ada File Config di Repo",
          message:
            "Tidak ditemukan file konfigurasi standar di root maupun subfolder umum. Silakan tempel isi file secara manual.",
        },
      };
    }

    const settled = await Promise.allSettled(
      candidates.map(async (item): Promise<ScannedInputFile | null> => {
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(defaultBranch)}/${item.path}`;
        const contentRes = await fetch(rawUrl, {
          signal: AbortSignal.timeout(6000),
          cache: "no-store",
        });
        if (!contentRes.ok) return null;
        const content = await contentRes.text();
        if (Buffer.byteLength(content, "utf8") > MAX_PAYLOAD_BYTES) return null;
        return {
          path: item.path,
          content,
          fileType: detectFileType(content, "auto", item.path),
          scope: item.scope,
        };
      })
    );

    const files = settled.flatMap((entry) => (entry.status === "fulfilled" && entry.value ? [entry.value] : []));
    if (files.length === 0) {
      return {
        ok: false,
        status: 404,
        error: {
          code: "GITHUB_NO_CONFIG_FILES",
          title: "Tidak Ada File Config di Repo",
          message:
            "Tidak ditemukan file konfigurasi standar yang dapat dibaca. Silakan tempel isi file secara manual.",
        },
      };
    }

    const repoHasCommittedDotEnv = files.some((f) => /(?:^|\/)\.env$/.test(f.path));
    return { ok: true, files, repoHasCommittedDotEnv, normalizedUrl };
  } catch {
    return {
      ok: false,
      status: 504,
      error: {
        code: "SCAN_FAILED",
        title: "Koneksi GitHub Timeout",
        message:
          "Permintaan ke GitHub melebihi batas waktu. Periksa koneksi atau tempel isi file konfigurasi secara langsung.",
      },
    };
  }
}

// ── Route Handler ──

function finalize(
  baseResult: Omit<ScanResult, "durationMs" | "aiStatus" | "aiFallbackReason">,
  aiOutcome: Awaited<ReturnType<typeof enrichFindings>>,
  startedAt: number
) {
  const result: ScanResult = {
    ...baseResult,
    findings: aiOutcome.findings,
    aiStatus: aiOutcome.aiStatus,
    aiFallbackReason: aiOutcome.aiFallbackReason,
    durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  };
  return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } });
}

function rateLimitedResponse(decision: RateLimitDecision) {
  return NextResponse.json(
    {
      code: "RATE_LIMITED",
      title: "Terlalu Banyak Permintaan",
      message: `Batas pemindaian per menit tercapai. Coba lagi dalam ${decision.retryAfterSec} detik.`,
    } satisfies ScanErrorPayload,
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(decision.retryAfterSec),
        "X-RateLimit-Limit": String(decision.limit),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}

async function readJsonBody(request: Request): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const tooLarge = () => ({
    ok: false as const,
    response: errorResponse(413, {
      code: "PAYLOAD_TOO_LARGE",
      title: "Batas Payload (> 100 KB)",
      message: "Permintaan melebihi batas ukuran. Tempel bagian konfigurasi inti saja agar pemindaian tetap cepat.",
    }),
  });

  const declared = Number.parseInt(request.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooLarge();

  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) return tooLarge();

  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: errorResponse(400, {
        code: "SCAN_FAILED",
        title: "Format Permintaan Tidak Valid",
        message: "Body permintaan harus berupa JSON yang valid.",
      }),
    };
  }
}

// Rate limits live in process memory: exact on a single server, best effort on serverless where
// each warm instance counts separately. A shared store (e.g. Vercel KV) would make it strict.
export async function POST(request: Request) {
  const startedAt = performance.now();
  const clientIp = getClientIp(request.headers);

  const scanDecision = checkRateLimit(`scan:${clientIp}`, scanPolicy());
  if (!scanDecision.allowed) return rateLimitedResponse(scanDecision);

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = scanRequestSchema.safeParse(body.body);
  if (!parsed.success) {
    return errorResponse(400, {
      code: "SCAN_FAILED",
      title: "Input Pemindaian Tidak Valid",
      message: "Periksa kembali mode pemindaian dan isi input Anda sebelum mencoba lagi.",
    });
  }

  const input = parsed.data;

  if (input.mode === "text") {
    const trimmed = input.content.trim();
    if (!trimmed) {
      return errorResponse(400, {
        code: "EMPTY_INPUT",
        title: "Input Konfigurasi Masih Kosong",
        message: "Tempel isi file konfigurasi terlebih dahulu atau pilih salah satu contoh 1-klik di atas.",
      });
    }

    const byteSize = Buffer.byteLength(input.content, "utf8");
    if (byteSize > MAX_PAYLOAD_BYTES) {
      const kb = Math.round(byteSize / 1024);
      return errorResponse(413, {
        code: "PAYLOAD_TOO_LARGE",
        title: "Batas Payload (> 100 KB)",
        message: `Teks melebihi batas 100 KB (${kb} KB). Potong file atau tempel bagian konfigurasi inti saja agar pemindaian tetap cepat.`,
      });
    }

    const lineCount = input.content.split(/\r?\n/).length;
    if (lineCount > MAX_PAYLOAD_LINES) {
      return errorResponse(413, {
        code: "TOO_MANY_LINES",
        title: "Batas Baris (> 2.000 baris)",
        message: `Teks memiliki ${lineCount.toLocaleString("id-ID")} baris (maksimal 2.000 baris). Tempel bagian konfigurasi inti saja.`,
      });
    }

    const detectedType = detectFileType(input.content, input.fileType, input.fileName);
    const resolvedName = input.fileName || (detectedType === "config" ? "config.txt" : detectedType);

    const baseResult = runDeterministicScan({
      files: [{ path: resolvedName, content: input.content, fileType: detectedType, scope: "Root" }],
      mode: "text",
      presetId: input.presetId,
    });

    const aiOutcome = await enrichFindings(baseResult.findings, input.simulateFallback);
    return finalize(baseResult, aiOutcome, startedAt);
  }

  if (input.mode === "files") {
    for (const file of input.files) {
      if (!isSafeRelativeFilePath(file.path)) {
        return errorResponse(400, {
          code: "SCAN_FAILED",
          title: "Path File Tidak Valid",
          message: `Path file "${file.path.slice(0, 60)}" tidak diizinkan. Gunakan path relatif yang aman tanpa traversal (..).`,
        });
      }
      if (isBinaryContent(file.content)) {
        return errorResponse(400, {
          code: "SCAN_FAILED",
          title: "File Biner Tidak Didukung",
          message: `File "${file.path.slice(0, 60)}" terdeteksi sebagai file biner atau non-teks. Unggah hanya file konfigurasi berbasis teks.`,
        });
      }
    }

    if (input.files.every((file) => file.content.trim().length === 0)) {
      return errorResponse(400, {
        code: "EMPTY_INPUT",
        title: "Input Konfigurasi Masih Kosong",
        message: "Semua file yang diunggah masih kosong. Pastikan minimal satu file memiliki isi konfigurasi.",
      });
    }

    const totalBytes = input.files.reduce((sum, file) => sum + Buffer.byteLength(file.content, "utf8"), 0);
    if (totalBytes > MAX_PAYLOAD_BYTES) {
      const kb = Math.round(totalBytes / 1024);
      return errorResponse(413, {
        code: "PAYLOAD_TOO_LARGE",
        title: "Batas Payload (> 100 KB)",
        message: `Total ukuran semua file melebihi batas 100 KB (${kb} KB). Kurangi jumlah atau ukuran file agar pemindaian tetap cepat.`,
      });
    }

    const totalLines = input.files.reduce((sum, file) => sum + file.content.split(/\r?\n/).length, 0);
    if (totalLines > MAX_PAYLOAD_LINES) {
      return errorResponse(413, {
        code: "TOO_MANY_LINES",
        title: "Batas Baris (> 2.000 baris)",
        message: `Total baris semua file mencapai ${totalLines.toLocaleString("id-ID")} baris (maksimal 2.000 baris).`,
      });
    }

    const scannedFiles: ScannedInputFile[] = input.files.map((file) => ({
      path: file.path,
      content: file.content,
      fileType: detectFileType(file.content, "auto", file.path),
      scope: file.path.includes("/") ? "Subfolder" : "Root",
    }));

    const baseResult = runDeterministicScan({
      files: scannedFiles,
      mode: "files",
    });

    const aiOutcome = await enrichFindings(baseResult.findings, input.simulateFallback);
    return finalize(baseResult, aiOutcome, startedAt);
  }

  // GitHub mode
  if (!input.repoUrl) {
    return errorResponse(400, {
      code: "INVALID_GITHUB_URL",
      title: "URL Repositori Masih Kosong",
      message: "Masukkan URL repositori GitHub publik, misalnya https://github.com/owner/repo.",
    });
  }

  const githubDecision = checkRateLimit(`github:${clientIp}`, githubPolicy());
  if (!githubDecision.allowed) return rateLimitedResponse(githubDecision);

  const fetched = await fetchPublicGitHubConfigFiles(input.repoUrl);
  if (!fetched.ok) {
    return errorResponse(fetched.status, fetched.error);
  }

  const baseResult = runDeterministicScan({
    files: fetched.files,
    mode: "github",
    repoUrl: fetched.normalizedUrl,
    repoHasCommittedDotEnv: fetched.repoHasCommittedDotEnv,
  });

  const aiOutcome = await enrichFindings(baseResult.findings, input.simulateFallback);
  return finalize(baseResult, aiOutcome, startedAt);
}
