import { track } from "@vercel/analytics";
import { MAX_GITHUB_FILES, type DecisionStatus, type ScanResult } from "@/lib/scanner/types";

type ScanMode = ScanResult["mode"];

type AnalyticsEvent =
  | { name: "scan_started"; mode: ScanMode }
  | { name: "scan_completed"; mode: ScanMode; status: DecisionStatus }
  | { name: "files_uploaded"; count: number }
  | { name: "pr_note_copied" }
  | { name: "github_url_pasted" };

function isScanMode(mode: ScanMode) {
  return mode === "text" || mode === "files" || mode === "github";
}

export function trackPrePushEvent(event: AnalyticsEvent): void {
  if (typeof window === "undefined" || process.env.NODE_ENV === "test") return;

  // Build fresh properties so extra fields can never reach the SDK.
  try {
    switch (event.name) {
      case "scan_started":
        if (isScanMode(event.mode)) {
          track(event.name, { mode: event.mode });
        }
        break;
      case "scan_completed":
        if (
          isScanMode(event.mode) &&
          (event.status === "hold" || event.status === "review" || event.status === "safe")
        ) {
          track(event.name, { mode: event.mode, status: event.status });
        }
        break;
      case "files_uploaded":
        if (Number.isInteger(event.count) && event.count >= 1 && event.count <= MAX_GITHUB_FILES) {
          track(event.name, { count: event.count });
        }
        break;
      case "pr_note_copied":
      case "github_url_pasted":
        track(event.name);
        break;
    }
  } catch {
    // Analytics failures must not interrupt the workbench.
  }
}
