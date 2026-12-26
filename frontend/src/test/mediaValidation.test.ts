import { describe, expect, it } from 'vitest';
import {
  formatFileSize,
  sanitizeFilename,
  validateMediaFile,
  verifyMagicBytes,
} from '../lib/mediaValidation';

const LIMITS = {
  maxImageSizeBytes: 1024 * 1024,
  maxVideoSizeBytes: 5 * 1024 * 1024,
};

describe('Media file validation', () => {
  it('validates genuine PNG, JPEG, GIF, WebP, MP4, WebM magic bytes', () => {
    expect(
      verifyMagicBytes('image/png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe(true);
    expect(verifyMagicBytes('image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(
      verifyMagicBytes('image/gif', new TextEncoder().encode('GIF89a\x01\x00'))
    ).toBe(true);
    expect(
      verifyMagicBytes('image/webp', new TextEncoder().encode('RIFF\x24\x00\x00\x00WEBP'))
    ).toBe(true);
    expect(
      verifyMagicBytes('video/mp4', new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]))
    ).toBe(true);
    expect(verifyMagicBytes('video/webm', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBe(true);
  });

  it('blocks SVG, HTML, executables, and disguised files', async () => {
    const svg = new File(['<svg><script>alert(1)</script></svg>'], 'pic.svg', {
      type: 'image/svg+xml',
    });
    expect((await validateMediaFile(svg, LIMITS)).valid).toBe(false);

    const disguised = new File(['MZ\x90\x00not a real png'], 'fake.png', {
      type: 'image/png',
    });
    const res = await validateMediaFile(disguised, LIMITS);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/does not match/i);
  });

  it('accepts valid image within limits and rejects oversized files', async () => {
    const validPng = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])],
      'photo.png',
      { type: 'image/png' }
    );
    expect(await validateMediaFile(validPng, LIMITS)).toEqual({ valid: true, kind: 'image' });

    const bigBytes = new Uint8Array(LIMITS.maxImageSizeBytes + 10);
    bigBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const bigPng = new File([bigBytes], 'huge.png', { type: 'image/png' });
    const res = await validateMediaFile(bigPng, LIMITS);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/limit/i);
  });

  it('sanitizes filenames and formats sizes', () => {
    expect(sanitizeFilename('../../evil\r\nfile.png')).toBe('.._.._evil__file.png');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
