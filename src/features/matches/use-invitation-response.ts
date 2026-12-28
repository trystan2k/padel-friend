import { useRef, useState } from 'react';
import { useUpdateGuard } from '../pwa/update-guard';
import { respondMatchEventInvitation } from './match-invitation.functions';
import type { InvitationErrorCode, InvitationResult } from './match-invitation-model';

/** Answers after which the invitation is no longer the caller's to answer. */
const SETTLED: ReadonlySet<InvitationErrorCode> = new Set([
  'expired',
  'already_resolved',
  'not_found',
  'event_not_found',
  'closed',
  'started',
  'cancelled',
  'result_protected',
  'forbidden',
  'duplicate',
  'pending_duplicate'
]);

export const isSettledError = (code: InvitationErrorCode) => SETTLED.has(code);

/**
 * One invitation answer at a time, shared by Match detail and My matches. `settle` runs while the
 * answer still counts as saving; `reached` is false when the server gave no answer.
 */
export function useInvitationResponse() {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  useUpdateGuard(busy || unconfirmed);

  async function respond(
    input: { event_id: string; invitation_id: string; response: 'accept' | 'decline' },
    settle: (result: InvitationResult, reached: boolean) => Promise<void> | void
  ): Promise<'offline' | 'busy' | 'done'> {
    if (saving.current) return 'busy';
    if (!navigator.onLine) return 'offline';
    saving.current = true;
    setBusy(true);
    let result: InvitationResult;
    let reached = true;
    try {
      result = await respondMatchEventInvitation({ data: input });
    } catch {
      result = { status: 'error', code: 'unavailable' };
      reached = false;
    }
    setUnconfirmed(result.status === 'error' && result.code === 'unavailable');
    try {
      await settle(result, reached);
    } finally {
      saving.current = false;
      setBusy(false);
    }
    return 'done';
  }

  return { busy, respond };
}
