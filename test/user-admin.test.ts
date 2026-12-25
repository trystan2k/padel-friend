import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../scripts/user-admin.mjs';

// Argument guards only: both reject before any client is created.
const hosted = {
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role',
  PRIVACY_OPERATOR_ALLOWED_PROJECTS: 'abcdefghijklmnopqrst',
  PRIVACY_OPERATOR_PRODUCTION_EVIDENCE: 'evidence'
};

describe('users:admin arguments', () => {
  beforeEach(() => void vi.spyOn(console, 'log').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('rejects --run-sweep with confirm', async () => {
    expect(await main(['confirm', 'a@example.test', '--run-sweep'], {})).toBe(1);
  });

  it('refuses a sweep of a hosted project without the extra flag', async () => {
    await expect(
      main(['delete', 'a@example.test', '--allow-production', '--run-sweep'], hosted)
    ).rejects.toThrow('REMOTE_SWEEP_FLAG_REQUIRED');
  });

  it('accepts the extra flag', async () => {
    await expect(
      main(
        ['delete', 'a@example.test', '--allow-production', '--run-sweep', '--allow-remote-sweep'],
        hosted
      )
    ).rejects.toThrow('PUBLISHABLE_KEY_MISSING');
  });
});
