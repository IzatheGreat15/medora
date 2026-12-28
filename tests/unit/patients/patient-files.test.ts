import { describe, expect, it } from "vitest";

import {
  MAX_FILE_BYTES,
  formatFileSize,
  sanitizeFileName,
  sniffFileType,
  validateAttachment,
} from "@/lib/patients/files";

describe("patient history file rules", () => {
  it.each([
    { name: "report.pdf", type: "application/pdf" },
    { name: "xray.png", type: "image/png" },
    { name: "photo.jpg", type: "image/jpeg" },
    { name: "photo.JPEG", type: "image/jpeg" },
    { name: "scan.webp", type: "image/webp" },
  ])("S10.1.6:T1 [OK] accepts $name ($type)", ({ name, type }) => {
    expect(validateAttachment({ name, type, size: 1024 })).toBeNull();
  });

  it.each([
    { variant: "empty file", file: { name: "a.pdf", type: "application/pdf", size: 0 }, message: "a.pdf is empty." },
    { variant: "over the size limit", file: { name: "big.pdf", type: "application/pdf", size: MAX_FILE_BYTES + 1 }, message: "big.pdf is larger than 4 MB." },
    { variant: "unsupported type", file: { name: "run.exe", type: "application/x-msdownload", size: 10 }, message: "run.exe must be a PDF, PNG, JPG or WEBP file." },
    { variant: "extension that does not match the type", file: { name: "scan.png", type: "application/pdf", size: 10 }, message: "scan.png must be a PDF, PNG, JPG or WEBP file." },
    { variant: "missing extension", file: { name: "scan", type: "image/png", size: 10 }, message: "scan must be a PDF, PNG, JPG or WEBP file." },
    { variant: "blank name", file: { name: "  ", type: "image/png", size: 10 }, message: "The file has no name." },
  ])("S10.1.6:T2 [NG] rejects a file that is $variant", ({ file, message }) => {
    expect(validateAttachment(file)).toBe(message);
  });

  it.each([
    { type: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31] },
    { type: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00] },
    { type: "image/jpeg", bytes: [0xff, 0xd8, 0xff, 0xe0] },
    { type: "image/webp", bytes: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50] },
  ])("S10.1.6:T3 [OK] detects $type from the file signature", ({ type, bytes }) => {
    expect(sniffFileType(new Uint8Array(bytes))).toBe(type);
  });

  it.each([
    { variant: "a Windows executable", bytes: [0x4d, 0x5a, 0x90, 0x00] },
    { variant: "plain text", bytes: [0x68, 0x65, 0x6c, 0x6c, 0x6f] },
    { variant: "an empty file", bytes: [] },
    { variant: "a RIFF file that is not WEBP", bytes: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45] },
  ])("S10.1.6:T4 [NG] does not recognize $variant", ({ bytes }) => {
    expect(sniffFileType(new Uint8Array(bytes))).toBeNull();
  });

  it("S10.1.6:T5 [OK] makes file names safe for storage paths", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("etcpasswd");
    expect(sanitizeFileName("Lab Result (final).pdf")).toBe("Lab-Result-final.pdf");
    expect(sanitizeFileName("../../secret.pdf")).not.toContain("/");
    expect(sanitizeFileName("...")).toBe("file");
    expect(sanitizeFileName("x".repeat(200) + ".pdf").length).toBeLessThanOrEqual(80);
  });

  it("S10.1.6:T6 [OK] formats file sizes for display", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});
