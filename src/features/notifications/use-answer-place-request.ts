import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decideMatchRegistration } from '../matches/match-registration.functions';
import { waitingFor } from '../matches/match-model';
import type { MatchRegistrationDecision } from '../matches/match-registration.validators';
import type { AttentionItem } from './use-notification-attention';

/** `outdated` answers were decided elsewhere or too late: the list is read again. */
type AnswerFailure = 'alreadyResolved' | 'closed' | 'full' | 'ineligible' | 'failed';

const FAILURES: Partial<Record<string, AnswerFailure>> = {
  already_resolved: 'alreadyResolved',
  closed: 'closed',
  full: 'full',
  requester_ineligible: 'ineligible'
};
const OUTDATED: ReadonlySet<AnswerFailure> = new Set(['alreadyResolved', 'closed']);

/**
 * Answers a place request from the list, one at a time and never optimistically: only the returned
 * outcome is announced.
 */
export function useAnswerPlaceRequest({
  onAnswered,
  onOutdated
}: {
  onAnswered: (item: AttentionItem) => Promise<void>;
  onOutdated: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; reason: AnswerFailure } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const running = useRef(false);

  const answer = async (item: AttentionItem, decision: MatchRegistrationDecision) => {
    const context = item.matchContext;
    const eventId = context?.match_event_id;
    const attemptId = context?.registration_attempt_id;
    if (running.current || !context || !eventId || !attemptId) return 'ignored' as const;
    running.current = true;
    setPendingId(item.id);
    setFailure(null);
    setAnnouncement('');
    let reason: AnswerFailure = 'failed';
    try {
      const result = await decideMatchRegistration({
        data: { event_id: eventId, attempt_id: attemptId, decision }
      });
      if (result.status !== 'error') {
        const name = context.requester_display_name;
        // Read with the list; approving a waiting player leaves `playing_count` unchanged.
        const { playing_count: playing, maximum_registrations: maximum } = context;
        const waiting =
          maximum !== undefined && waitingFor({ playing, maximum }) === 'group'
            ? 'filling'
            : 'reserve';
        const outcome =
          result.status === 'rejected'
            ? 'declined'
            : result.registration.participation === 'playing'
              ? 'playing'
              : result.registration.participation === 'reserve'
                ? waiting
                : 'approved';
        setAnnouncement(
          t(`notifications.answer.${outcome}`, {
            name: name ?? t('matches.results.unknownPlayer')
          })
        );
        await onAnswered(item);
        return 'answered' as const;
      }
      reason = FAILURES[result.code] ?? 'failed';
    } catch {
      // Falls through to the generic message; the request is kept.
    } finally {
      running.current = false;
      setPendingId(null);
    }
    setFailure({ id: item.id, reason });
    if (OUTDATED.has(reason)) await onOutdated();
    return OUTDATED.has(reason) ? ('outdated' as const) : ('failed' as const);
  };

  return {
    answer,
    pendingId,
    announcement,
    clearFailure: () => setFailure(null),
    failure: failure && {
      id: failure.id,
      message: t(`notifications.answer.${failure.reason}`),
      outdated: OUTDATED.has(failure.reason),
      canApprove: failure.reason === 'failed'
    }
  };
}
