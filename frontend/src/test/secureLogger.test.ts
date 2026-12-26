import { describe, expect, it, vi } from 'vitest';
import { secureLogger } from '../lib/secureLogger';

describe('Secure logger redaction', () => {
  it('redacts tokens, passwords, keys, and message contents', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    secureLogger.error('Request failed', {
      accessToken: 'syt_super_secret_token_12345',
      password: 'MyPrivatePassword!99',
      body: 'Private love letter',
      safe: 'status-500',
      detail: 'Authorization: Bearer syt_another_token',
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(spy.mock.calls[0]);
    expect(logged).not.toContain('syt_super_secret_token_12345');
    expect(logged).not.toContain('MyPrivatePassword!99');
    expect(logged).not.toContain('Private love letter');
    expect(logged).not.toContain('syt_another_token');
    expect(logged).toContain('status-500');
    spy.mockRestore();
  });
});
