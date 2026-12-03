import type { ScanResult, Severity } from "./types";

// ── GitHub-Flavored Markdown PR Note Generator (US-07) ──

const STATUS_LABEL: Record<ScanResult["status"], string> = {
  hold: "Tahan Dulu",
  review: "Perlu Cek",
  safe: "Aman untuk Push",
};

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Kritis",
  warning: "Peringatan",
  info: "Info",
};

function escapeMarkdownCell(input: string): string {
  return input.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

export function generatePrMarkdown(result: ScanResult): string {
  const statusTitle = STATUS_LABEL[result.status];
  const lines: string[] = [
    `## PrePush Security Check: ${statusTitle}`,
    "",
    `- **Status:** ${statusTitle} (${result.counts.critical} Kritis, ${result.counts.warning} Peringatan, ${result.counts.info} Info)`,
    `- **Privasi:** ${result.redactedCount} nilai sensitif disensor lokal (\`***REDACTED***\`)`,
  ];

  if (result.mode === "github" && result.repoUrl) {
    lines.push(`- **Sumber:** ${result.repoUrl} (${result.scannedFiles.length} file diperiksa)`);
  } else if (result.mode === "files") {
    lines.push(`- **Sumber:** Upload Multi-File (${result.scannedFiles.length} file diperiksa)`);
  }

  lines.push("");

  if (result.findings.length === 0) {
    lines.push("Seluruh file konfigurasi yang diperiksa lolos aturan keamanan PrePush tanpa temuan.");
  } else {
    lines.push("| Tingkat | Aturan | Lokasi | Ringkasan |");
    lines.push("|---|---|---|---|");

    for (const finding of result.findings) {
      const cleanSnippet = finding.maskedSnippet.replace(/^\d+\s*\|\s*/, "");
      const summary = `${escapeMarkdownCell(finding.title)} (\`${escapeMarkdownCell(cleanSnippet)}\`)`;
      lines.push(
        `| ${SEVERITY_LABEL[finding.severity]} | \`${finding.ruleId}\` | \`${finding.fileName}:${finding.line}\` | ${summary} |`
      );
    }

    const actionable = result.findings.filter((f) => f.severity !== "info");
    if (actionable.length > 0) {
      lines.push("");
      lines.push("### Langkah Perbaikan Cepat");
      for (const item of actionable) {
        lines.push(`- [ ] ${item.quickFixStep} (\`${item.fileName}:${item.line}\`)`);
      }
    }
  }

  lines.push("", "> Diperiksa dengan [PrePush](https://prepush.vercel.app/) — cek secret & konfigurasi sebelum git push.");
  return lines.join("\n");
}
