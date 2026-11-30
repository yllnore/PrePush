import {
  MAX_GITHUB_FILES,
  MAX_PAYLOAD_BYTES,
  MAX_PAYLOAD_LINES,
} from "@/lib/scanner/types";

// ── Types ──

export interface UploadedFileItem {
  path: string;
  content: string;
  bytes: number;
  lines: number;
}

export interface FileBatchValidationResult {
  ok: boolean;
  files: UploadedFileItem[];
  error?: string;
}

// ── Helpers ──

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  return `${(kb < 0.1 && bytes > 0 ? "0,1" : kb.toFixed(1)).replace(".", ",")} KB`;
}

/**
 * Detects binary / non-text content by checking for NUL bytes or a high ratio
 * of non-printable control characters outside tabs and newlines.
 */
export function isBinaryContent(content: string): boolean {
  if (content.includes("\u0000") || content.includes("\uFFFD")) {
    return true;
  }

  const sampleLength = Math.min(content.length, 4096);
  if (sampleLength === 0) return false;

  let suspiciousCount = 0;
  for (let i = 0; i < sampleLength; i++) {
    const code = content.charCodeAt(i);
    const isAllowedControl = code === 9 || code === 10 || code === 13;
    if (code < 32 && !isAllowedControl) {
      suspiciousCount += 1;
    }
  }

  return suspiciousCount / sampleLength > 0.05;
}

export function normalizeUploadedPath(rawPath: string): string {
  return rawPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
}

/**
 * Validates incoming files against count (<= 10), total byte size (<= 100 KB),
 * total line count (<= 2,000), and binary-file checks before merging with
 * existing staged files.
 */
export function validateAndMergeUploadedFiles(
  existing: UploadedFileItem[],
  incoming: Array<{ path: string; content: string }>
): FileBatchValidationResult {
  if (incoming.length === 0) {
    return { ok: true, files: existing };
  }

  const mergedMap = new Map<string, UploadedFileItem>();
  for (const item of existing) {
    mergedMap.set(item.path, item);
  }

  const encoder = new TextEncoder();

  for (const rawFile of incoming) {
    const cleanPath = normalizeUploadedPath(rawFile.path);
    if (
      !cleanPath ||
      cleanPath.includes("..") ||
      /^[A-Za-z]:/.test(cleanPath) ||
      /[\u0000-\u001f\u007f]/.test(cleanPath)
    ) {
      return {
        ok: false,
        files: existing,
        error: `Nama file "${rawFile.path}" tidak valid. Gunakan file konfigurasi tanpa path traversal.`,
      };
    }

    if (isBinaryContent(rawFile.content)) {
      return {
        ok: false,
        files: existing,
        error: `File "${cleanPath}" terdeteksi sebagai file biner atau bukan teks. Unggah hanya file konfigurasi berbasis teks.`,
      };
    }

    const bytes = encoder.encode(rawFile.content).length;
    const lines = rawFile.content.length === 0 ? 0 : rawFile.content.split(/\r?\n/).length;

    mergedMap.set(cleanPath, {
      path: cleanPath,
      content: rawFile.content,
      bytes,
      lines,
    });
  }

  const nextFiles = Array.from(mergedMap.values());

  if (nextFiles.length > MAX_GITHUB_FILES) {
    return {
      ok: false,
      files: existing,
      error: `Maksimal ${MAX_GITHUB_FILES} file per pemindaian (Anda memilih ${nextFiles.length} file). Hapus beberapa file terlebih dahulu.`,
    };
  }

  const totalBytes = nextFiles.reduce((sum, item) => sum + item.bytes, 0);
  if (totalBytes > MAX_PAYLOAD_BYTES) {
    const kb = Math.round(totalBytes / 1024);
    return {
      ok: false,
      files: existing,
      error: `Total ukuran file melebihi batas 100 KB (${kb} KB). Kurangi jumlah atau ukuran file agar pemindaian tetap cepat.`,
    };
  }

  const totalLines = nextFiles.reduce((sum, item) => sum + item.lines, 0);
  if (totalLines > MAX_PAYLOAD_LINES) {
    return {
      ok: false,
      files: existing,
      error: `Total baris melebihi batas ${MAX_PAYLOAD_LINES.toLocaleString("id-ID")} baris (${totalLines.toLocaleString("id-ID")} baris). Kurangi file atau potong bagian yang tidak perlu.`,
    };
  }

  return {
    ok: true,
    files: nextFiles,
  };
}
