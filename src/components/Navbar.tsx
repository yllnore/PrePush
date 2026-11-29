"use client";

import Image from "next/image";
import { RepoBranchIcon } from "@/components/Icons";
import { CORE_RULES } from "@/lib/scanner/rules";

interface NavbarProps {
  onOpenRules: () => void;
  onJumpToGithubMode: () => void;
  onResetToHome: () => void;
}

export function Navbar({
  onOpenRules,
  onJumpToGithubMode,
  onResetToHome,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onResetToHome}
            className="flex min-h-[44px] items-center gap-2.5 rounded-lg pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            aria-label="PrePush, kembali ke awal workspace"
          >
            <Image
              src="/logo.svg"
              alt="Logo PrePush Push Gate"
              width={34}
              height={34}
              priority
              className="h-7 w-7 shrink-0 sm:h-[34px] sm:w-[34px]"
            />
            <span className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              PrePush
            </span>
          </button>

          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-slate-300 md:inline-block"
          />
          <span className="hidden truncate text-xs font-medium text-slate-600 md:inline-block">
            Repo &amp; Config Security Guard
          </span>
        </div>

        <nav
          aria-label="Navigasi utama PrePush"
          className="flex items-center gap-2 sm:gap-3"
        >
          <span
            title="Pemindaian berjalan stateless tanpa login dan tanpa penyimpanan database"
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600"
            />
            <span className="sm:hidden">Stateless</span>
            <span className="hidden sm:inline">100% Stateless, Tanpa Login</span>
          </span>

          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-xs font-semibold text-slate-700 ui-interactive hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:px-3 sm:text-sm"
          >
            <span className="sm:hidden">{CORE_RULES.length} Aturan</span>
            <span className="hidden sm:inline">{CORE_RULES.length} Aturan Inti</span>
          </button>

          <button
            type="button"
            onClick={onJumpToGithubMode}
            className="hidden min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3.5 text-sm font-semibold text-slate-800 ui-interactive hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 md:inline-flex"
          >
            <RepoBranchIcon className="h-4 w-4 text-slate-700" />
            <span>Pindai Repo</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
