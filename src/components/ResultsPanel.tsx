"use client";

import { useState } from "react";
import {
  AlertIcon,
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  FileTextIcon,
  ShieldLockIcon,
} from "@/components/Icons";
import { CORE_RULES } from "@/lib/scanner/rules";
import type {
  ChecklistStatus,
  ScanErrorPayload,
  ScanFinding,
  ScanResult,
  Severity,
} from "@/lib/scanner/types";

interface ResultsPanelProps {
  isScanning: boolean;
  scanStage: 1 | 2;
  error: ScanErrorPayload | null;
  result: ScanResult | null;
  copiedFindingId: string | null;
  canGenerateEnvExample: boolean;
  envVariableCount: number;
  gitignoreAddedCount: number;
  onCopyPatch: (finding: ScanFinding) => void;
  onOpenPrModal: () => void;
  onOpenEnvExampleModal: () => void;
  onOpenGitignoreModal: () => void;
  onSwitchToTextMode: () => void;
  onRetryPreset: () => void;
  onBackToInputMobile: () => void;
}

type FilterOption = "all" | Severity;

const DECISION_CONFIG = {
  hold: {
    container: "border-red-200 bg-red-50",
    bar: "bg-red-600",
    titleColor: "text-red-900",
    bodyColor: "text-red-800",
    tagBg: "bg-red-700 text-white",
    tagText: "TAHAN DULU",
    description:
      "Ditemukan kebocoran kredensial aktif atau risiko kritis. Jangan push atau deploy sebelum semua temuan Kritis diperbaiki.",
  },
  review: {
    container: "border-amber-200 bg-amber-50",
    bar: "bg-amber-600",
    titleColor: "text-amber-900",
    bodyColor: "text-amber-900",
    tagBg: "bg-amber-700 text-white",
    tagText: "PERLU CEK",
    description:
      "Tidak ada secret bocor, namun ditemukan celah konfigurasi yang sebaiknya diperbaiki sebelum deploy.",
  },
  safe: {
    container: "border-emerald-200 bg-emerald-50",
    bar: "bg-emerald-600",
    titleColor: "text-emerald-900",
    bodyColor: "text-emerald-800",
    tagBg: "bg-emerald-700 text-white",
    tagText: "AMAN UNTUK PUSH",
    description:
      "Seluruh konfigurasi yang diperiksa lolos aturan keamanan inti PrePush tanpa temuan Kritis maupun Peringatan.",
  },
} as const;

