/**
 * Rules for files attached to patient history entries. Shared by the browser
 * (early feedback) and the Server Actions (the actual enforcement).
 *
 * The 4 MB limit keeps one upload request under the ~4.5 MB request body limit
 * of serverless hosting, so files are uploaded one request at a time.
 */

export const PATIENT_FILES_BUCKET = "patient-files";
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_FILES_PER_ENTRY = 5;

export const ALLOWED_FILE_TYPES: Readonly<Record<string, readonly string[]>> = {
  "application/pdf": ["pdf"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
};

export const FILE_INPUT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp";

export const ALLOWED_FILE_LABEL = "PDF, PNG, JPG or WEBP";

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/** Returns an error message, or null when the file may be attached. */
export function validateAttachment(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  if (!file.name.trim()) return "The file has no name.";

  if (file.size <= 0) return `${file.name} is empty.`;

  if (file.size > MAX_FILE_BYTES) {
    return `${file.name} is larger than ${MAX_FILE_BYTES / (1024 * 1024)} MB.`;
  }

  const allowedExtensions = ALLOWED_FILE_TYPES[file.type];
  if (!allowedExtensions || !allowedExtensions.includes(extensionOf(file.name))) {
    return `${file.name} must be a ${ALLOWED_FILE_LABEL} file.`;
  }

  return null;
}

/**
 * Detects the real type from the first bytes, so a renamed or spoofed file
 * (for example an executable named `scan.pdf`) is rejected on the server.
 */
export function sniffFileType(bytes: Uint8Array): string | null {
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((value, index) => bytes[offset + index] === value);

  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }

  return null;
}

/** Makes a file name safe for use inside a storage object path. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.\-]+/, "")
    .slice(-80);

  return cleaned || "file";
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
