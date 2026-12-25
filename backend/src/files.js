import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isValidBoardId } from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORAGE_DIR = path.resolve(__dirname, "../../storage");

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const ALLOWED_TYPES = {
  "image/png": { ext: "png", kind: "image" },
  "image/jpeg": { ext: "jpg", kind: "image" },
  "image/webp": { ext: "webp", kind: "image" },
  "image/gif": { ext: "gif", kind: "image" },
  "application/pdf": { ext: "pdf", kind: "pdf" },
  [DOCX_MIME]: { ext: "docx", kind: "docx" },
};

function getFilesRoot() {
  const base = process.env.STORAGE_DIR || DEFAULT_STORAGE_DIR;
  const dir = path.join(base, "files");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Inspect file magic bytes to verify true content type (never trust client MIME alone).
 */
export function detectFileTypeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", ...ALLOWED_TYPES["image/png"] };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ...ALLOWED_TYPES["image/jpeg"] };
  }

  // GIF: GIF87a or GIF89a
  const header6 = buffer.subarray(0, 6).toString("ascii");
  if (header6 === "GIF87a" || header6 === "GIF89a") {
    return { mimeType: "image/gif", ...ALLOWED_TYPES["image/gif"] };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", ...ALLOWED_TYPES["image/webp"] };
  }

  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mimeType: "application/pdf", ...ALLOWED_TYPES["application/pdf"] };
  }

  // DOCX: ZIP header (PK\x03\x04) containing Office Open XML Word markers
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04 &&
    buffer.includes(Buffer.from("word/document.xml", "ascii"))
  ) {
    return { mimeType: DOCX_MIME, ...ALLOWED_TYPES[DOCX_MIME] };
  }

  return null;
}

export function sanitizeFileName(rawName, fallbackExt) {
  const base = path.basename(String(rawName || `plik.${fallbackExt}`));
  const cleaned = base.replace(/[^\w.\-\s()ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, "_").trim();
  return (cleaned || `plik.${fallbackExt}`).slice(0, 120);
}

export function saveBoardFile({ boardId, buffer, originalName }) {
  if (!isValidBoardId(boardId)) {
    throw new Error("Invalid boardId");
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Empty file");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum size (10 MB)");
  }

  const detected = detectFileTypeFromBuffer(buffer);
  if (!detected) {
    throw new Error(
      "Nieobsługiwany format pliku (dozwolone: PNG, JPG, WebP, GIF, PDF, DOCX)."
    );
  }

  const fileId = crypto.randomUUID();
  const safeName = sanitizeFileName(originalName, detected.ext);
  const boardDir = path.join(getFilesRoot(), boardId);
  if (!fs.existsSync(boardDir)) {
    fs.mkdirSync(boardDir, { recursive: true });
  }

  const filePath = path.join(boardDir, `${fileId}.${detected.ext}`);
  const metaPath = path.join(boardDir, `${fileId}.meta.json`);
  const meta = {
    id: fileId,
    boardId,
    fileName: safeName,
    mimeType: detected.mimeType,
    kind: detected.kind,
    ext: detected.ext,
    sizeBytes: buffer.length,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(filePath, buffer);
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf8");
  return meta;
}

export function readBoardFile(boardId, fileId) {
  if (!isValidBoardId(boardId) || !isValidBoardId(fileId)) {
    return null;
  }

  const boardDir = path.join(getFilesRoot(), boardId);
  const metaPath = path.join(boardDir, `${fileId}.meta.json`);
  if (!fs.existsSync(metaPath)) return null;

  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    const filePath = path.join(boardDir, `${fileId}.${meta.ext}`);
    if (!fs.existsSync(filePath)) return null;
    return { meta, filePath };
  } catch {
    return null;
  }
}
