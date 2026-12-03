"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CodeEditorPanel, type WorkbenchMode } from "@/components/CodeEditorPanel";
import { GeneratorModal, type GeneratorKind } from "@/components/GeneratorModal";
import { Navbar } from "@/components/Navbar";
import { PrMarkdownModal } from "@/components/PrMarkdownModal";
import { ResultsPanel } from "@/components/ResultsPanel";
import { RulesReferenceModal } from "@/components/RulesReferenceModal";
import { Toast } from "@/components/Toast";
import { trackPrePushEvent } from "@/lib/analytics";
import {
  validateAndMergeUploadedFiles,
  type UploadedFileItem,
} from "@/lib/scanner/file-upload";
import {
  generateEnvExample,
  generateGitignoreSuggestion,
} from "@/lib/scanner/generators";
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

const GITHUB_REPO_URL_PREFIX = /^https?:\/\/(?:www\.)?github\.com\/[^/\s]+\/[^/\s]+/i;
const FOOTER_ACTION_CLASS =
  "inline-flex min-h-11 items-center rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2";

export function PrePushWorkbench() {
  const [mode, setMode] = useState<WorkbenchMode>("text");
  const [content, setContent] = useState("");
  const [fileType, setFileType] = useState<FileTypeOption>("auto");
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [repoUrl, setRepoUrl] = useState("");

  const [isScanning, setIsScanning] = useState(false);
  const [scanStage, setScanStage] = useState<1 | 2>(1);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<ScanErrorPayload | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [isEditingResult, setIsEditingResult] = useState(false);

  const [isPrModalOpen, setIsPrModalOpen] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [activeGeneratorModal, setActiveGeneratorModal] =
    useState<GeneratorKind | null>(null);
  const [generatorCopied, setGeneratorCopied] = useState(false);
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

  const envExampleData = useMemo(() => {
    if (!result) return { content: "", variableCount: 0, enabled: false };

    let sourceText = "";
    let hasEnvFile = result.detectedFileType === ".env";

    if (result.mode === "text") {
      sourceText = content;
    } else if (result.mode === "files") {
      const envFiles = uploadedFiles.filter((f) => {
        const base = f.path.split("/").pop()?.toLowerCase() ?? "";
        return (
          base === ".env" ||
          (base.startsWith(".env.") && !base.endsWith(".example") && !base.endsWith(".sample"))
        );
      });
      if (envFiles.length > 0) {
        hasEnvFile = true;
        sourceText = envFiles.map((f) => f.content).join("\n");
      } else {
        sourceText = uploadedFiles.map((f) => f.content).join("\n");
      }
    } else {
      hasEnvFile =
        hasEnvFile ||
        result.scannedFiles.some((f) => {
          const base = f.path.split("/").pop()?.toLowerCase() ?? "";
          return base === ".env" || (base.startsWith(".env.") && !base.endsWith(".example"));
        });
      sourceText = result.maskedPayloadText;
    }

    const generated = generateEnvExample(sourceText);
    const enabled = generated.variableCount > 0 && (hasEnvFile || result.mode === "text" || result.mode === "files");
    return {
      ...generated,
      enabled,
    };
  }, [content, result, uploadedFiles]);

  const gitignoreData = useMemo(() => {
    if (!result) {
      return { content: "", addedEntries: [] as string[], isComplete: false };
    }

    let existingContent: string | undefined;
    let fileNames: string[] | undefined;

    if (result.mode === "files") {
      const gitignoreFile = uploadedFiles.find((f) => {
        const base = f.path.split("/").pop()?.toLowerCase() ?? "";
        return base === ".gitignore";
      });
      existingContent = gitignoreFile?.content;
      fileNames = uploadedFiles.map((f) => f.path);
    } else if (result.mode === "text" && result.detectedFileType === ".gitignore") {
      existingContent = content;
    } else if (result.scannedFiles.length > 0) {
      fileNames = result.scannedFiles.map((f) => f.path);
    }

    return generateGitignoreSuggestion(existingContent, fileNames);
  }, [content, result, uploadedFiles]);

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

  const handleShare = useCallback(async () => {
    const shareData = { title: "PrePush", url: "https://prepush.vercel.app/" };

    try {
      if (typeof navigator.share === "function" && (navigator.canShare?.(shareData) ?? true)) {
        await navigator.share(shareData);
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }

    const copied = await copyToClipboard(shareData.url);
    showToast(copied ? "Tautan Disalin" : "Gagal menyalin tautan.");
  }, [copyToClipboard, showToast]);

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
            mode: "files";
            files: Array<{ path: string; content: string }>;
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
        trackPrePushEvent({ name: "scan_started", mode: payload.mode });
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

        const scanResult = data as ScanResult;
        setResult(scanResult);
        trackPrePushEvent({ name: "scan_completed", mode: payload.mode, status: scanResult.status });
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

    if (!GITHUB_REPO_URL_PREFIX.test(trimmed)) {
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

  const handleAddUploadedFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const filesArray = Array.from(fileList);
      if (filesArray.length === 0) return;

      // Reject >100 KB per single file early before reading huge binary blobs
      const oversized = filesArray.find((f) => f.size > MAX_PAYLOAD_BYTES);
      if (oversized) {
        const kb = Math.round(oversized.size / 1024);
        setInlineError(
          `File "${oversized.name}" berukuran ${kb} KB (melebihi batas total 100 KB). Pilih file konfigurasi yang lebih kecil.`
        );
        return;
      }

      try {
        const incoming = await Promise.all(
          filesArray.map(async (file) => ({
            path:
              ("webkitRelativePath" in file && file.webkitRelativePath) ||
              file.name,
            content: await file.text(),
          }))
        );

        const validated = validateAndMergeUploadedFiles(uploadedFiles, incoming);
        if (!validated.ok) {
          setInlineError(validated.error ?? "File yang dipilih tidak valid.");
          return;
        }

        setUploadedFiles(validated.files);
        trackPrePushEvent({ name: "files_uploaded", count: filesArray.length });
        setInlineError(null);
        setError(null);
      } catch {
        setInlineError(
          "Gagal membaca salah satu file dari perangkat. Pastikan file dapat diakses dan berformat teks."
        );
      }
    },
    [uploadedFiles]
  );

  const handleRemoveUploadedFile = useCallback((path: string) => {
    setUploadedFiles((prev) => prev.filter((item) => item.path !== path));
    setInlineError(null);
  }, []);

  const handleClearUploadedFiles = useCallback(() => {
    setUploadedFiles([]);
    setInlineError(null);
  }, []);

  const handleScanFiles = useCallback(() => {
    if (uploadedFiles.length === 0) {
      setInlineError(
        "Belum ada file yang dipilih. Seret atau pilih 1–10 file konfigurasi terlebih dahulu."
      );
      return;
    }

    const hasNonEmpty = uploadedFiles.some((f) => f.content.trim().length > 0);
    if (!hasNonEmpty) {
      setInlineError(
        "Semua file yang dipilih masih kosong. Pastikan minimal ada 1 file konfigurasi yang berisi teks."
      );
      return;
    }

    void executeScan({
      mode: "files",
      files: uploadedFiles.map((f) => ({ path: f.path, content: f.content })),
    });
  }, [executeScan, uploadedFiles]);

  const handleReset = useCallback(() => {
    setContent("");
    setFileType("auto");
    setActivePresetId(null);
    setUploadedFiles([]);
    setResult(null);
    setError(null);
    setInlineError(null);
    setIsEditingResult(false);
    setPrCopied(false);
    setActiveGeneratorModal(null);
    setGeneratorCopied(false);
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

  const copyPrMarkdown = useCallback(async (showFailure: boolean) => {
    if (!prMarkdown) return;
    const ok = await copyToClipboard(prMarkdown);
    setPrCopied(ok);
    if (ok) {
      trackPrePushEvent({ name: "pr_note_copied" });
      showToast("Catatan PR (Markdown) disalin ke clipboard.");
    } else if (showFailure) {
      showToast("Gagal menyalin otomatis. Blok teks Markdown untuk menyalin manual.");
    }
  }, [copyToClipboard, prMarkdown, showToast]);

  const handleOpenPrModal = useCallback(async () => {
    setIsPrModalOpen(true);
    await copyPrMarkdown(false);
  }, [copyPrMarkdown]);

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

  const handleOpenGeneratorModal = useCallback((kind: GeneratorKind) => {
    setGeneratorCopied(false);
    setActiveGeneratorModal(kind);
  }, []);

  const generatorModalConfig = useMemo(() => {
    if (activeGeneratorModal === "env-example") {
      return {
        kind: "env-example" as const,
        title: "Pratinjau .env.example Aman",
        subtitle:
          "Semua nilai variabel diganti placeholder YOUR_<KEY> agar aman dibagikan ke tim dan di-commit ke Git.",
        content: envExampleData.content,
        fileName: ".env.example",
        badgeText: `${envExampleData.variableCount} Variabel Disensor`,
        badgeTone: "emerald" as const,
      };
    }

    return {
      kind: "gitignore" as const,
      title: "Saran Aturan .gitignore",
      subtitle: gitignoreData.isComplete
        ? "File .gitignore Anda sudah mencakup seluruh entri keamanan inti PrePush."
        : "Tambahkan entri berikut ke .gitignore agar file sensitif dan artifak lokal tidak ikut ter-push.",
      content: gitignoreData.content,
      fileName: ".gitignore",
      badgeText: gitignoreData.isComplete
        ? "Sudah Lengkap"
        : `+${gitignoreData.addedEntries.length} Entri Disarankan`,
      badgeTone: gitignoreData.isComplete ? ("emerald" as const) : ("blue" as const),
    };
  }, [activeGeneratorModal, envExampleData, gitignoreData]);

  const handleCopyGeneratorContent = useCallback(async () => {
    const ok = await copyToClipboard(generatorModalConfig.content);
    setGeneratorCopied(ok);
    showToast(
      ok
        ? `Isi ${generatorModalConfig.fileName} disalin ke clipboard.`
        : `Gagal menyalin otomatis. Blok teks ${generatorModalConfig.fileName} secara manual.`
    );
  }, [copyToClipboard, generatorModalConfig.content, generatorModalConfig.fileName, showToast]);

  const handleDownloadGeneratorContent = useCallback(() => {
    try {
      const blob = new Blob([generatorModalConfig.content], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = generatorModalConfig.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showToast(`File ${generatorModalConfig.fileName} berhasil diunduh.`);
    } catch {
      showToast(`Gagal mengunduh ${generatorModalConfig.fileName}. Gunakan tombol Salin.`);
    }
  }, [generatorModalConfig.content, generatorModalConfig.fileName, showToast]);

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
              uploadedFiles={uploadedFiles}
              onAddUploadedFiles={handleAddUploadedFiles}
              onRemoveUploadedFile={handleRemoveUploadedFile}
              onClearUploadedFiles={handleClearUploadedFiles}
              repoUrl={repoUrl}
              onRepoUrlChange={(val) => {
                setRepoUrl(val);
                setInlineError(null);
              }}
              onRepoUrlPaste={(text) => {
                if (GITHUB_REPO_URL_PREFIX.test(text.trim())) {
                  trackPrePushEvent({ name: "github_url_pasted" });
                }
              }}
              repoUrlInputRef={repoUrlInputRef}
              isScanning={isScanning}
              result={result}
              isEditingResult={isEditingResult}
              onToggleEditMode={setIsEditingResult}
              onScanText={handleScanText}
              onScanFiles={handleScanFiles}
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
              canGenerateEnvExample={envExampleData.enabled}
              envVariableCount={envExampleData.variableCount}
              gitignoreAddedCount={gitignoreData.addedEntries.length}
              onCopyPatch={handleCopyPatch}
              onOpenPrModal={handleOpenPrModal}
              onOpenEnvExampleModal={() => handleOpenGeneratorModal("env-example")}
              onOpenGitignoreModal={() => handleOpenGeneratorModal("gitignore")}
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
        <div className="mx-auto flex max-w-[1380px] flex-col gap-x-8 gap-y-2 px-4 py-4 text-xs text-slate-600 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <p className="max-w-md leading-relaxed">
            PrePush (MVP): pemindaian stateless, tanpa login, batas input 100 KB atau 10 file repo GitHub publik.
          </p>
          <div className="flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
            <div className="flex flex-wrap items-center gap-x-4 text-blue-700">
              <a
                href="https://github.com/yllnore/PrePush"
                target="_blank"
                rel="noopener noreferrer"
                className={FOOTER_ACTION_CLASS}
              >
                Beri Bintang di GitHub
              </a>
              <a
                href="https://github.com/yllnore/PrePush/issues/new"
                target="_blank"
                rel="noopener noreferrer"
                className={FOOTER_ACTION_CLASS}
              >
                Laporkan Bug / Usulkan Aturan
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 text-slate-700">
              <button type="button" onClick={handleShare} className={`${FOOTER_ACTION_CLASS} text-blue-700`}>
                Bagikan
              </button>
              <button type="button" onClick={() => setIsRulesModalOpen(true)} className={FOOTER_ACTION_CLASS}>
                Lihat {CORE_RULES.length} Aturan Inti
              </button>
              <a href="#top" className={FOOTER_ACTION_CLASS}>
                Kembali ke Atas
              </a>
            </div>
          </div>
        </div>
      </footer>

      <PrMarkdownModal
        isOpen={isPrModalOpen}
        markdown={prMarkdown}
        copied={prCopied}
        onCopy={() => copyPrMarkdown(true)}
        onClose={() => setIsPrModalOpen(false)}
      />

      <GeneratorModal
        isOpen={activeGeneratorModal !== null}
        kind={generatorModalConfig.kind}
        title={generatorModalConfig.title}
        subtitle={generatorModalConfig.subtitle}
        content={generatorModalConfig.content}
        fileName={generatorModalConfig.fileName}
        badgeText={generatorModalConfig.badgeText}
        badgeTone={generatorModalConfig.badgeTone}
        copied={generatorCopied}
        onCopy={handleCopyGeneratorContent}
        onDownload={handleDownloadGeneratorContent}
        onClose={() => setActiveGeneratorModal(null)}
      />

      <RulesReferenceModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
      />

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
