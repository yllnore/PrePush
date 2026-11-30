"use client";

import { useEffect, useRef } from "react";
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon } from "@/components/Icons";

export type GeneratorKind = "env-example" | "gitignore";

interface GeneratorModalProps {
  isOpen: boolean;
  kind: GeneratorKind;
  title: string;
  subtitle: string;
  content: string;
  fileName: string;
  badgeText: string;
  badgeTone: "emerald" | "blue" | "slate";
  copied: boolean;
  onCopy: () => void;
  onDownload: () => void;
  onClose: () => void;
}

const BADGE_STYLES: Record<GeneratorModalProps["badgeTone"], string> = {
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  blue: "border-blue-200 bg-blue-50 text-blue-800",
  slate: "border-slate-200 bg-slate-100 text-slate-700",
};

export function GeneratorModal({
  isOpen,
  title,
  subtitle,
  content,
  fileName,
  badgeText,
  badgeTone,
  copied,
  onCopy,
  onDownload,
  onClose,
}: GeneratorModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousActive = document.activeElement as HTMLElement | null;
    copyButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousActive?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="generator-modal-title"
        className="ui-modal-panel flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="generator-modal-title" className="text-base font-bold text-slate-900 sm:text-lg">
                {title}
              </h2>
              <span
                className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${BADGE_STYLES[badgeTone]}`}
              >
                {badgeText}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">{subtitle}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Tutup pratinjau ${fileName}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 ui-interactive hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2">
              <span className="font-mono text-xs font-medium text-slate-300">{fileName}</span>
              <span className="font-mono text-[11px] text-emerald-300">Aman untuk Git</span>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-100 sm:text-[13px]">
              <code>{content || "# Tidak ada entri untuk ditampilkan"}</code>
            </pre>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-h-[28px] items-center">
            {copied ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                <CheckIcon className="h-3.5 w-3.5" />
                {fileName} disalin ke Clipboard
              </span>
            ) : (
              <span className="text-xs text-slate-600">
                Dibuat lokal di browser tanpa menyimpan data ke server.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold text-slate-800 ui-interactive hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold text-slate-900 ui-press hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              <DownloadIcon className="h-4 w-4 text-slate-700" />
              <span>Unduh {fileName}</span>
            </button>
            <button
              ref={copyButtonRef}
              type="button"
              onClick={onCopy}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white ui-press hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
              <span>{copied ? "Tersalin" : "Salin"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
