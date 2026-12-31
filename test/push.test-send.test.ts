import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';

const mocks = vi.hoisted(() => ({
  admin: vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: unknown }>>(),
  client: vi.fn<(...args: unknown[]) => Promise<{ data: unknown; error: null }>>(),
  keyring: vi.fn<() => unknown>(),
  transport: vi.fn<(...args: unknown[]) => Promise<{ status: number; retryAfter: null }>>()
}));
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (value: unknown) => value;
    const builder = {
      validator: (fn: (value: unknown) => unknown) => {
        validate = fn;
        return builder;
      },
      handler:
        (fn: (ctx: { data: unknown }) => unknown) =>
        async (options: { data?: unknown } = {}) =>
          fn({ data: validate(options.data) })
    };
    return builder;
  }
}));
vi.mock('../src/features/auth/auth.server', () => ({
  requireAuthenticatedClient: async () => ({ client: { rpc: mocks.client }, userId: 'user-1' })
}));
vi.mock('../src/lib/supabase/admin.server', () => ({
  getAdminClient: () => ({ rpc: mocks.admin })
}));
vi.mock('../src/features/notifications/push-keyring.server', () => ({
  readPushKeyring: mocks.keyring
}));
vi.mock('../src/features/notifications/push-transport.server', () => ({
  createPushTransport: () => mocks.transport
}));
import { sendMyTestPush } from '../src/features/notifications/push.functions';
import { observed } from './helpers/observed';

const endpoint = 'https://fcm.googleapis.com/fcm/send/private-device';
const key = { publicKey: 'public', privateKey: 'private', subject: 'mailto:test@example.test' };
const subscription = {
  endpoint,
  p256dh: 'p256dh',
  auth: 'secret',
  locale: 'es',
  vapid_key_id: 'key-1'
};
const reserved = (data: unknown) => mocks.admin.mockResolvedValue({ data, error: null });
const send = () => sendMyTestPush({ data: { endpoint } });
const logs: string[] = [];

beforeEach(() => {
  logs.length = 0;
  for (const method of ['log', 'info', 'warn', 'error'] as const)
    vi.spyOn(console, method).mockImplementation((...args) => void logs.push(JSON.stringify(args)));
  mocks.admin.mockReset();
  mocks.client.mockReset().mockResolvedValue({ data: true, error: null });
  mocks.keyring.mockReset().mockReturnValue({ keys: new Map([['key-1', key]]), revoked: [] });
  mocks.transport.mockReset().mockResolvedValue({ status: 201, retryAfter: null });
  reserved({ status: 'ready', subscription });
});
afterEach(() => {
  vi.restoreAllMocks();
  // No log line ever names a device or its keys.
  if (/private-device|p256dh|secret/.test(logs.join())) throw new Error('device data was logged');
});

describe('test push', () => {
  it('sends one generic, localized push to the reserved device of the caller', async () => {
    await expect(send()).resolves.toEqual({ result: 'sent' });
    expect(mocks.admin).toHaveBeenCalledExactlyOnceWith('reserve_test_push', {
      p_user_id: 'user-1',
      p_endpoint: endpoint,
      p_vapid_key_ids: ['key-1']
    });
    expect(mocks.transport).toHaveBeenCalledTimes(1);
    const [device, payload, used] = mocks.transport.mock.calls[0]!;
    expect(device).toEqual(subscription);
    expect(used).toBe(key);
    const body = JSON.parse(String(payload));
    expect(body).toEqual({
      version: 1,
      notificationId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      category: 'matches',
      title: es.push.titles.test,
      body: es.push.message.matches.body,
      test: true
    });
    expect(body.title).not.toBe(en.push.titles.test);
    expect(mocks.client).not.toHaveBeenCalled();
  });

  it.each([
    ['too_many', 'tooMany'],
    ['expired', 'expired'],
    ['unavailable', 'unavailable'],
    ['not_found', 'failed']
  ])('sends nothing when the reservation says %s', async (status, result) => {
    reserved({ status });
    await expect(send()).resolves.toEqual({ result });
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it.each([404, 410])('retires the device as the caller on HTTP %s', async (status) => {
    mocks.transport.mockResolvedValue({ status, retryAfter: null });
    await expect(send()).resolves.toEqual({ result: 'expired' });
    expect(mocks.client).toHaveBeenCalledExactlyOnceWith('retire_my_push_subscription', {
      p_endpoint: endpoint,
      p_reason: 'expired'
    });
  });

  it.each([
    [401, 'unavailable'],
    [403, 'unavailable'],
    [429, 'failed'],
    [500, 'failed']
  ])('reports HTTP %s without retiring', async (status, result) => {
    mocks.transport.mockResolvedValue({ status, retryAfter: null });
    await expect(send()).resolves.toEqual({ result });
    expect(mocks.client).not.toHaveBeenCalled();
    expect(logs.join()).toContain('push.failure');
  });

  it.each([401, 403])('logs a push service %i as a configuration problem', async (status) => {
    mocks.transport.mockResolvedValue({ status, retryAfter: null });
    const { value, lines } = await observed(send);
    expect(value).toEqual({ result: 'unavailable' });
    expect(lines).toMatchObject([
      { event: 'push.failure', failure: 'PUSH_CONFIG_UNAVAILABLE', status }
    ]);
  });

  it('reports a thrown send or database failure', async () => {
    mocks.transport.mockRejectedValue(new Error(endpoint));
    await expect(send()).resolves.toEqual({ result: 'failed' });
    mocks.admin.mockResolvedValue({ data: null, error: { message: endpoint } });
    await expect(send()).resolves.toEqual({ result: 'failed' });
    mocks.admin.mockRejectedValue(new Error(endpoint));
    await expect(send()).resolves.toEqual({ result: 'failed' });
  });

  it('is unavailable without keys, and does not use up the limit', async () => {
    mocks.keyring.mockReturnValue(null);
    await expect(send()).resolves.toEqual({ result: 'unavailable' });
    mocks.keyring.mockImplementation(() => {
      throw new Error('PUSH_CONFIG_UNAVAILABLE');
    });
    await expect(send()).resolves.toEqual({ result: 'unavailable' });
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('is unavailable for a device enrolled with a key the server no longer has', async () => {
    reserved({ status: 'ready', subscription: { ...subscription, vapid_key_id: 'old' } });
    await expect(send()).resolves.toEqual({ result: 'unavailable' });
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it('rejects anything but one endpoint', async () => {
    await expect(sendMyTestPush({ data: { endpoint: 'http://nope' } })).rejects.toThrow(
      'INVALID_PUSH_INPUT'
    );
    await expect(sendMyTestPush({ data: { endpoint, ...{ userId: 'other' } } })).rejects.toThrow(
      'INVALID_PUSH_INPUT'
    );
    expect(mocks.admin).not.toHaveBeenCalled();
  });
});
