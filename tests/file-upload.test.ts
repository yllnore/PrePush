import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatFileSize,
  isBinaryContent,
  validateAndMergeUploadedFiles,
} from "../src/lib/scanner/file-upload";
import { MAX_GITHUB_FILES, MAX_PAYLOAD_BYTES } from "../src/lib/scanner/types";

describe("file-upload client validation", () => {
  it("formats byte and kilobyte sizes cleanly", () => {
    assert.equal(formatFileSize(512), "512 B");
    assert.equal(formatFileSize(2048), "2,0 KB");
  });

  it("detects binary content with NUL bytes or control characters", () => {
    assert.equal(isBinaryContent("NODE_ENV=production\nDEBUG=false\n"), false);
    assert.equal(isBinaryContent("PNG\u0000\u0001\u0002binary"), true);
    assert.equal(isBinaryContent("valid\ttext\r\nline2"), false);
  });

  it("rejects more than 10 staged files", () => {
    const elevenFiles = Array.from({ length: MAX_GITHUB_FILES + 1 }, (_, i) => ({
      path: `.env.part${i + 1}`,
      content: `KEY_${i}=value`,
    }));

    const result = validateAndMergeUploadedFiles([], elevenFiles);
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /Maksimal 10 file/);
  });

  it("rejects combined payload larger than 100 KB", () => {
    const bigContent = "A".repeat(MAX_PAYLOAD_BYTES + 100);
    const result = validateAndMergeUploadedFiles([], [
      { path: ".env", content: bigContent },
    ]);

    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /100 KB/);
  });

  it("rejects binary files and path traversal", () => {
    const binaryResult = validateAndMergeUploadedFiles([], [
      { path: "logo.png", content: "PNG\u0000data" },
    ]);
    assert.equal(binaryResult.ok, false);
    assert.match(binaryResult.error ?? "", /biner/i);

    const traversalResult = validateAndMergeUploadedFiles([], [
      { path: "../.env", content: "A=1" },
    ]);
    assert.equal(traversalResult.ok, false);
    assert.match(traversalResult.error ?? "", /tidak valid/i);
  });

  it("merges valid files incrementally without exceeding limits", () => {
    const first = validateAndMergeUploadedFiles([], [
      { path: ".env", content: "PORT=3000\n" },
    ]);
    assert.equal(first.ok, true);

    const second = validateAndMergeUploadedFiles(first.files, [
      { path: ".gitignore", content: ".env\nnode_modules/\n" },
    ]);
    assert.equal(second.ok, true);
    assert.equal(second.files.length, 2);
  });
});
