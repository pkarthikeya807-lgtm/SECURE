import { describe, expect, it, vi } from 'vitest';
import { decryptAttachment, encryptAttachment } from 'matrix-encrypt-attachment';
import type { MatrixClient } from 'matrix-js-sdk';
import { encryptAndUploadMedia } from '../lib/encryptedMedia';
import { readBlobAsArrayBuffer } from '../lib/mediaValidation';

describe('End-to-end encrypted media attachments', () => {
  it('encrypts before upload so server never receives plaintext or filename', async () => {
    // Valid minimal PNG header + secret message bytes
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...new TextEncoder().encode('TOP_SECRET_COUPLE_PHOTO_CONTENT'),
    ]);
    const file = new File([pngBytes], 'romantic-beach-secret.png', { type: 'image/png' });

    let capturedBlob: Blob | null = null;
    let capturedOpts: Record<string, unknown> | undefined;

    const mockClient = {
      uploadContent: vi.fn(async (data: Blob, opts?: Record<string, unknown>) => {
        capturedBlob = data;
        capturedOpts = opts;
        return { content_uri: 'mxc://chat.example.com/ciphertext123' };
      }),
    } as unknown as MatrixClient;

    const uploaded = await encryptAndUploadMedia(mockClient, file, {
      maxImageSizeBytes: 10 * 1024 * 1024,
      maxVideoSizeBytes: 50 * 1024 * 1024,
    });

    // Server must NOT see real filename or image MIME type
    expect(capturedOpts?.includeFilename).toBe(false);
    expect(capturedOpts?.type).toBe('application/octet-stream');
    expect(capturedOpts?.name).toBe('encrypted.bin');

    // Ciphertext must NOT contain plaintext bytes
    const ciphertextBuf = await readBlobAsArrayBuffer(capturedBlob!);
    const ciphertextText = new TextDecoder('latin1').decode(ciphertextBuf);
    expect(ciphertextText).not.toContain('TOP_SECRET_COUPLE_PHOTO_CONTENT');

    // Recipient decrypts using metadata inside E2EE room event
    const decrypted = await decryptAttachment(ciphertextBuf, uploaded.file);
    expect(new Uint8Array(decrypted)).toEqual(pngBytes);
  });

  it('rejects tampered ciphertext via SHA-256 integrity check', async () => {
    const plaintext = new TextEncoder().encode('Private video frame data').buffer;
    const { data, info } = await encryptAttachment(plaintext);

    // Flip one bit in the ciphertext
    const tampered = new Uint8Array(data.slice(0));
    tampered[0] ^= 0xff;

    await expect(decryptAttachment(tampered.buffer, info)).rejects.toThrow();
  });
});
