import { useUpdateGuard } from '../pwa/update-guard';
import { Button } from '../../components/ui/Button/Button';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { respondMatchEventInvitation } from './match-invitation.functions';
import {
  MATCH_INVITATION_ERROR_COPY,
  type InvitationResult,
  type MatchInvitation
} from './match-invitation-model';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import { matchInvitationStyles as s } from './match-invitation.styles';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import { MatchStatusBanner } from './MatchStatusBanner';

export function MatchInvitationPanel({
  eventId,
  invitation,
  timezone,
  pendingApproval = false,
  actionSlot
}: {
  eventId: string;
  invitation: MatchInvitation;
  timezone: string;
  pendingApproval?: boolean;
  /**
   * Frame Fyhbv: the detail page's sticky action bar hosts Accept / Decline. An element renders the
   * actions there through this same controller (null until the slot mounts); omitted, they stay in the card.
   */
  actionSlot?: HTMLElement | null;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [result, setResult] = useState<InvitationResult | null>(null);
  useUpdateGuard(busy || (result?.status === 'error' && result.code === 'unavailable'));
  const current =
    invitation.status === 'pending' && result && result.status !== 'error'
      ? result.status
      : invitation.effective_status;
  const approval =
    current === 'accepted' &&
    (pendingApproval ||
      (invitation.status === 'pending' &&
        result?.status === 'accepted' &&
        result.registration.lifecycle === 'pending'));
  const errorKey =
    current === 'pending' && result?.status === 'error'
      ? result.code === 'unavailable'
        ? 'pwa.offline.unconfirmed'
        : MATCH_INVITATION_ERROR_COPY[result.code]
      : null;
  const unavailable =
    result?.status === 'error' &&
    (result.code === 'cancelled' ||
      result.code === 'result_protected' ||
      result.code === 'started' ||
      result.code === 'closed' ||
      result.code === 'forbidden')
      ? result.code
      : null;
  async function respond(response: 'accept' | 'decline') {
    if (busy) return;
    if (!navigator.onLine) {
      setOffline(true);
      return;
    }
    setOffline(false);
    setBusy(true);
    try {
      const next = await respondMatchEventInvitation({
        data: { event_id: eventId, invitation_id: invitation.invitation_id, response }
      });
      setResult(next);
      await router.invalidate().catch(() => undefined);
    } catch {
      setResult({ status: 'error', code: 'unavailable' });
    } finally {
      setBusy(false);
    }
  }
  if (unavailable) {
    if (unavailable !== 'forbidden') return <MatchStatusBanner variant={unavailable} />;
    return <MatchManagementUnavailable reason={unavailable} />;
  }
  if (current === 'accepted' || current === 'declined' || current === 'expired')
    return <MatchStatusBanner variant={current} pendingApproval={approval} />;
  const actions = (
    <>
      <Button disabled={busy} onClick={() => void respond('accept')}>
        {t('matches.invitations.accept')}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => void respond('decline')}>
        {t('matches.invitations.decline')}
      </Button>
    </>
  );
  return (
    <section aria-labelledby="match-invitation-title" aria-busy={busy} {...stylex.props(s.panel)}>
      <h2 id="match-invitation-title" {...stylex.props(s.title)}>
        {t('matches.invitations.title')}
      </h2>
      <output aria-live="polite" aria-atomic="true" {...stylex.props(s.status)}>
        <span {...stylex.props(s.copy)}>
          {t(`matches.invitations.${approval ? 'pendingApproval' : current}`)}
        </span>
        {errorKey && <span {...stylex.props(s.copy)}>{t(errorKey)}</span>}
      </output>
      {offline && <p role="alert">{t('pwa.offline.unsent')}</p>}
      {current === 'pending' && (
        <>
          <p {...stylex.props(s.hint)}>
            {t('matches.invitations.expiresAt', {
              deadline: new Intl.DateTimeFormat(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: timezone
              }).format(new Date(invitation.expires_at))
            })}
          </p>
          {actionSlot === undefined ? (
            <div {...stylex.props(s.actions)}>{actions}</div>
          ) : (
            actionSlot &&
            createPortal(
              <StickyActions data-match-action-bar="" xstyle={shell.actionBar}>
                {actions}
              </StickyActions>,
              actionSlot
            )
          )}
        </>
      )}
    </section>
  );
}
