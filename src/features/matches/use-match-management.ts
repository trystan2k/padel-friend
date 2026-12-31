import { useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import {
  withdrawMatchRegistration,
  removeMatchRegistration,
  transferMatchEventOwnership,
  cancelMatchEvent,
  setMatchEventPlannedPairs
} from './match-management.functions';
import { MANAGEMENT_ERROR_COPY } from './match-management-error-copy';
import type { ManagementErrorCode } from './match-management-model';
import { refreshRoute } from '../../lib/refresh-route';

export function useMatchManagement(eventId: string) {
  const router = useRouter();
  const busy = useRef(false);
  const retry = useRef<{ intent: string; requestId: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<ManagementErrorCode | null>(null);
  function reject(code: ManagementErrorCode | 'version_conflict') {
    if (
      ['cancelled', 'result_protected', 'started', 'closed', 'forbidden', 'stale_attempt'].includes(
        code
      )
    )
      setUnavailable(code === 'version_conflict' ? 'unavailable' : code);
  }
  async function depart(attemptId: string, target?: { userId: string; reason: string }) {
    if (busy.current || unavailable) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFeedback('matches.management.offline');
      return false;
    }
    busy.current = true;
    setPending(true);
    setFeedback(null);
    const intent = JSON.stringify([eventId, attemptId, target?.userId, target?.reason.trim()]);
    const requestId =
      retry.current?.intent === intent ? retry.current.requestId : crypto.randomUUID();
    retry.current = { intent, requestId };
    try {
      const data = { event_id: eventId, attempt_id: attemptId, request_id: requestId };
      const result = target
        ? await removeMatchRegistration({
            data: { ...data, target_user_id: target.userId, reason: target.reason }
          })
        : await withdrawMatchRegistration({ data });
      if (result.status === 'ok') {
        retry.current = null;
        setFeedback(
          target ? 'matches.management.removedFeedback' : 'matches.management.withdrawnFeedback'
        );
        await refreshRoute(router).catch(() => undefined);
        return true;
      }
      setFeedback(MANAGEMENT_ERROR_COPY[result.code]);
      reject(result.code);
      // Definite domain rejection is a resolved intent; network failures retain
      // the original key so retry cannot duplicate an already committed command.
      if (result.code !== 'unavailable') retry.current = null;
      await refreshRoute(router).catch(() => undefined);
      return false;
    } catch {
      setFeedback('matches.management.errors.unavailable');
      // No answer: the command may have been stored.
      await refreshRoute(router).catch(() => undefined);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function manage(version: number, command: { targetUserId: string } | { reason: string }) {
    if (busy.current || unavailable) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFeedback('matches.management.offline');
      return false;
    }
    busy.current = true;
    setPending(true);
    setFeedback(null);
    const intent = JSON.stringify([eventId, version, command]);
    const requestId =
      retry.current?.intent === intent ? retry.current.requestId : crypto.randomUUID();
    retry.current = { intent, requestId };
    try {
      const data = { event_id: eventId, expected_version: version, request_id: requestId };
      const result =
        'targetUserId' in command
          ? await transferMatchEventOwnership({
              data: { ...data, target_user_id: command.targetUserId }
            })
          : await cancelMatchEvent({ data: { ...data, reason: command.reason } });
      if (result.status === 'ok') {
        retry.current = null;
        setFeedback(
          'targetUserId' in command
            ? 'matches.management.ownershipTransferred'
            : 'matches.management.cancelled'
        );
        await refreshRoute(router).catch(() => undefined);
        return true;
      }
      setFeedback(MANAGEMENT_ERROR_COPY[result.code]);
      reject(result.code);
      if (result.code !== 'unavailable') retry.current = null;
      // Keep version conflicts reviewable; terminal/authorization failures disable controls.
      await refreshRoute(router).catch(() => undefined);
      return false;
    } catch {
      setFeedback('matches.management.errors.unavailable');
      // No answer: the command may have been stored.
      await refreshRoute(router).catch(() => undefined);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  /**
   * Null teams clear the group. A stale or invalid group is not terminal: the refreshed players can
   * be paired again, so the controls stay usable.
   */
  async function setPairs(
    groupNumber: number,
    teams: { teamA: [string, string]; teamB: [string, string] } | null
  ): Promise<'ok' | ManagementErrorCode | 'offline'> {
    if (busy.current) return 'unavailable';
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline';
    busy.current = true;
    setPending(true);
    const intent = JSON.stringify([eventId, 'pairs', groupNumber, teams]);
    const requestId =
      retry.current?.intent === intent ? retry.current.requestId : crypto.randomUUID();
    retry.current = { intent, requestId };
    try {
      const result = await setMatchEventPlannedPairs({
        data: {
          event_id: eventId,
          group_number: groupNumber,
          team_a: teams?.teamA ?? null,
          team_b: teams?.teamB ?? null,
          request_id: requestId
        }
      });
      if (
        result.status !== 'conflict' &&
        !(result.status === 'error' && result.code === 'unavailable')
      )
        retry.current = null;
      await refreshRoute(router).catch(() => undefined);
      if (result.status === 'ok') return 'ok';
      return result.status === 'conflict' ? 'unavailable' : result.code;
    } catch {
      await refreshRoute(router).catch(() => undefined);
      return 'unavailable';
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { pending, feedback, unavailable, depart, manage, setPairs };
}
