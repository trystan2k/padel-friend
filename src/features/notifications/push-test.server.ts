import { emitDiagnostic, noteFailure } from '../../lib/diagnostics.server';
import type { AdminClient } from '../../lib/supabase/admin.server';
import { classifyPushResponse, pushPayload } from './push-delivery';
import type { readPushKeyring } from './push-keyring.server';
import type { PushTransport } from './push-transport.server';

export type TestPushResult = 'sent' | 'tooMany' | 'expired' | 'unavailable' | 'failed';

type Reservation =
  | { status: 'too_many' | 'expired' | 'unavailable' | 'not_found' }
  | {
      status: 'ready';
      subscription: {
        endpoint: string;
        p256dh: string;
        auth: string;
        locale: string;
        vapid_key_id: string;
      };
    };

// One push to one device of the caller. No notification row, so the unread count never changes.
// The endpoint and keys never reach a log or the browser.
export async function deliverTestPush({
  admin,
  userId,
  endpoint,
  keyring,
  transport,
  retire
}: {
  admin: AdminClient;
  userId: string;
  endpoint: string;
  keyring: NonNullable<ReturnType<typeof readPushKeyring>>;
  transport: PushTransport;
  /** Retires the device as the caller, after the push service reported it gone. */
  retire: () => Promise<unknown>;
}): Promise<TestPushResult> {
  const reserved = await admin.rpc('reserve_test_push', {
    p_user_id: userId,
    p_endpoint: endpoint,
    p_vapid_key_ids: [...keyring.keys.keys()]
  });
  if (reserved.error || !reserved.data) return 'failed';
  // Internal service RPC returns this shape, never untrusted browser input.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const reservation = reserved.data as unknown as Reservation;
  if (reservation.status === 'too_many') return 'tooMany';
  if (reservation.status === 'expired') return 'expired';
  if (reservation.status === 'unavailable') {
    // Push turned off or paused for this account, or a device this server cannot sign for.
    noteFailure(new Error('PUSH_RESERVATION_UNAVAILABLE'));
    return 'unavailable';
  }
  if (reservation.status !== 'ready') return 'failed';
  const { subscription } = reservation;
  const key = keyring.keys.get(subscription.vapid_key_id);
  if (!key) {
    noteFailure(new Error('PUSH_CONFIG_UNAVAILABLE'));
    return 'unavailable';
  }
  let httpStatus: number | undefined;
  try {
    // A random id: installed workers drop a payload without one.
    const payload = pushPayload(crypto.randomUUID(), 'matches', subscription.locale, {
      kind: 'test',
      test: true
    });
    httpStatus = (await transport(subscription, payload, key)).status;
  } catch {
    emitDiagnostic('push.failure', 'failure', { code: 'PUSH_FAILED' });
    return 'failed';
  }
  const outcome = classifyPushResponse(httpStatus);
  if (outcome === 'accepted') return 'sent';
  if (outcome === 'expired') {
    await retire();
    return 'expired';
  }
  // The push service refused our keys: without this the line would read as unreadable.
  if (outcome === 'unavailable') noteFailure(new Error('PUSH_CONFIG_UNAVAILABLE'));
  emitDiagnostic('push.failure', 'failure', {
    code: outcome === 'unavailable' ? 'PUSH_CONFIG_UNAVAILABLE' : 'PUSH_FAILED',
    status: httpStatus
  });
  return outcome === 'unavailable' ? 'unavailable' : 'failed';
}
