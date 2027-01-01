import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { placeAnswerErrorKey } from '../matches/match-registration-error-copy';
import type { MatchRegistrationErrorCode } from '../matches/match-registration-model';
import { decideMatchRegistration } from '../matches/match-registration.functions';
import type { MatchRegistrationDecision } from '../matches/match-registration.validators';
import { answerOutcome } from '../matches/place-request-rules';
import type { AttentionItem } from './use-notification-attention';

/** These answers were decided elsewhere or too late: the list is read again. */
const OUTDATED: ReadonlySet<MatchRegistrationErrorCode> = new Set([
  'already_resolved',
  'closed',
  'not_found'
]);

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
  const [failure, setFailure] = useState<{
    id: string;
    code: MatchRegistrationErrorCode | undefined;
  } | null>(null);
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
    let code: MatchRegistrationErrorCode | undefined;
    try {
      const result = await decideMatchRegistration({
        data: { event_id: eventId, attempt_id: attemptId, decision }
      });
      if (result.status !== 'error') {
        const name = context.requester_display_name;
        // Read with the list; approving a waiting player leaves `playing_count` unchanged.
        const { playing_count: playing, maximum_registrations: maximum } = context;
        const outcome =
          result.status === 'rejected'
            ? ({ kind: 'declined' } as const)
            : answerOutcome(
                { outcome: 'accepted', participation: result.registration.participation },
                // Without the limit nothing says a group can still form.
                {
                  playing_count: playing,
                  maximum_registrations: maximum === undefined ? 0 : maximum
                }
              );
        const key =
          outcome.kind === 'in_group'
            ? outcome.filling
              ? 'filling'
              : 'playing'
            : outcome.kind === 'reserve' || outcome.kind === 'declined'
              ? outcome.kind
              : 'approved';
        setAnnouncement(
          t(`notifications.answer.${key}`, {
            name: name ?? t('matches.results.unknownPlayer')
          })
        );
        await onAnswered(item);
        return 'answered' as const;
      }
      code = result.code;
    } catch {
      // Falls through to the generic message; the request is kept.
    } finally {
      running.current = false;
      setPendingId(null);
    }
    setFailure({ id: item.id, code });
    const outdated = code !== undefined && OUTDATED.has(code);
    if (outdated) await onOutdated();
    return outdated ? ('outdated' as const) : ('failed' as const);
  };

  return {
    answer,
    pendingId,
    announcement,
    clearFailure: () => setFailure(null),
    failure: failure && {
      id: failure.id,
      message: t(placeAnswerErrorKey(failure.code)),
      outdated: failure.code !== undefined && OUTDATED.has(failure.code),
      // Only a failure that says nothing about the request can be tried again.
      canApprove: placeAnswerErrorKey(failure.code).endsWith('.failed')
    }
  };
}
