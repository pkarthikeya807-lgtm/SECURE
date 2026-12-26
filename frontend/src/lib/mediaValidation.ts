/**
 * Strict file validation before encrypting and uploading media attachments.
 * Verifies:
 *   1. File MIME type is on the explicit image/video allowlist (blocks SVG/HTML/JS/exes).
 *   2. Leading magic bytes actually match the declared file type.
 *   3. File size is within configured per-category limits.
 * Also optionally strips EXIF/location metadata from static images via canvas.
 */

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export type MediaKind = 'image' | 'video';

export interface MediaValidationResult {
  valid: boolean;
  kind?: MediaKind;
  error?: string;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, idx) => bytes[offset + idx] === byte);
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

export function verifyMagicBytes(mimeType: string, header: Uint8Array): boolean {
  switch (mimeType) {
    case 'image/jpeg':
      return startsWith(header, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(header, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/gif':
      return asciiAt(header, 0, 6) === 'GIF87a' || asciiAt(header, 0, 6) === 'GIF89a';
    case 'image/webp':
      return asciiAt(header, 0, 4) === 'RIFF' && asciiAt(header, 8, 4) === 'WEBP';
    case 'video/webm':
      return startsWith(header, [0x1a, 0x45, 0xdf, 0xa3]);
    case 'video/mp4':
    case 'video/quicktime':
      // ISO Base Media File Format: 'ftyp' box at byte offset 4
      return asciiAt(header, 4, 4) === 'ftyp';
    default:
      return false;
  }
}

export function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file data.'));
    reader.readAsArrayBuffer(blob);
  });
}

async function readHeaderBytes(file: File, length = 16): Promise<Uint8Array> {
  const buf = await readBlobAsArrayBuffer(file.slice(0, length));
  return new Uint8Array(buf);
}

export async function validateMediaFile(
  file: File,
  limits: { maxImageSizeBytes: number; maxVideoSizeBytes: number }
): Promise<MediaValidationResult> {
  const mime = file.type.toLowerCase();
  const isImage = ALLOWED_IMAGE_TYPES.has(mime);
  const isVideo = ALLOWED_VIDEO_TYPES.has(mime);

  if (!isImage && !isVideo) {
    return {
      valid: false,
      error:
        'Unsupported file type. Allowed: JPEG, PNG, WebP, GIF images and MP4, WebM, MOV videos.',
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'File is empty.' };
  }

  const maxSize = isImage ? limits.maxImageSizeBytes : limits.maxVideoSizeBytes;
  if (file.size > maxSize) {
    const maxMb = Math.round(maxSize / (1024 * 1024));
    return {
      valid: false,
      error: `File exceeds the ${maxMb} MB limit for ${isImage ? 'images' : 'videos'}.`,
    };
  }

  const header = await readHeaderBytes(file, 16);
  if (!verifyMagicBytes(mime, header)) {
    return {
      valid: false,
      error: 'File content does not match its declared type. Upload blocked for safety.',
    };
  }

  return { valid: true, kind: isImage ? 'image' : 'video' };
}

/**
 * Re-encodes static JPEG/PNG/WebP images via offscreen canvas to strip EXIF
 * GPS coordinates, camera model, and timestamps before encryption.
 * Preserves GIFs untouched so animations still play.
 */
export async function stripImageMetadata(
  file: File
): Promise<{ buffer: ArrayBuffer; width?: number; height?: number; mimeType: string }> {
  const mime = file.type.toLowerCase();
  if (mime === 'image/gif' || typeof createImageBitmap !== 'function') {
    return { buffer: await readBlobAsArrayBuffer(file), mimeType: mime };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { buffer: await readBlobAsArrayBuffer(file), mimeType: mime };
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const quality = mime === 'image/jpeg' || mime === 'image/webp' ? 0.92 : undefined;
    const cleanBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mime, quality)
    );
    if (!cleanBlob) {
      return {
        buffer: await readBlobAsArrayBuffer(file),
        width: canvas.width,
        height: canvas.height,
        mimeType: mime,
      };
    }
    return {
      buffer: await readBlobAsArrayBuffer(cleanBlob),
      width: canvas.width,
      height: canvas.height,
      mimeType: mime,
    };
  } catch {
    return { buffer: await readBlobAsArrayBuffer(file), mimeType: mime };
  }
}

export function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[\r\n\t\0\\/]/g, '_').trim();
  return cleaned.slice(0, 120) || 'attachment';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
