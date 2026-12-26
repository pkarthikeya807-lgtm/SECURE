import { describe, expect, it } from 'vitest';
import {
  getPartnerUserId,
  isAllowlistedUser,
  resolveMatrixUserId,
  validateRoomMembership,
  validateStrongPassword,
} from '../lib/accessControl';
import { isSecureEndpoint, loadAppConfig } from '../lib/config';

const ALLOWLIST = ['@alice:chat.example.com', '@bob:chat.example.com'];

describe('Two-user access control', () => {
  it('allows only the two configured identities (case-insensitive)', () => {
    expect(isAllowlistedUser('@alice:chat.example.com', ALLOWLIST)).toBe(true);
    expect(isAllowlistedUser('@BOB:chat.example.com', ALLOWLIST)).toBe(true);
    expect(isAllowlistedUser('@eve:chat.example.com', ALLOWLIST)).toBe(false);
    expect(isAllowlistedUser('@alice:other.server', ALLOWLIST)).toBe(false);
    expect(isAllowlistedUser('', ALLOWLIST)).toBe(false);
    expect(isAllowlistedUser(null, ALLOWLIST)).toBe(false);
  });

  it('refuses allowlists that do not contain exactly two users', () => {
    expect(isAllowlistedUser('@alice:chat.example.com', ['@alice:chat.example.com'])).toBe(false);
    expect(
      isAllowlistedUser('@alice:chat.example.com', [
        '@alice:chat.example.com',
        '@bob:chat.example.com',
        '@carol:chat.example.com',
      ])
    ).toBe(false);
  });

  it('resolves localpart or full Matrix ID safely', () => {
    expect(resolveMatrixUserId('alice', 'chat.example.com')).toBe('@alice:chat.example.com');
    expect(resolveMatrixUserId('@BOB:CHAT.EXAMPLE.COM', 'chat.example.com')).toBe(
      '@bob:chat.example.com'
    );
    expect(resolveMatrixUserId('   ', 'chat.example.com')).toBeNull();
    expect(resolveMatrixUserId('@bad id:server', 'chat.example.com')).toBeNull();
  });

  it('identifies partner accurately', () => {
    expect(getPartnerUserId('@alice:chat.example.com', ALLOWLIST)).toBe('@bob:chat.example.com');
    expect(getPartnerUserId('@bob:chat.example.com', ALLOWLIST)).toBe('@alice:chat.example.com');
  });

  it('flags unexpected room members immediately', () => {
    expect(validateRoomMembership(ALLOWLIST, ALLOWLIST)).toEqual({
      ok: true,
      unexpectedUsers: [],
    });
    expect(
      validateRoomMembership([...ALLOWLIST, '@intruder:chat.example.com'], ALLOWLIST)
    ).toEqual({
      ok: false,
      unexpectedUsers: ['@intruder:chat.example.com'],
    });
  });

  it('enforces strong unique passwords', () => {
    expect(validateStrongPassword('short').valid).toBe(false);
    expect(validateStrongPassword('onlylowercaseletters1!').valid).toBe(false);
    expect(validateStrongPassword('NoSymbolsHere12345').valid).toBe(false);
    expect(validateStrongPassword('Str0ng!Unique#Pass99').valid).toBe(true);
  });
});

describe('Config & HTTPS enforcement', () => {
  it('accepts HTTPS and localhost only', () => {
    expect(isSecureEndpoint('https://matrix.example.com')).toBe(true);
    expect(isSecureEndpoint('http://localhost:8008')).toBe(true);
    expect(isSecureEndpoint('http://127.0.0.1:8008')).toBe(true);
    expect(isSecureEndpoint('http://matrix.example.com')).toBe(false);
    expect(isSecureEndpoint('ftp://matrix.example.com')).toBe(false);
  });

  it('marks config invalid if insecure HTTP or duplicate users', () => {
    const insecure = loadAppConfig({
      VITE_MATRIX_HOMESERVER_URL: 'http://public.example.com',
      VITE_MATRIX_SERVER_NAME: 'public.example.com',
      VITE_ALLOWED_USER_IDS: '@a:public.example.com,@b:public.example.com',
    } as ImportMetaEnv);
    expect(insecure.isHttpsEnforced).toBe(false);
    expect(insecure.isConfigured).toBe(false);

    const dup = loadAppConfig({
      VITE_MATRIX_HOMESERVER_URL: 'https://matrix.example.com',
      VITE_MATRIX_SERVER_NAME: 'example.com',
      VITE_ALLOWED_USER_IDS: '@a:example.com,@a:example.com',
    } as ImportMetaEnv);
    expect(dup.isConfigured).toBe(false);

    const valid = loadAppConfig({
      VITE_MATRIX_HOMESERVER_URL: 'https://matrix.example.com/',
      VITE_MATRIX_SERVER_NAME: 'example.com',
      VITE_ALLOWED_USER_IDS: '@a:example.com,@b:example.com',
      VITE_ELEMENT_CALL_URL: 'https://call.example.com',
    } as ImportMetaEnv);
    expect(valid.isConfigured).toBe(true);
    expect(valid.homeserverUrl).toBe('https://matrix.example.com');
    expect(valid.elementCallUrl).toBe('https://call.example.com');
  });
});
