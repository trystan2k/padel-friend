import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { controlStyles } from '../../components/ui/control.styles';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { refreshRoute } from '../../lib/refresh-route';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import {
  MATCH_INVITATION_ERROR_COPY,
  type InvitationResult,
  type MatchInvitation,
  type MatchInvitationStatus
} from './match-invitation-model';
import type { InvitationStage } from './match-invitation-stage';
import { matchRegistrationStyles as s } from './match-registration.styles';
import { FindAnotherMatch } from './match-join-bar';
import { isSettledError, useInvitationResponse } from './use-invitation-response';

/** The title of what the invitation tells, which takes focus after an answer. */
export const INVITATION_STATUS_ID = 'match-invitation-status';

/** The answer to the invitation on Match detail, over the hook My matches uses too. */
export function useMatchInvitationAnswer(eventId: string, invitation: MatchInvitation | null) {
  const router = useRouter();
  const { busy, respond: send } = useInvitationResponse();
  const [answer, setAnswer] = useState<{
    invitationId: string;
    result: InvitationResult | null;
    /** The read after the answer failed. */
    unread?: boolean;
  } | null>(null);
  /** Counts the answers the server gave, so the page can move to what they led to. */
  const [settled, setSettled] = useState(0);
  const mine = answer && answer.invitationId === invitation?.invitation_id ? answer : null;
  const result = mine?.result ?? null;
  // Until the page is read again. A yes needs the registration that only that read has.
  const status: MatchInvitationStatus | null = !invitation
    ? null
    : invitation.status === 'pending' &&
        (result?.status === 'declined' || result?.status === 'expired')
      ? result.status
      : invitation.effective_status;

  async function respond(response: 'accept' | 'decline') {
    if (!invitation) return;
    const invitationId = invitation.invitation_id;
    const outcome = await send(
      { event_id: eventId, invitation_id: invitationId, response },
      async (next) => {
        setAnswer({ invitationId, result: next });
        // Also without an answer: it may have been stored.
        await refreshRoute(router).catch(() =>
          setAnswer({ invitationId, result: next, unread: true })
        );
        setSettled((count) => count + 1);
      }
    );
    // Offline, nothing was sent.
    if (outcome === 'offline') setAnswer({ invitationId, result: null });
  }

  return {
    status,
    busy,
    settled,
    result,
    unread: mine?.unread === true,
    offline: mine !== null && result === null,
    respond
  };
}

type InvitationAnswer = ReturnType<typeof useMatchInvitationAnswer>;

/** The first name, as the other sentences of the page name the organizer. */
const firstName = (name: string | null) => name?.trim().split(/\s+/u)[0] || null;

/** The title and text of what the invitation tells; `waiting` is told by the waiting screen. */
export function useInvitationFact(
  stage: InvitationStage | null,
  inviter: string | null,
  {
    place,
    deadline,
    canJoin,
    closed
  }: {
    /** What a yes would give, or why it can't be given. */
    place: string;
    deadline: string;
    canJoin: boolean;
    closed: boolean;
  }
): { title: string; meta?: string; icon: Fact['icon']; tone?: Fact['tone'] } | null {
  const { t } = useTranslation();
  const name = firstName(inviter);
  const accepted = name
    ? t('matches.invitations.acceptedBy', { name })
    : t('matches.invitations.acceptedUnnamed');
  switch (stage?.kind) {
    case 'invited':
      return {
        title: name
          ? t('matches.invitations.invitedBy', { name })
          : t('matches.invitations.invitedUnnamed'),
        meta: place,
        icon: 'mail',
        tone: 'green'
      };
    case 'in':
      return {
        title: accepted,
        meta: t('matches.invitations.confirmed'),
        icon: 'check',
        tone: 'green'
      };
    case 'filling':
      return {
        title: accepted,
        meta: t('matches.invitations.filling', { count: stage.missing }),
        icon: 'check',
        tone: 'green'
      };
    case 'declined':
      return {
        title: t('matches.invitations.youDeclined'),
        meta: canJoin ? t('matches.invitations.canStillJoin', { deadline }) : undefined,
        icon: 'mail-x'
      };
    case 'expired':
      return {
        title: t('matches.invitations.youExpired'),
        meta: closed ? t('matches.invitations.closedBeforeAnswer') : undefined,
        icon: 'hourglass'
      };
    case 'cancelled':
      return { title: t('matches.invitations.cancelled'), icon: 'mail-x' };
    default:
      return null;
  }
}

export function MatchInvitationFact({
  fact
}: {
  fact: NonNullable<ReturnType<typeof useInvitationFact>>;
}) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('matches.invitations.title')}>
      <FactList
        facts={[
          {
            key: 'invitation',
            ...fact,
            title: (
              <span
                id={INVITATION_STATUS_ID}
                tabIndex={-1}
                {...stylex.props(controlStyles.focusRing)}
              >
                {fact.title}
              </span>
            )
          }
        ]}
      />
    </section>
  );
}

/** Frame Fyhbv: Accept and Decline, or why there is no Accept. */
export function MatchInvitationBar({
  answer,
  obstacle,
  final,
  approval,
  deadline
}: {
  answer: InvitationAnswer;
  /** The organizer still decides after the yes, so no yes holds a place. */
  approval: boolean;
  /** Why accepting can't work now, said before the player tries. */
  obstacle?: 'full' | 'ranked_members_only';
  /** Only an invitation lets the caller in, so a decline can't be taken back. */
  final: boolean;
  deadline: string;
}) {
  const { t } = useTranslation();
  const { busy, result, offline, unread, respond } = answer;
  const errorKey =
    result?.status === 'error'
      ? result.code === 'unavailable'
        ? 'pwa.offline.unconfirmed'
        : MATCH_INVITATION_ERROR_COPY[result.code]
      : null;
  // The server's yes, only when the page could not be read again: otherwise the page itself says it.
  const accepted =
    unread && result?.status === 'accepted'
      ? t(
          `matches.invitations.${result.registration.lifecycle === 'pending' ? 'organizerDecides' : 'accepted'}`
        )
      : null;
  const over = accepted !== null || (result?.status === 'error' && isSettledError(result.code));
  const helper = over
    ? undefined
    : obstacle === 'full'
      ? [
          t('matches.invitations.acceptLater', { deadline }),
          final && t('matches.invitations.declineFinal')
        ]
          .filter(Boolean)
          .join(' ')
      : obstacle
        ? final
          ? t('matches.invitations.declineFinal')
          : undefined
        : approval
          ? [t('matches.detail.action.noPlaceHeld'), final && t('matches.invitations.declineFinal')]
              .filter(Boolean)
              .join(' ')
          : t(`matches.invitations.${final ? 'holdNoneFinal' : 'holdNone'}`);
  const message = offline ? t('pwa.offline.unsent') : errorKey ? t(errorKey) : accepted;
  return (
    <StickyActions data-match-action-bar="" helper={helper} xstyle={shell.actionBar}>
      {over ? (
        <FindAnotherMatch />
      ) : (
        <>
          {!obstacle && (
            <Button disabled={busy} focusableWhenDisabled onClick={() => void respond('accept')}>
              {t('matches.invitations.accept')}
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            focusableWhenDisabled
            onClick={() => void respond('decline')}
          >
            {t('matches.invitations.declineShort')}
          </Button>
        </>
      )}
      <output
        role={offline || errorKey ? 'alert' : 'status'}
        aria-live={offline || errorKey ? 'assertive' : 'polite'}
        {...stylex.props(s.status)}
      >
        {message}
      </output>
    </StickyActions>
  );
}
