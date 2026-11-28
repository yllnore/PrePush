"use client";

import { useMemo, useRef, type KeyboardEvent, type RefObject } from "react";
import { ShieldLockIcon } from "@/components/Icons";
import { DEMO_PRESETS, type DemoPreset } from "@/lib/scanner/presets";
import {
  FILE_TYPE_OPTIONS,
  MAX_PAYLOAD_BYTES,
  MAX_PAYLOAD_LINES,
  type FileTypeOption,
  type ScanResult,
  type Severity,
} from "@/lib/scanner/types";

interface CodeEditorPanelProps {
  mode: "text" | "github";
  onModeChange: (mode: "text" | "github") => void;
  content: string;
  onContentChange: (value: string) => void;
  fileType: FileTypeOption;
  onFileTypeChange: (value: FileTypeOption) => void;
  activePresetId: string | null;
  onSelectPreset: (preset: DemoPreset) => void;
  repoUrl: string;
  onRepoUrlChange: (value: string) => void;
  repoUrlInputRef: RefObject<HTMLInputElement | null>;
  isScanning: boolean;
  result: ScanResult | null;
  isEditingResult: boolean;
  onToggleEditMode: (editing: boolean) => void;
  onScanText: () => void;
  onScanRepo: () => void;
  onReset: () => void;
  inlineError: string | null;
}

const FILE_TYPE_LABELS: Record<FileTypeOption, string> = {
  auto: "Deteksi Otomatis",
  ".env": ".env",
  Dockerfile: "Dockerfile",
  "docker-compose.yml": "docker-compose.yml",
  "package.json": "package.json",
  ".gitignore": ".gitignore",
  config: "Config Umum",
};

const PRESET_DOT_STYLES: Record<DemoPreset["tone"], string> = {
  critical: "bg-red-600",
  warning: "bg-amber-600",
  safe: "bg-emerald-600",
};

const FILE_STATUS_BADGE: Record<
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