const CHECKLIST_BADGE: Record<ChecklistStatus, { label: string; className: string }> = {
  pass: {
    label: "LOLOS",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  fail: {
    label: "GAGAL",
    className: "border-red-200 bg-red-50 text-red-800",
  },
  check: {
    label: "CEK",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  na: {
    label: "N/A",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

const SEVERITY_BADGE: Record<
  Severity,
  { label: string; dot: string; className: string }
> = {
  critical: {
    label: "KRITIS",
    dot: "bg-red-600",
    className: "border-red-200 bg-red-50 text-red-800",
  },
  warning: {
    label: "PERINGATAN",
    dot: "bg-amber-600",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  info: {
    label: "INFO",
    dot: "bg-slate-600",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

const SCANNED_FILE_STATUS_BADGE: Record<
  ScanResult["scannedFiles"][number]["status"],
  { label: string; className: string }
> = {
  pass: {
    label: "LOLOS",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  critical: {
    label: "KRITIS",
    className: "border-red-200 bg-red-50 text-red-800",
  },
  warning: {
    label: "CEK",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  info: {
    label: "INFO",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

function formatSeconds(ms: number): string {
  const sec = Math.max(0.01, ms / 1000);
  return `${sec.toFixed(sec < 1 ? 2 : 1).replace(".", ",")} dtk`;
}

export function ResultsPanel({
  isScanning,
  scanStage,
  error,
  result,
  copiedFindingId,
  canGenerateEnvExample,
  envVariableCount,
  gitignoreAddedCount,
  onCopyPatch,
  onOpenPrModal,
  onOpenEnvExampleModal,
  onOpenGitignoreModal,
  onSwitchToTextMode,
  onRetryPreset,
  onBackToInputMobile,
}: ResultsPanelProps) {
  const [filter, setFilter] = useState<FilterOption>("all");
  const [showMaskedPayload, setShowMaskedPayload] = useState(true);

  // 1. Loading State (2-Stage Progressive Indicator)
  if (isScanning) {
    return (
      <section
        aria-label="Status pemindaian berlangsung"
        aria-live="polite"
        className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-bold text-slate-900">
          Status Pemindaian Bertahap
        </h2>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">
          Memeriksa konfigurasi secara lokal sebelum mengirim payload tersensor ke lapisan analisis.
        </p>

        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="scan-progress-bar h-full w-2/5 rounded-full bg-blue-700" />
        </div>

        <ol className="mt-5 space-y-3">
          <li className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                scanStage === 2
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-blue-200 bg-blue-50 text-blue-800"
              }`}
            >
              {scanStage === 2 ? "SELESAI" : "PROSES"}
            </span>
            <span className="text-xs font-medium text-slate-800 sm:text-sm">
              Tahap 1: Rule Engine {CORE_RULES.length} aturan inti &amp; sensor secret lokal (***REDACTED***)
            </span>
          </li>

          <li className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                scanStage === 2
                  ? "border-blue-200 bg-blue-50 text-blue-800"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              {scanStage === 2 ? "PROSES..." : "MENUNGGU"}
            </span>
            <span className="text-xs font-medium text-slate-800 sm:text-sm">
              Tahap 2: Menyusun penjelasan dampak nyata &amp; saran patch siap salin
            </span>
          </li>
        </ol>
      </section>
    );
  }

  // 2. Actionable Error State (R-27)
  if (error) {
    return (
      <section
        aria-label="Kesalahan pemindaian"
        role="alert"
        className="min-w-0 rounded-xl border border-red-200 bg-red-50 p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700">
            <AlertIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-red-900">{error.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-red-800">
              {error.message}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {error.code.startsWith("GITHUB") ? (
                <button
                  type="button"
                  onClick={onSwitchToTextMode}
                  className="min-h-[44px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white ui-press hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:text-sm"
                >
                  Beralih ke Tempel Teks
                </button>
              ) : null}
              <button
                type="button"
                onClick={onRetryPreset}
                className="min-h-[44px] rounded-lg border border-red-300 bg-white px-4 text-xs font-semibold text-red-900 ui-interactive hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:text-sm"
              >
                Coba Demo API Key Bocor
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // 3. Empty Initial State (01 Desktop: Hybrid Pipeline + 10 Rules Card)
  if (!result) {
    return (
      <div className="min-w-0 space-y-4">
        <section
          aria-labelledby="hybrid-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
        >
          <h2 id="hybrid-heading" className="text-base font-bold text-slate-900">
            Cara Kerja Pemindaian Hibrida
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
            Hasil muncul di panel ini setelah Anda menekan{" "}
            <strong className="font-semibold text-slate-800">Pindai Sekarang</strong> atau memilih salah satu contoh 1-klik.
          </p>

          <ol className="mt-4 space-y-3">
            <li className="flex gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-bold text-white">
                1
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  Rule Engine &amp; Sensor Lokal (&lt; 500 ms)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Mendeteksi {CORE_RULES.length} aturan inti secara deterministik lalu menyensor setiap nilai rahasia menjadi{" "}
                  <code className="font-mono text-slate-800">***REDACTED***</code> sebelum keluar dari server.
                </p>
              </div>
            </li>

            <li className="flex gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-700 font-mono text-xs font-bold text-white">
                2
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  Analisis Dampak &amp; Patch AI (Gemini Flash)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Hanya teks tersensor yang dikirim ke AI dengan validasi Zod. Jika layanan AI tidak aktif atau timeout, mode fallback deterministik tetap menampilkan hasil penuh.
                </p>
              </div>
            </li>
          </ol>
        </section>

        <section
          id="aturan-inti"
          aria-labelledby="rules-card-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
        >
          <h2 id="rules-card-heading" className="text-base font-bold text-slate-900">
            Cakupan {CORE_RULES.length} Aturan Inti MVP
          </h2>
          <ul className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CORE_RULES.map((rule) => (
              <li
                key={rule.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    rule.severity === "critical" ? "bg-red-600" : "bg-amber-600"
                  }`}
                />
                <span className="shrink-0 font-mono text-xs font-bold text-slate-900">
                  {rule.id}
                </span>
                <span className="truncate text-xs text-slate-700">
                  {rule.shortLabel}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  // 4. Active Scan Result State (02 / 03 / 05 Desktop & 02 Mobile)
  const decision = DECISION_CONFIG[result.status];
  const decisionHeadline =
    result.status === "hold"
      ? `Tahan Dulu: ${result.counts.critical} Kritis, ${result.counts.warning} Peringatan`
      : result.status === "review"
        ? `Perlu Cek: 0 Kritis, ${result.counts.warning} Peringatan`
        : "Aman untuk Push: 0 Kritis, 0 Peringatan";

  const filteredFindings =
    filter === "all"
      ? result.findings
      : result.findings.filter((item) => item.severity === filter);

  const passedCount = result.checklist.filter((c) => c.status === "pass").length;

  return (
    <div className="min-w-0 space-y-4">
      {/* Mobile Quick Return Bar */}
      <div className="flex items-center justify-between lg:hidden">
        <button
          type="button"
          onClick={onBackToInputMobile}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-blue-700 ui-interactive hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          <span>
            Ubah Input (
            {result.mode === "github"
              ? "Repo GitHub"
              : result.mode === "files"
                ? `${result.scannedFiles.length} File`
                : result.detectedFileType}
            )
          </span>
        </button>
        <span className="font-mono text-xs text-slate-600">
          {formatSeconds(result.durationMs)}
        </span>
      </div>

      {/* Decision Banner ("Siap Push?") */}
      <section
        aria-label="Keputusan Siap Push"
        className={`rounded-xl border p-4 sm:p-5 ${decision.container}`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              aria-hidden="true"
              className={`mt-0.5 hidden h-12 w-1.5 shrink-0 rounded-full sm:block ${decision.bar}`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide sm:hidden ${decision.tagBg}`}
                >
                  {decision.tagText}
                </span>
                <h2 className={`text-base font-bold sm:text-lg ${decision.titleColor}`}>
                  {decisionHeadline}
                </h2>
              </div>
              <p className={`mt-1 text-xs leading-relaxed sm:text-sm ${decision.bodyColor}`}>
                {decision.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenPrModal}
            className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-xs font-semibold text-slate-900 ui-press hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:w-auto sm:text-sm"
          >
            <CopyIcon className="h-4 w-4 text-slate-700" />
            <span>Salin Catatan PR (Markdown)</span>
          </button>
        </div>
      </section>

      {/* Generator Otomatis (.env.example & .gitignore) */}
      <section
        aria-label="Generator file konfigurasi aman"
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              Generator File Aman (1-Klik)
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Buat template aman tanpa nilai rahasia atau lengkapi aturan{" "}
              <code className="font-mono text-slate-800">.gitignore</code> sebelum push.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="button"
              disabled={!canGenerateEnvExample}
              onClick={onOpenEnvExampleModal}
              title={
                canGenerateEnvExample
                  ? "Buat pratinjau .env.example aman tanpa nilai rahasia"
                  : "Aktif bila input/file .env atau variabel KEY=VALUE terdeteksi"
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-3.5 text-xs font-semibold text-slate-900 ui-press hover:bg-slate-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[38px]"
            >
              <FileTextIcon className="h-4 w-4 shrink-0" />
              <span>Buat .env.example</span>
              {canGenerateEnvExample && envVariableCount > 0 ? (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                  {envVariableCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={onOpenGitignoreModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-3.5 text-xs font-semibold text-slate-900 ui-press hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[38px]"
            >
              <FileTextIcon className="h-4 w-4 shrink-0 text-blue-700" />
              <span>Saran .gitignore</span>
              {gitignoreAddedCount > 0 ? (
                <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                  +{gitignoreAddedCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>
      </section>

      {/* Scanned Files Summary (Multi-File / GitHub Mode) */}
      {(result.mode === "files" || result.mode === "github") &&
      result.scannedFiles.length > 0 ? (
        <section
          aria-labelledby="scanned-files-heading"
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 id="scanned-files-heading" className="text-sm font-bold text-slate-900">
              {result.mode === "files"
                ? "Daftar File yang Dipindai"
                : "File Repo GitHub yang Diperiksa"}
            </h3>
            <span className="font-mono text-xs text-slate-600">
              {result.scannedFiles.length} file
            </span>
          </div>

          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {result.scannedFiles.map((file) => {
              const badge = SCANNED_FILE_STATUS_BADGE[file.status];
              return (
                <li
                  key={file.path}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold text-slate-900">
                      {file.path}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {file.scope}: {file.note}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* Privacy-First Masking Proof (US-04) */}
      <section
        aria-label="Bukti sensor privasi lokal"
        className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 sm:text-sm">
            <ShieldLockIcon className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              {result.redactedCount > 0
                ? `${result.redactedCount} nilai rahasia disensor lokal sebelum analisis AI (0% nilai asli dikirim)`
                : "0 secret terdeteksi: tidak ada kredensial sensitif dalam payload"}
            </span>
          </div>

          {result.redactedPreview.length > 0 ? (
            <button
              type="button"
              aria-expanded={showMaskedPayload}
              aria-controls="masked-payload-preview"
              onClick={() => setShowMaskedPayload((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-xs font-semibold text-emerald-900 ui-interactive hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[36px]"
            >
              <span>{showMaskedPayload ? "Sembunyikan Payload AI" : "Lihat Payload AI"}</span>
              <ChevronDownIcon
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  showMaskedPayload ? "rotate-180" : ""
                }`}
              />
            </button>
          ) : null}
        </div>

        {showMaskedPayload && result.redactedPreview.length > 0 ? (
          <div
            id="masked-payload-preview"
            className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs leading-relaxed text-emerald-200"
          >
            {result.redactedPreview.map((entry, index) => (
              <div key={`${entry.fileName}-${entry.line}-${index}`} className="whitespace-pre-wrap break-all">
                <span className="text-slate-400">
                  {entry.fileName}:Baris {entry.line}{" "}
                </span>
                <span>{entry.maskedLine}</span>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Graceful Fallback Notice (US-08) */}
      {result.aiStatus === "fallback" && result.aiFallbackReason ? (
        <section
          aria-label="Pemberitahuan mode fallback"
          className="rounded-xl border border-slate-300 bg-white p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800">
              MODE FALLBACK (US-08)
            </span>
            <p className="text-xs font-semibold text-slate-900">
              Analisis Rule Engine Deterministik Aktif
            </p>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {result.aiFallbackReason}
          </p>
        </section>
      ) : null}

      {/* Checklist Prasyarat Push (US-05) */}
      <section
        aria-labelledby="checklist-heading"
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="checklist-heading" className="text-sm font-bold text-slate-900">
            Checklist Prasyarat Push
          </h3>
          <span className="font-mono text-xs text-slate-600">
            {passedCount}/{result.checklist.length} Lolos
          </span>
        </div>

        <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {result.checklist.map((item) => {
            const badge = CHECKLIST_BADGE[item.status];
            return (
              <li
                key={item.id}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <span
                  className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${badge.className}`}
                >
                  {badge.label}
                </span>
                <span className="text-xs font-medium text-slate-800">
                  {item.label}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Filter Bar & Execution Telemetry */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter tingkat bahaya temuan"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { id: "all", label: `Semua (${result.findings.length})` },
              { id: "critical", label: `Kritis (${result.counts.critical})` },
              { id: "warning", label: `Peringatan (${result.counts.warning})` },
              { id: "info", label: `Info (${result.counts.info})` },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold ui-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[36px] ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-400 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <p className="font-mono text-xs text-slate-600">
          Selesai {formatSeconds(result.durationMs)}, Rule Engine {result.ruleEngineMs} ms (
          {result.aiStatus === "enriched" ? "Gemini Flash" : "Fallback Lokal"})
        </p>
      </div>

      {/* Findings List (US-06) */}
      {filteredFindings.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {result.findings.length === 0
              ? "Tidak ditemukan celah keamanan pada konfigurasi ini."
              : "Tidak ada temuan pada filter kategori yang dipilih."}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {result.findings.length === 0
              ? "Anda dapat langsung menyalin Catatan PR sebagai bukti pemeriksaan sebelum push."
              : "Pilih Semua untuk melihat seluruh daftar temuan."}
          </p>
          {filter !== "all" ? (
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="mt-3 min-h-[40px] rounded-lg border border-slate-400 bg-white px-4 text-xs font-semibold text-slate-800 ui-interactive hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              Tampilkan Semua Temuan
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredFindings.map((finding) => {
            const sev = SEVERITY_BADGE[finding.severity];
            const isCopied = copiedFindingId === finding.id;
            return (
              <article
                key={finding.id}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${sev.className}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${sev.dot}`}
                      />
                      {sev.label}
                    </span>

                    {finding.ruleId !== "INFO-PLACEHOLDER" ? (
                      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                        {finding.ruleId}
                      </span>
                    ) : null}

                    <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                      {finding.title}
                    </h3>
                  </div>

                  <span className="font-mono text-xs font-medium text-slate-600">
                    {finding.fileName} : Baris {finding.line}
                  </span>
                </div>

                {/* Redacted Snippet */}
                <div className="mt-3 overflow-x-auto rounded-lg bg-slate-900 px-3 py-2.5 font-mono text-xs text-slate-100">
                  <code className="whitespace-pre-wrap break-all">
                    {finding.maskedSnippet}
                  </code>
                </div>

                {/* Impact Explanation */}
                <div className="mt-3.5">
                  <p className="text-xs font-bold text-slate-900">Dampak Nyata</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {finding.impact}
                  </p>
                </div>

                {/* Actionable Copy-Ready Patch */}
                {finding.severity !== "info" ? (
                  <div className="mt-3.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        Saran Patch Siap Salin
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopyPatch(finding)}
                        className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ui-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[34px] sm:w-auto ${
                          isCopied
                            ? "border-emerald-700 bg-emerald-700 text-white"
                            : "border-slate-400 bg-white text-slate-900 hover:bg-slate-100"
                        }`}
                      >
                        {isCopied ? (
                          <CheckIcon className="h-3.5 w-3.5" />
                        ) : (
                          <CopyIcon className="h-3.5 w-3.5" />
                        )}
                        <span>{isCopied ? "Tersalin" : "Salin Patch"}</span>
                      </button>
                    </div>
                    <pre className="mt-2.5 overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-xs leading-relaxed text-emerald-200">
                      <code>{finding.patch}</code>
                    </pre>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
