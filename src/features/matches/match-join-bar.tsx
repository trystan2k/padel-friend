import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { formatDisplayLevel } from '../player/rating-config';
import type { ForecastPlace } from './match-detail-model';
import type { MatchRegistrationAction } from './match-registration-model';
import type { CommunityJoin } from './MatchCommunityJoin';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';

/** What a newcomer is told about the place they would take. */
export type JoinPlacement = {
  forecast: ForecastPlace | null;
  /** The caller would be the fourth of their group. */
  completes: boolean;
  /** The caller's level, when the match has a range it was checked against. */
  fittingLevel: number | null;
  /** Whether the caller's level is known to need no organizer approval once they are a member. */
  levelFits: boolean;
  /** False when the maximum is under four, so nobody can ever play. */
  formable: boolean;
};

/**
 * Whether joining the community leads straight to a place: not when the community has to approve
 * the member, nor when the organizer has to approve their level.
 */
export function communityHoldsPlace(state: CommunityJoin['state'], levelFits: boolean): boolean {
  return state.kind === 'join' && !state.approval && levelFits;
}

export function FindAnotherMatch() {
  const { t } = useTranslation();
  return (
    <ButtonLink to="/matches" variant="secondary">
      {t('matches.detail.action.findAnother')}
    </ButtonLink>
  );
}

/**
 * The sticky bar of a caller with no place yet: one helper sentence and one button. No state ends
 * in a button that can't be pressed without another way forward.
 */
export function MatchJoinBar({
  action,
  label,
  placement,
  community,
  buttonRef,
  busy,
  disabled,
  onSubmit,
  onRetry,
  feedback,
  invitationUnread = false,
  invitationEnded
}: {
  action: MatchRegistrationAction;
  /** The caller is invited, but the invitation to answer could not be read. */
  invitationUnread?: boolean;
  invitationEnded?: 'declined' | 'expired';
  /** "Rejoin" or "Request again", for a caller who had a place or a request before. */
  label?: string;
  placement: JoinPlacement;
  community: CommunityJoin;
  /** The match button, for the focus it takes after joining the community. */
  buttonRef: Ref<HTMLButtonElement>;
  busy: boolean;
  disabled: boolean;
  onSubmit: () => void;
  onRetry: () => void | Promise<void>;
  /** The live region. */
  feedback: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { forecast, completes, fittingLevel, levelFits, formable } = placement;
  const locale = i18n.resolvedLanguage ?? i18n.language;

  const { helper, button } = ((): { helper?: string; button: ReactNode } => {
    const submit = (text: string) => (
      <Button ref={buttonRef} onClick={onSubmit} disabled={disabled} busy={busy}>
        {label ?? text}
      </Button>
    );
    const another = <FindAnotherMatch />;
    const retry = (
      <Button variant="secondary" onClick={() => void onRetry()}>
        {t('matches.retry')}
      </Button>
    );
    const noGroup = formable ? undefined : t('matches.detail.action.noGroup');
    if (invitationUnread) return { helper: t('matches.invitations.unread'), button: retry };
    switch (action) {
      case 'closed':
        return {
          helper: t(
            `matches.detail.${invitationEnded === 'expired' ? 'groupsFinal' : 'action.closed'}`
          ),
          button: another
        };
      case 'full':
        return { helper: t('matches.detail.action.limit'), button: another };
      case 'request':
        return {
          helper: noGroup ?? t('matches.detail.action.noPlaceHeld'),
          button: submit(t('matchRegistration.join.requestButton'))
        };
      case 'join':
        if (noGroup) return { helper: noGroup, button: submit(t('matchRegistration.join.button')) };
        if (forecast?.kind === 'reserve')
          return {
            helper: t('matches.detail.action.ifLeaves'),
            button: submit(t('matches.detail.action.joinReserve'))
          };
        if (invitationEnded === 'declined' && forecast)
          return {
            helper: t('matches.invitations.stillFree'),
            button: submit(t('matchRegistration.join.button'))
          };
        return {
          helper: forecast
            ? [
                fittingLevel !== null &&
                  t('matches.detail.action.fits', {
                    level: formatDisplayLevel(fittingLevel, locale)
                  }),
                t(`matches.detail.action.${completes ? 'withYouReady' : 'playOnceFour'}`)
              ]
                .filter(Boolean)
                .join(' ')
            : undefined,
          button: submit(t('matchRegistration.join.button'))
        };
      case 'ranked_members_only': {
        const { state } = community;
        if (state.kind === 'members_only')
          return { helper: t('matches.detail.community.membersOnly'), button: another };
        if (state.kind === 'read_failed')
          return { helper: t('matches.detail.community.readFailed'), button: retry };
        const { name } = state;
        if (state.kind !== 'join')
          return {
            helper: t(
              `matches.detail.community.${state.kind === 'not_open' ? 'notOpen' : state.kind}`,
              { name }
            ),
            button: another
          };
        return {
          helper:
            noGroup ??
            (!forecast
              ? undefined
              : !communityHoldsPlace(state, levelFits)
                ? t('matches.detail.community.first')
                : forecast.kind === 'group'
                  ? t('matches.detail.community.thenGroup', { group: forecast.group })
                  : t('matches.detail.community.thenReserve', { position: forecast.position })),
          button: (
            <Button onClick={community.join} disabled={disabled} busy={community.pending}>
              {t(`matches.detail.community.${state.approval ? 'ask' : 'join'}`, { name })}
            </Button>
          )
        };
      }
      // `invited` and `none`: only an invitation lets this caller in. Someone who had a place
      // and is still invited can take it again.
      default:
        if (label && action === 'invited') return { button: submit(label) };
        return { helper: t('matchRegistration.feedback.inviteOnly'), button: another };
    }
  })();

  return (
    <StickyActions data-match-action-bar="" helper={helper} xstyle={shell.actionBar}>
      {button}
      {feedback}
    </StickyActions>
  );
}