export function CodeEditorPanel({
  mode,
  onModeChange,
  content,
  onContentChange,
  fileType,
  onFileTypeChange,
  activePresetId,
  onSelectPreset,
  repoUrl,
  onRepoUrlChange,
  repoUrlInputRef,
  isScanning,
  result,
  isEditingResult,
  onToggleEditMode,
  onScanText,
  onScanRepo,
  onReset,
  inlineError,
}: CodeEditorPanelProps) {
  const textTabRef = useRef<HTMLButtonElement>(null);
  const githubTabRef = useRef<HTMLButtonElement>(null);

  const metrics = useMemo(() => {
    const bytes = new TextEncoder().encode(content).length;
    const kb = bytes / 1024;
    const lines = content.length === 0 ? 0 : content.split(/\r?\n/).length;
    return {
      bytes,
      kbLabel: kb < 0.1 && bytes > 0 ? "0,1" : kb.toFixed(1).replace(".", ","),
      lines,
      overBytes: bytes > MAX_PAYLOAD_BYTES,
      overLines: lines > MAX_PAYLOAD_LINES,
    };
  }, [content]);

  const highlightedLineMap = useMemo(() => {
    const map = new Map<number, Severity>();
    if (!result || result.mode !== "text") return map;
    const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
    for (const f of result.findings) {
      const existing = map.get(f.line);
      if (!existing || rank[f.severity] < rank[existing]) {
        map.set(f.line, f.severity);
      }
    }
    return map;
  }, [result]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (mode === "text") {
        onModeChange("github");
        githubTabRef.current?.focus();
      } else {
        onModeChange("text");
        textTabRef.current?.focus();
      }
    }
  };

  const showHighlightedView =
    mode === "text" && Boolean(result) && result?.mode === "text" && !isEditingResult;

  const editorLines = useMemo(() => {
    if (!content) return ["", "", "", "", "", ""];
    return content.split(/\r?\n/);
  }, [content]);

  const activePreset = DEMO_PRESETS.find((p) => p.id === activePresetId);

  return (
    <section
      aria-label="Panel input konfigurasi"
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      {/* Mode Switcher (ARIA Tabs) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Pilih sumber pemindaian"
          className="grid w-full grid-cols-2 rounded-lg bg-slate-100 p-1 sm:inline-grid sm:w-auto"
        >
          <button
            ref={textTabRef}
            role="tab"
            id="tab-text"
            type="button"
            aria-selected={mode === "text"}
            aria-controls="panel-text"
            tabIndex={mode === "text" ? 0 : -1}
            onKeyDown={handleTabKeyDown}
            onClick={() => onModeChange("text")}
            className={`min-h-[44px] whitespace-nowrap rounded-md px-3 text-xs font-semibold ui-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[38px] sm:px-3.5 sm:text-sm ${
              mode === "text"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span className={result ? "inline" : "sm:hidden"}>Tempel Teks</span>
            <span className={result ? "hidden" : "hidden sm:inline"}>
              Tempel Teks Konfigurasi
            </span>
          </button>
          <button
            ref={githubTabRef}
            role="tab"
            id="tab-github"
            type="button"
            aria-selected={mode === "github"}
            aria-controls="panel-github"
            tabIndex={mode === "github" ? 0 : -1}
            onKeyDown={handleTabKeyDown}
            onClick={() => onModeChange("github")}
            className={`min-h-[44px] whitespace-nowrap rounded-md px-3 text-xs font-semibold ui-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[38px] sm:px-3.5 sm:text-sm ${
              mode === "github"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span className={result ? "inline" : "sm:hidden"}>URL GitHub</span>
            <span className={result ? "hidden" : "hidden sm:inline"}>
              URL Repo GitHub Publik
            </span>
          </button>
        </div>

        {activePreset && mode === "text" && result ? (
          <span className="inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${PRESET_DOT_STYLES[activePreset.tone]}`}
            />
            Preset: {activePreset.label}
          </span>
        ) : null}
      </div>

      {/* Text Paste Tab Panel */}
      <div
        role="tabpanel"
        id="panel-text"
        aria-labelledby="tab-text"
        hidden={mode !== "text"}
        className="mt-4"
      >
        {/* 3 One-Click Demo Presets (US-01) */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:border-0 sm:bg-transparent sm:p-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <span className="text-xs font-semibold text-slate-700">
              <span className="sm:hidden">Coba Demo 1-Klik (Hasil cepat)</span>
              <span className="hidden sm:inline">Coba 1-Klik:</span>
            </span>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              {DEMO_PRESETS.map((preset) => {
                const isSelected = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isScanning}
                    onClick={() => onSelectPreset(preset)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-left text-xs font-semibold ui-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[36px] ${
                      isSelected
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-400 bg-white text-slate-800 hover:border-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${PRESET_DOT_STYLES[preset.tone]}`}
                    />
                    <span className="sm:hidden">{preset.mobileLabel}</span>
                    <span className="hidden sm:inline">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* File Type Selector & Payload Meter */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="config-file-type"
              className="whitespace-nowrap text-xs font-semibold text-slate-700"
            >
              Jenis File:
            </label>
            <select
              id="config-file-type"
              value={fileType}
              onChange={(event) => onFileTypeChange(event.target.value as FileTypeOption)}
              className="min-h-[44px] rounded-lg border border-slate-400 bg-white px-2.5 text-xs font-medium text-slate-900 ui-interactive hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[36px]"
            >
              {FILE_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {FILE_TYPE_LABELS[option]}
                </option>
              ))}
            </select>
          </div>

          <p
            className={`whitespace-nowrap font-mono text-xs ${
              metrics.overBytes || metrics.overLines
                ? "font-semibold text-red-700"
                : "text-slate-600"
            }`}
          >
            {metrics.kbLabel} / 100 KB, {metrics.lines} baris
          </p>
        </div>

        {/* Dark Technical Workbench Editor */}
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2">
            <label
              htmlFor="config-code-input"
              className="truncate font-mono text-xs font-medium text-slate-300"
            >
              {showHighlightedView
                ? `Pratinjau Sorotan (${result?.detectedFileType ?? "config"})`
                : "Editor Konfigurasi"}
            </label>

            {showHighlightedView ? (
              <button
                type="button"
                onClick={() => onToggleEditMode(true)}
                className="min-h-[44px] shrink-0 whitespace-nowrap rounded-md border border-slate-600 bg-slate-800 px-3 text-xs font-semibold text-slate-100 ui-interactive hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 sm:min-h-[32px]"
              >
                Edit Teks
              </button>
            ) : result?.mode === "text" ? (
              <button
                type="button"
                onClick={() => onToggleEditMode(false)}
                className="min-h-[44px] shrink-0 whitespace-nowrap rounded-md border border-slate-600 bg-slate-800 px-3 text-xs font-semibold text-slate-100 ui-interactive hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 sm:min-h-[32px]"
              >
                Lihat Sorotan
              </button>
            ) : null}
          </div>

          {showHighlightedView ? (
            <div className="max-h-[340px] overflow-auto py-2 font-mono text-xs leading-6 sm:text-[13px]">
              {editorLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const sev = highlightedLineMap.get(lineNum);
                const rowClass =
                  sev === "critical"
                    ? "border-l-2 border-red-400 bg-red-950/75 text-red-100"
                    : sev === "warning"
                      ? "border-l-2 border-amber-400 bg-amber-950/70 text-amber-100"
                      : sev === "info"
                        ? "border-l-2 border-sky-400 bg-sky-950/65 text-sky-100"
                        : "border-l-2 border-transparent text-slate-100";
                return (
                  <div
                    key={lineNum}
                    className={`flex gap-3 px-3.5 py-0.5 ${rowClass}`}
                  >
                    <span className="w-7 shrink-0 select-none text-right text-slate-400">
                      {lineNum}
                    </span>
                    <span className="min-w-0 whitespace-pre-wrap break-all">
                      {lineText || " "}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex min-h-[260px] max-h-[360px] overflow-hidden">
              <div
                aria-hidden="true"
                className="hidden w-11 shrink-0 select-none overflow-hidden border-r border-slate-800 bg-slate-950/40 py-3 pr-2.5 text-right font-mono text-xs leading-6 text-slate-400 sm:block"
              >
                {Array.from({ length: Math.max(8, Math.min(editorLines.length, 60)) }, (_, i) => (
                  <div key={i + 1}>{i + 1}</div>
                ))}
              </div>
              <textarea
                id="config-code-input"
                value={content}
                onChange={(event) => onContentChange(event.target.value)}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder={[
                  "# Tempel isi .env, Dockerfile, docker-compose.yml, atau .gitignore...",
                  "# Contoh:",
                  "NODE_ENV=production",
                  "OPENAI_API_KEY=your_api_key_here",
                  "DEBUG=false",
                ].join("\n")}
                className="min-h-[260px] w-full resize-y bg-slate-900 px-3.5 py-3 font-mono text-xs leading-6 text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:text-[13px]"
              />
            </div>
          )}
        </div>

        {/* Inline Validation Alert */}
        {inlineError && mode === "text" ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {inlineError}
          </p>
        ) : null}

        {/* Action Footer */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-xs text-slate-600">
            <ShieldLockIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              Sensor lokal aktif: secret disensor jadi{" "}
              <code className="font-mono font-semibold text-slate-800">
                ***REDACTED***
              </code>{" "}
              sebelum ke AI.
            </span>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            {(content.length > 0 || result) ? (
              <button
                type="button"
                disabled={isScanning}
                onClick={onReset}
                className="min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold text-slate-800 ui-interactive hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
              >
                Reset
              </button>
            ) : null}

            <button
              type="button"
              disabled={isScanning}
              onClick={onScanText}
              className="min-h-[44px] flex-1 shrink-0 whitespace-nowrap rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white ui-press hover:bg-blue-800 disabled:bg-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:flex-initial"
            >
              {isScanning
                ? "Memindai..."
                : result?.mode === "text"
                  ? "Pindai Ulang"
                  : "Pindai Sekarang"}
            </button>
          </div>
        </div>
      </div>

      {/* GitHub Public Repo Tab Panel */}
      <div
        role="tabpanel"
        id="panel-github"
        aria-labelledby="tab-github"
        hidden={mode !== "github"}
        className="mt-4"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onScanRepo();
          }}
          noValidate
        >
          <label
            htmlFor="github-repo-url"
            className="block text-xs font-semibold text-slate-800"
          >
            URL Repositori Publik (Root + 1 Level Subfolder, Maks 10 File)
          </label>
          <input
            ref={repoUrlInputRef}
            id="github-repo-url"
            type="url"
            value={repoUrl}
            onChange={(event) => onRepoUrlChange(event.target.value)}
            placeholder="https://github.com/owner/repo"
            aria-invalid={Boolean(inlineError && mode === "github")}
            aria-describedby="github-url-hint"
            className="mt-2 min-h-[44px] w-full rounded-lg border border-slate-400 bg-white px-3.5 font-mono text-xs text-slate-900 placeholder:text-slate-500 ui-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:text-sm"
          />

          {inlineError && mode === "github" ? (
            <p
              role="alert"
              className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {inlineError}
            </p>
          ) : null}

          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p id="github-url-hint" className="text-xs text-slate-600">
              GitHub Git Trees API: root serta{" "}
              <code className="font-mono text-slate-800">
                apps/, packages/, frontend/, backend/, server/, client/
              </code>
            </p>
            <button
              type="submit"
              disabled={isScanning}
              className="min-h-[44px] w-full shrink-0 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white ui-press hover:bg-blue-800 disabled:bg-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:w-auto"
            >
              {isScanning ? "Memindai Repo..." : "Pindai Repo"}
            </button>
          </div>
        </form>

        {/* Scanned Repo Files List (US-03) */}
        {result?.mode === "github" && result.scannedFiles.length > 0 ? (
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <h3 className="text-xs font-semibold text-slate-800">
              {result.scannedFiles.length} File Konfigurasi Diperiksa (dari maks 10 file)
            </h3>
            <ul className="mt-2.5 space-y-2">
              {result.scannedFiles.map((file) => {
                const badge = FILE_STATUS_BADGE[file.status];
                return (
                  <li
                    key={file.path}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-slate-900">
                        {file.path}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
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
          </div>
        ) : (
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            <p className="font-semibold text-slate-800">File target yang diambil otomatis:</p>
            <p className="mt-1 font-mono text-slate-700">
              .env, .env.example, .gitignore, Dockerfile, docker-compose.yml, package.json
            </p>
            <p className="mt-2">
              Untuk repositori privat, gunakan tab <strong className="text-slate-800">Tempel Teks Konfigurasi</strong> agar tidak memerlukan akses OAuth GitHub.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
