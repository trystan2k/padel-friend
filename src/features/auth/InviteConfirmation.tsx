import * as stylex from '@stylexjs/stylex';
import { Notice } from '../../components/ui/Notice/Notice';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon as SharedIcon } from '../../components/ui/Icon/Icon';
import { ButtonAnchor } from '../../components/ui/Button/ButtonLink';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { textLinkProps } from '../../components/ui/TextLink/TextLink';
import { PRIVACY_CONTACT_EMAIL } from '../privacy/privacy-content';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { chromeStyles } from './auth-chrome.styles';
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

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const mailCheck = (
  <Icon>
    <path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    <path d="m16 19 2 2 4-4" />
  </Icon>
);
const triangleAlert = (
  <Icon>
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </Icon>
);
const loaderCircle = (
  <Icon>
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </Icon>
);

function StatusTile({ tone, children }: { tone: 'green' | 'red' | 'amber'; children: ReactNode }) {
  const toneStyle =
    tone === 'green' ? styles.tileGreen : tone === 'red' ? styles.tileRed : styles.tileAmber;
  return (
    <div {...stylex.props(styles.tileRow)}>
      <div {...stylex.props(styles.tile, toneStyle)}>{children}</div>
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

export function InviteConfirmation({ confirmation, kind, next }: InviteConfirmationProps) {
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

  if (!confirmation || !('csrf' in confirmation)) {
    const failed = confirmation !== null;
    return (
      <main {...stylex.props(chromeStyles.page)}>
        <TopBar titleAs="p" title={t(copy.bar)} />
        <div {...stylex.props(chromeStyles.content, chromeStyles.contentTight)}>
          <StatusTile tone={failed ? 'red' : 'amber'}>{triangleAlert}</StatusTile>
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
          <StatusTile tone="green">{busy ? loaderCircle : mailCheck}</StatusTile>
          <div {...stylex.props(chromeStyles.heading)}>
            <h1 id="invite-title" {...stylex.props(chromeStyles.title)}>
              {t(busy ? copy.busyTitle : copy.title)}
            </h1>
            <p {...stylex.props(chromeStyles.body)}>
              {t(busy ? copy.busyDescription : copy.description)}
            </p>
          </div>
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
            leadingIcon={busy ? <SharedIcon name="loader-circle" /> : undefined}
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
