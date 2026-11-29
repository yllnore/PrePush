"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CodeEditorPanel } from "@/components/CodeEditorPanel";
import { Navbar } from "@/components/Navbar";
import { PrMarkdownModal } from "@/components/PrMarkdownModal";
import { ResultsPanel } from "@/components/ResultsPanel";
import { RulesReferenceModal } from "@/components/RulesReferenceModal";
import { Toast } from "@/components/Toast";
import { generatePrMarkdown } from "@/lib/scanner/markdown";
import { DEMO_PRESETS, type DemoPreset } from "@/lib/scanner/presets";
import { CORE_RULES } from "@/lib/scanner/rules";
import {
  MAX_PAYLOAD_BYTES,
  MAX_PAYLOAD_LINES,
  type FileTypeOption,
  type ScanErrorPayload,
  type ScanFinding,
  type ScanResult,
} from "@/lib/scanner/types";

export function PrePushWorkbench() {
  const [mode, setMode] = useState<"text" | "github">("text");
  const [content, setContent] = useState("");
  const [fileType, setFileType] = useState<FileTypeOption>("auto");
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [repoUrl, setRepoUrl] = useState("");

  const [isScanning, setIsScanning] = useState(false);
  const [scanStage, setScanStage] = useState<1 | 2>(1);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<ScanErrorPayload | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [isEditingResult, setIsEditingResult] = useState(false);

  const [isPrModalOpen, setIsPrModalOpen] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [prCopied, setPrCopied] = useState(false);
  const [copiedFindingId, setCopiedFindingId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const repoUrlInputRef = useRef<HTMLInputElement>(null);
  const inputSectionRef = useRef<HTMLDivElement>(null);
  const resultsSectionRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedFindingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prMarkdown = useMemo(
    () => (result ? generatePrMarkdown(result) : ""),
    [result]
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copiedFindingTimerRef.current) clearTimeout(copiedFindingTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  }, []);

  const copyToClipboard = useCallback(async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }, []);

  const executeScan = useCallback(
    async (
      payload:
        | {
            mode: "text";
            content: string;
            fileType: FileTypeOption;
            fileName?: string;
            presetId?: string;
          }
        | {
            mode: "github";
            repoUrl: string;
          }
    ) => {
      setError(null);
      setInlineError(null);
      setIsScanning(true);
      setScanStage(1);
      setPrCopied(false);

      const stageTimer = setTimeout(() => {
        setScanStage(2);
      }, 220);

      try {
        const response = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = (await response.json()) as ScanResult | ScanErrorPayload;
        clearTimeout(stageTimer);
        setScanStage(2);

        if (!response.ok) {
          const errPayload = data as ScanErrorPayload;
          setError(errPayload);
          setResult(null);
          return;
        }

        setResult(data as ScanResult);
        setIsEditingResult(false);

        if (typeof window !== "undefined" && window.innerWidth < 1024) {
          requestAnimationFrame(() => {
            resultsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        }
      } catch {
        clearTimeout(stageTimer);
        setError({
          code: "SCAN_FAILED",
          title: "Gagal Menghubungi Server Pemindaian",
          message:
            "Koneksi ke endpoint pemindaian terputus. Periksa jaringan Anda lalu coba tekan Pindai Sekarang lagi.",
        });
        setResult(null);
      } finally {
        setIsScanning(false);
      }
    },
    []
  );

  const handleScanText = useCallback(() => {
    const trimmed = content.trim();
    if (!trimmed) {
      setInlineError(
        "Area input masih kosong. Tempel isi file konfigurasi atau klik salah satu contoh 1-klik di atas."
      );
      return;
    }

    const bytes = new TextEncoder().encode(content).length;
    if (bytes > MAX_PAYLOAD_BYTES) {
      const kb = Math.round(bytes / 1024);
      const err: ScanErrorPayload = {
        code: "PAYLOAD_TOO_LARGE",
        title: "Batas Payload (> 100 KB)",
        message: `Teks melebihi batas 100 KB (${kb} KB). Potong file atau tempel bagian konfigurasi inti saja agar pemindaian tetap cepat.`,
      };
      setInlineError(err.message);
      setError(err);
      return;
    }

    const lines = content.split(/\r?\n/).length;
    if (lines > MAX_PAYLOAD_LINES) {
      const err: ScanErrorPayload = {
        code: "TOO_MANY_LINES",
        title: "Batas Baris (> 2.000 baris)",
        message: `Teks memiliki ${lines.toLocaleString("id-ID")} baris (maksimal 2.000 baris). Tempel bagian konfigurasi inti saja.`,
      };
      setInlineError(err.message);
      setError(err);
      return;
    }

    void executeScan({
      mode: "text",
      content,
      fileType,
      presetId: activePresetId ?? undefined,
    });
  }, [activePresetId, content, executeScan, fileType]);

  const handleSelectPreset = useCallback(
    (preset: DemoPreset) => {
      setMode("text");
      setContent(preset.content);
      setFileType(preset.fileType);
      setActivePresetId(preset.id);
      setInlineError(null);
      void executeScan({
        mode: "text",
        content: preset.content,
        fileType: preset.fileType,
        fileName: preset.fileName,
        presetId: preset.id,
      });
    },
    [executeScan]
  );

  const handleScanRepo = useCallback(() => {
    const trimmed = repoUrl.trim();
    if (!trimmed) {
      setInlineError(
        "Masukkan URL repositori GitHub publik terlebih dahulu, contoh: https://github.com/owner/repo."
      );
      repoUrlInputRef.current?.focus();
      return;
    }

    if (!/^https?:\/\/(?:www\.)?github\.com\/[^/\s]+\/[^/\s]+/i.test(trimmed)) {
      setInlineError(
        "Format URL harus mengarah ke repositori GitHub publik (https://github.com/owner/repo)."
      );
      repoUrlInputRef.current?.focus();
      return;
    }

    void executeScan({
      mode: "github",
      repoUrl: trimmed,
    });
  }, [executeScan, repoUrl]);

  const handleReset = useCallback(() => {
    setContent("");
    setFileType("auto");
    setActivePresetId(null);
    setResult(null);
    setError(null);
    setInlineError(null);
    setIsEditingResult(false);
    setPrCopied(false);
  }, []);

  const handleCopyPatch = useCallback(
    async (finding: ScanFinding) => {
      const ok = await copyToClipboard(finding.patch);
      if (ok) {
        setCopiedFindingId(finding.id);
        showToast(`Patch perbaikan ${finding.ruleId} disalin ke clipboard.`);
        if (copiedFindingTimerRef.current) clearTimeout(copiedFindingTimerRef.current);
        copiedFindingTimerRef.current = setTimeout(() => {
          setCopiedFindingId(null);
        }, 2500);
      } else {
        showToast("Gagal mengakses clipboard browser. Salin kode patch secara manual.");
      }
    },
    [copyToClipboard, showToast]
  );

  const handleOpenPrModal = useCallback(async () => {
    setIsPrModalOpen(true);
    if (!prMarkdown) return;
    const ok = await copyToClipboard(prMarkdown);
    setPrCopied(ok);
    if (ok) {
      showToast("Catatan PR (Markdown) disalin ke clipboard.");
    }
  }, [copyToClipboard, prMarkdown, showToast]);

  const handleCopyPrMarkdown = useCallback(async () => {
    if (!prMarkdown) return;
    const ok = await copyToClipboard(prMarkdown);
    setPrCopied(ok);
    showToast(
      ok
        ? "Catatan PR (Markdown) disalin ke clipboard."
        : "Gagal menyalin otomatis. Blok teks Markdown untuk menyalin manual."
    );
  }, [copyToClipboard, prMarkdown, showToast]);

  const handleJumpToGithubMode = useCallback(() => {
    setMode("github");
    setInlineError(null);
    requestAnimationFrame(() => {
      inputSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      repoUrlInputRef.current?.focus();
    });
  }, []);

  const handleBackToInputMobile = useCallback(() => {
    inputSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const hasResultsLayout = Boolean(result);

  return (
    <div id="top" className="flex min-h-screen flex-col">
      <Navbar
        onOpenRules={() => setIsRulesModalOpen(true)}
        onJumpToGithubMode={handleJumpToGithubMode}
        onResetToHome={handleReset}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
      >
        {/* Intro Header (Compact when result is shown so workbench stays focal) */}
        <div className={hasResultsLayout ? "mb-5" : "mb-6 sm:mb-7"}>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px] sm:leading-tight">
            Cek secret dan salah konfigurasi sebelum git push.
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-[15px]">
            Tempel file konfigurasi atau masukkan URL repo GitHub publik. Nilai rahasia langsung disensor lokal menjadi{" "}
            <code className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-900">
              ***REDACTED***
            </code>{" "}
            sebelum dianalisis AI.
          </p>
        </div>

        {/* Two-Column Workbench Grid (Proportions adapt between Initial & Results views per Figma) */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div
            ref={inputSectionRef}
            className={
              hasResultsLayout
                ? "min-w-0 lg:col-span-5"
                : "min-w-0 lg:col-span-7"
            }
          >
            <CodeEditorPanel
              mode={mode}
              onModeChange={(nextMode) => {
                setMode(nextMode);
                setInlineError(null);
              }}
              content={content}
              onContentChange={(val) => {
                setContent(val);
                setActivePresetId(null);
                setInlineError(null);
              }}
              fileType={fileType}
              onFileTypeChange={setFileType}
              activePresetId={activePresetId}
              onSelectPreset={handleSelectPreset}
              repoUrl={repoUrl}
              onRepoUrlChange={(val) => {
                setRepoUrl(val);
                setInlineError(null);
              }}
              repoUrlInputRef={repoUrlInputRef}
              isScanning={isScanning}
              result={result}
              isEditingResult={isEditingResult}
              onToggleEditMode={setIsEditingResult}
              onScanText={handleScanText}
              onScanRepo={handleScanRepo}
              onReset={handleReset}
              inlineError={inlineError}
            />
          </div>

          <div
            ref={resultsSectionRef}
            className={
              hasResultsLayout
                ? "min-w-0 lg:col-span-7"
                : "min-w-0 lg:col-span-5"
            }
          >
            <ResultsPanel
              isScanning={isScanning}
              scanStage={scanStage}
              error={error}
              result={result}
              copiedFindingId={copiedFindingId}
              onCopyPatch={handleCopyPatch}
              onOpenPrModal={handleOpenPrModal}
              onSwitchToTextMode={() => {
                setMode("text");
                setError(null);
                setInlineError(null);
              }}
              onRetryPreset={() => handleSelectPreset(DEMO_PRESETS[0])}
              onBackToInputMobile={handleBackToInputMobile}
            />
          </div>
        </div>
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1380px] flex-col gap-2 px-4 py-4 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            PrePush (MVP): pemindaian stateless, tanpa login, batas input 100 KB atau 10 file repo GitHub publik.
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setIsRulesModalOpen(true)}
              className="inline-flex min-h-[44px] items-center font-semibold text-slate-700 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[32px]"
            >
              Lihat {CORE_RULES.length} Aturan Inti
            </button>
            <a
              href="#top"
              className="inline-flex min-h-[44px] items-center font-semibold text-slate-700 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:min-h-[32px]"
            >
              Kembali ke Atas
            </a>
          </div>
        </div>
      </footer>

      <PrMarkdownModal
        isOpen={isPrModalOpen}
        markdown={prMarkdown}
        copied={prCopied}
        onCopy={handleCopyPrMarkdown}
        onClose={() => setIsPrModalOpen(false)}
      />

      <RulesReferenceModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
      />

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
