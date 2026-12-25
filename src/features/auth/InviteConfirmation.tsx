import * as stylex from '@stylexjs/stylex';
import { Notice } from '../../components/ui/Notice/Notice';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from '../../components/ui/Icon/Icon';
import { ButtonAnchor } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { textLinkProps } from '../../components/ui/TextLink/TextLink';
import { PRIVACY_CONTACT_EMAIL } from '../privacy/privacy-content';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { chromeStyles } from './auth-chrome.styles';
import { SignupLinkExpired } from './SignupLinkExpired';
import { styles } from './invite-confirmation.styles';

type InviteConfirmationProps = {
  confirmation:
    | { csrf: string; account: string; email: string | null }
    | { error: 'verification_failed' }
    | null;
  /** A sign-up confirmation link; without it the screen is about an invitation. */
  kind?: 'signup';
  /** Sanitized return path of a sign-up link; ignored for invitations. */
  next?: string;
  /** The last verification failed transiently; the pending link is still usable. */
  retry?: boolean;
};

const COPY = {
  invite: {
    bar: 'auth.inviteBarTitle',
    title: 'auth.inviteConfirmTitle',
    description: 'auth.inviteConfirmDescription',
    busyTitle: 'auth.inviteBusyTitle',
    busyDescription: 'auth.inviteBusyDescription',
    busyAction: 'auth.inviteAccepting',
    action: 'auth.inviteConfirm',
    switchAction: 'auth.inviteSwitchConfirm',
    accountWarning: 'auth.inviteAccountWarning',
    accountWarningUnknown: 'auth.inviteAccountWarningUnknown',
    failedTitle: 'auth.inviteFailedTitle',
    failed: 'auth.inviteConfirmVerificationFailed',
    expiredTitle: 'auth.inviteExpiredTitle',
    expired: 'auth.inviteConfirmExpired'
  },
  signup: {
    bar: 'auth.accountBarTitle',
    title: 'auth.confirmTitle',
    description: 'auth.confirmLinkDescription',
    busyTitle: 'auth.confirmBusyTitle',
    busyDescription: 'auth.confirmBusyDescription',
    busyAction: 'auth.confirmBusyAction',
    action: 'auth.confirmAction',
    switchAction: 'auth.confirmSwitchAction',
    accountWarning: 'auth.confirmAccountWarning',
    accountWarningUnknown: 'auth.confirmAccountWarningUnknown',
    failedTitle: 'auth.confirmLinkFailedTitle',
    failed: 'auth.confirmLinkFailed',
    expiredTitle: 'auth.confirmLinkExpiredTitle',
    expired: 'auth.confirmLinkExpired'
  }
};

function StatusTile({ tone, icon }: { tone: 'green' | 'red' | 'amber'; icon: IconName }) {
  const toneStyle =
    tone === 'green' ? styles.tileGreen : tone === 'red' ? styles.tileRed : styles.tileAmber;
  return (
    <div {...stylex.props(styles.tileRow)}>
      <div {...stylex.props(styles.tile, toneStyle)}>
        <span {...stylex.props(styles.stateIcon)}>
          <Icon name={icon} />
        </span>
      </div>
    </div>
  );
}

function BackToSignIn() {
  const { t } = useTranslation();
  return (
    <ButtonAnchor href="/login" variant="secondary">
      {t('auth.inviteBackToSignIn')}
    </ButtonAnchor>
  );
}

