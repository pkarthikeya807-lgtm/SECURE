/**
 * End-to-end encrypted Matrix media upload & authenticated download.
 *
 * Uses Matrix.org's maintained `matrix-encrypt-attachment` (Web Crypto API,
 * AES-256-CTR with SHA-256 ciphertext integrity verification) per the Matrix
 * Client-Server Specification (`m.encrypted_file`).
 *
 * Zero plaintext media or original filenames are sent to the homeserver:
 *   - Plaintext bytes are encrypted locally BEFORE leaving the browser.
 *   - Uploaded with MIME type `application/octet-stream` and `includeFilename: false`.
 *   - Metadata (key, iv, sha256, real filename, real MIME type) travels ONLY
 *     inside the E2EE Megolm room event.
 *   - Downloads hit the authenticated media endpoint with Bearer token and
 *     verify SHA-256 integrity before decryption.
 */

import { decryptAttachment, encryptAttachment, type IEncryptedFile } from 'matrix-encrypt-attachment';
import type { MatrixClient } from 'matrix-js-sdk';
import {
  readBlobAsArrayBuffer,
  sanitizeFilename,
  stripImageMetadata,
  validateMediaFile,
  type MediaKind,
} from './mediaValidation';

export interface MatrixEncryptedFileInfo extends IEncryptedFile {
  url: string;
  mimetype?: string;
}

export interface UploadProgressCallback {
  (progress: { loaded: number; total: number; percent: number }): void;
}

export interface EncryptedUploadResult {
  msgtype: 'm.image' | 'm.video';
  kind: MediaKind;
  body: string;
  info: {
    mimetype: string;
    size: number;
    w?: number;
    h?: number;
  };
  file: MatrixEncryptedFileInfo;
}

/**
 * Encrypts a validated media file in-browser and uploads only ciphertext to Synapse.
 */
export async function encryptAndUploadMedia(
  client: MatrixClient,
  file: File,
  limits: { maxImageSizeBytes: number; maxVideoSizeBytes: number },
  onProgress?: UploadProgressCallback
): Promise<EncryptedUploadResult> {
  const validation = await validateMediaFile(file, limits);
  if (!validation.valid || !validation.kind) {
    throw new Error(validation.error ?? 'Invalid media file.');
  }

  let plaintextBuffer: ArrayBuffer;
  let mimeType = file.type.toLowerCase();
  let width: number | undefined;
  let height: number | undefined;

  if (validation.kind === 'image') {
    const stripped = await stripImageMetadata(file);
    plaintextBuffer = stripped.buffer;
    mimeType = stripped.mimeType;
    width = stripped.width;
    height = stripped.height;
  } else {
    plaintextBuffer = await readBlobAsArrayBuffer(file);
  }

  const encrypted = await encryptAttachment(plaintextBuffer);

  // Upload ciphertext with generic content type and NO original filename
  const uploadResult = await client.uploadContent(
    new Blob([encrypted.data], { type: 'application/octet-stream' }),
    {
      type: 'application/octet-stream',
      name: 'encrypted.bin',
      includeFilename: false,
      progressHandler: onProgress
        ? (progress: { loaded: number; total: number }) => {
            const total = progress.total || encrypted.data.byteLength;
            const percent = Math.min(100, Math.round((progress.loaded / Math.max(total, 1)) * 100));
            onProgress({ loaded: progress.loaded, total, percent });
          }
        : undefined,
    }
  );

  const safeName = sanitizeFilename(file.name);
  return {
    msgtype: validation.kind === 'image' ? 'm.image' : 'm.video',
    kind: validation.kind,
    body: safeName,
    info: {
      mimetype: mimeType,
      size: plaintextBuffer.byteLength,
      ...(width ? { w: width } : {}),
      ...(height ? { h: height } : {}),
    },
    file: {
      ...encrypted.info,
      url: uploadResult.content_uri,
      mimetype: mimeType,
    },
  };
}

/**
 * Fetches encrypted ciphertext via authenticated Matrix media endpoint, verifies
 * SHA-256 integrity, and decrypts in-memory using Web Crypto.
 * Caller MUST call URL.revokeObjectURL() on the returned URL when done!
 */
export async function downloadAndDecryptMedia(
  client: MatrixClient,
  encryptedFile: MatrixEncryptedFileInfo,
  fallbackMimeType: string
): Promise<{ objectUrl: string; mimeType: string; size: number }> {
  const mxc = encryptedFile.url;
  if (!mxc || !mxc.startsWith('mxc://')) {
    throw new Error('Invalid encrypted media URI.');
  }

  const httpUrl = client.mxcUrlToHttp(
    mxc,
    undefined,
    undefined,
    undefined,
    false,
    true,
    true // Use authenticated media endpoint (Matrix v1.11+)
  );

  if (!httpUrl) {
    throw new Error('Could not resolve media URL.');
  }

  const accessToken = client.getAccessToken();
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(httpUrl, {
    method: 'GET',
    headers,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });

  if (!response.ok) {
    throw new Error(`Media download failed (HTTP ${response.status}).`);
  }

  const ciphertextBuffer = await response.arrayBuffer();
  // `decryptAttachment` verifies SHA-256 digest and throws if tampered!
  const plaintextBuffer = await decryptAttachment(ciphertextBuffer, encryptedFile);

  const safeMime =
    (encryptedFile.mimetype || fallbackMimeType || 'application/octet-stream').toLowerCase();
  const blob = new Blob([plaintextBuffer], { type: safeMime });
  const objectUrl = URL.createObjectURL(blob);

  return {
    objectUrl,
    mimeType: safeMime,
    size: plaintextBuffer.byteLength,
  };
}
