import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { confirmUser, deleteTestUser, finishDeletion } from '../scripts/user-admin.mjs';
import { scalar } from './helpers/account-erasure-fixtures';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { caseRow, operator } from './helpers/privacy-request-fixtures';
import { signUpFixtureActor, sqlText } from './helpers/provisional-player-fixtures';
import { trustedClient } from './helpers/trusted-client';

const environment = localSupabaseEnv();
const target = { projectRef: 'local', environment: 'local' };

describe.skipIf(!environment.env)('user-admin script', { timeout: 300_000 }, () => {
  let email: string;
  let armedReference: string | undefined;

  const run = (address: string, confirmed: boolean) =>
    deleteTestUser({
      email: address,
      target,
      admin: trustedClient(),
      userClient: createClient(environment.env!.url, environment.env!.key, {
        auth: { persistSession: false }
      }),
      confirm: () => Promise.resolve(confirmed)
    });
  const usersWith = async (address: string) =>
    Number(await scalar('select count(*) from auth.users where email = ' + sqlText(address)));

  beforeAll(async () => {
    // Only a claimed account with a profile can request deletion.
    const actor = await signUpFixtureActor(environment.env!, 'delete-script', {
      displayName: 'Delete Script',
      level: 3
    });
    email = actor.email;
  });

  // An armed case left behind would be executed by another suite's processor sweep.
  afterAll(async () => {
    if (armedReference) await operator('refuse', armedReference);
  });

  it('confirms an unconfirmed email once', async () => {
    const address = 'unconfirmed-' + crypto.randomUUID() + '@example.test';
    const created = await trustedClient().auth.admin.createUser({
      email: address,
      email_confirm: false
    });
    const confirm = () => confirmUser({ email: address.toUpperCase(), admin: trustedClient() });
    try {
      expect(await confirm()).toEqual({ status: 'confirmed' });
      expect(await confirm()).toEqual({ status: 'already_confirmed' });
    } finally {
      await trustedClient().auth.admin.deleteUser(created.data.user!.id);
    }
  });

  it('deletes an account without a profile only after confirmation', async () => {
    const address = 'no-profile-' + crypto.randomUUID() + '@example.test';
    await trustedClient().auth.admin.createUser({ email: address, email_confirm: true });
    expect(await run(address, false)).toEqual({ status: 'aborted' });
    expect(await usersWith(address)).toBe(1);
    expect(await run(address, true)).toEqual({ status: 'removed' });
    expect(await usersWith(address)).toBe(0);
  });

  it('never creates an account for an unknown address', async () => {
    const unknown = 'nobody-' + crypto.randomUUID() + '@example.test';
    await expect(run(unknown, true)).rejects.toThrow('USER_NOT_FOUND');
    expect(await usersWith(unknown)).toBe(0);
  });

  it('withdraws the request when the operator does not confirm', async () => {
    const result = await run(email, false);
    expect(result.status).toBe('aborted');
    expect(await caseRow(result.reference!)).toMatchObject({ state: 'withdrawn' });
    expect(await usersWith(email)).toBe(1);
  });

  it('arms the erasure after confirmation and leaves an existing case alone', async () => {
    const result = await run(email.toUpperCase(), true);
    expect(result.status).toBe('armed');
    armedReference = result.reference;
    expect(await caseRow(result.reference!)).toMatchObject({ state: 'ready' });
    await expect(run(email, true)).rejects.toThrow('OPEN_CASE_EXISTS');
    expect(await caseRow(result.reference!)).toMatchObject({ state: 'ready' });
  });

  // Runs the real processor, loaded the way the command line loads it.
  it('finishes an armed erasure without the Worker cron', async () => {
    // Fail at once, not after the sweep's polling, when the arming test above did not run.
    expect(armedReference, 'no armed case from the previous test').toBeDefined();
    const outcome = await finishDeletion({
      reference: armedReference!,
      admin: trustedClient(),
      target,
      intervalMs: 5_000
    });
    expect(outcome.status).toBe('deleted');
    expect(await usersWith(email)).toBe(0);
    armedReference = undefined;
  });
});