export function InviteConfirmation({ confirmation, kind, next, retry }: InviteConfirmationProps) {
  const { t } = useTranslation();
  const returnPath = kind === 'signup' ? next : undefined;
  const query = returnPath ? `?next=${encodeURIComponent(returnPath)}` : '';
  const copy = COPY[kind ?? 'invite'];
  const [busy, setBusy] = useState(false);

  // The confirmation is a plain document POST: a bfcache restore must not stay stuck on "busy".
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  // A sign-up link that expired or was already used gets the email recovery flow instead of
  // a dead end; the page cannot know its address, so the visitor confirms it by resending.
  if (!confirmation && kind === 'signup') return <SignupLinkExpired next={next} />;

  if (!confirmation || !('csrf' in confirmation)) {
    const failed = confirmation !== null;
    return (
      <main {...stylex.props(chromeStyles.page)}>
        <TopBar titleAs="p" title={t(copy.bar)} />
        <div {...stylex.props(chromeStyles.content, chromeStyles.contentTight)}>
          <StatusTile tone={failed ? 'red' : 'amber'} icon="triangle-alert" />
          <div {...stylex.props(chromeStyles.heading)}>
            <h1 {...stylex.props(chromeStyles.title)}>
              {t(failed ? copy.failedTitle : copy.expiredTitle)}
            </h1>
            <p role="alert" {...stylex.props(chromeStyles.body)}>
              {t(failed ? copy.failed : copy.expired)}
            </p>
          </div>
          {/* The organizer help is about invitations only. */}
          {kind !== 'signup' && (
            <Card xstyle={styles.helpCard}>
              <h2 {...stylex.props(styles.helpTitle)}>{t('auth.inviteHelpTitle')}</h2>
              <p {...stylex.props(styles.helpHint)}>{t('auth.inviteHelpHint')}</p>
              <a href={`mailto:${PRIVACY_CONTACT_EMAIL}`} {...textLinkProps(styles.helpLink)}>
                {t('auth.inviteHelpLink')}
              </a>
            </Card>
          )}
        </div>
        <StickyActions>
          {kind === 'signup' ? (
            <>
              <ButtonAnchor href={`/login${query}`}>{t('auth.loginSubmit')}</ButtonAnchor>
              <ButtonAnchor href={`/onboarding/account${query}`} variant="secondary">
                {t('auth.signupLink')}
              </ButtonAnchor>
            </>
          ) : (
            <BackToSignIn />
          )}
        </StickyActions>
      </main>
    );
  }

  return (
    <main {...stylex.props(chromeStyles.page)}>
      <TopBar titleAs="p" title={t(copy.bar)} />
      <form
        method="post"
        action="/auth/callback"
        aria-labelledby="invite-title"
        onSubmit={() => setBusy(true)}
        {...stylex.props(chromeStyles.form)}
      >
        <input type="hidden" name="csrf" value={confirmation.csrf} />
        <input type="hidden" name="account" value={confirmation.account} />
        {/* For a submit after the link's cookie has gone: the expired page's wording and links. */}
        {kind && <input type="hidden" name="kind" value={kind} />}
        {returnPath && <input type="hidden" name="next" value={returnPath} />}
        <div {...stylex.props(chromeStyles.content, chromeStyles.contentTight)}>
          <StatusTile tone="green" icon={busy ? 'loader-circle' : 'mail-check'} />
          <div {...stylex.props(chromeStyles.heading)}>
            <h1 id="invite-title" {...stylex.props(chromeStyles.title)}>
              {t(busy ? copy.busyTitle : copy.title)}
            </h1>
            <p {...stylex.props(chromeStyles.body)}>
              {t(busy ? copy.busyDescription : copy.description)}
            </p>
          </div>
          {kind === 'signup' && retry && !busy && (
            <Notice tone="warning" role="alert">
              {t('auth.confirmRetryFailed')}
            </Notice>
          )}
          {confirmation.account && !busy && (
            <Notice tone="warning" role="alert">
              {confirmation.email
                ? t(copy.accountWarning, { email: confirmation.email })
                : t(copy.accountWarningUnknown)}
            </Notice>
          )}
        </div>
        <StickyActions>
          <Button
            type="submit"
            busy={busy}
            leadingIcon={busy ? <Icon name="loader-circle" /> : undefined}
          >
            {t(busy ? copy.busyAction : confirmation.account ? copy.switchAction : copy.action)}
          </Button>
          {!busy && (
            <ButtonAnchor href={`/login${query}`} variant="secondary">
              {t(
                kind === 'signup' && !confirmation.account
                  ? 'auth.confirmCancel'
                  : 'auth.inviteCancel'
              )}
            </ButtonAnchor>
          )}
        </StickyActions>
      </form>
    </main>
  );
}
