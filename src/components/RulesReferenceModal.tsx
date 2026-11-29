"use client";

import { useEffect, useRef } from "react";
import { CloseIcon } from "@/components/Icons";
import { CORE_RULES } from "@/lib/scanner/rules";

interface RulesReferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RulesReferenceModal({ isOpen, onClose }: RulesReferenceModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousActive = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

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
        aria-labelledby="rules-modal-title"
        className="ui-modal-panel flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="rules-modal-title" className="text-base font-bold text-slate-900 sm:text-lg">
              Daftar {CORE_RULES.length} Aturan Inti PrePush (MVP)
            </h2>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              Dijalankan secara deterministik di tahap pertama sebelum sensor lokal dan analisis AI.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar aturan"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 ui-interactive hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 sm:px-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CORE_RULES.map((rule) => {
              const isCritical = rule.severity === "critical";
              return (
                <div
                  key={rule.id}
                  className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                        {rule.id}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                          isCritical
                            ? "border-red-200 bg-red-50 text-red-800"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            isCritical ? "bg-red-600" : "bg-amber-600"
                          }`}
                        />
                        {isCritical ? "KRITIS" : "PERINGATAN"}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-slate-600">{rule.category}</span>
                  </div>
                  <p className="mt-2 break-words text-sm font-semibold text-slate-900">{rule.shortLabel}</p>
                  <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">{rule.description}</p>
                  <p className="mt-2 break-words font-mono text-[11px] text-slate-600">
                    Target: {rule.targetFiles}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-slate-600">
            Nilai placeholder seperti <code className="font-mono text-slate-800">your_api_key_here</code> otomatis dikenali sebagai Info agar tidak memicu peringatan palsu.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full shrink-0 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white ui-interactive hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:w-auto"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
