import * as stylex from '@stylexjs/stylex';
import { useRouterState } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Card } from '../../components/ui/Card/Card';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { matchDetailShellStyles as shell } from './match-detail-shell.styles';
import type { ManagementErrorCode } from './match-management-model';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import { placeRequestStateStyles as styles } from './place-request-states.styles';

/** Top bar and content column shared by every state of the place requests page. */
export function PlaceRequestsShell({
  eventId,
  titleAs = 'p',
  children
}: {
  eventId: string;
  /** `h1` where the content has no heading of its own. */
  titleAs?: 'h1' | 'p';
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <main data-route-chrome="navigation" {...stylex.props(shell.page)}>
      <TopBar
        title={t('matchRegistration.requests.title')}
        titleAs={titleAs}
        back={{
          to: '/matches/$eventId',
          params: { eventId },
          label: t('matches.players.back')
        }}
      />
      <div {...stylex.props(shell.groups)}>{children}</div>
    </main>
  );
}

/** Frame L7OZtx: the first read failed. */
export function PlaceRequestsLoadError({
  eventId,
  onRetry
}: {
  eventId: string;
  onRetry: () => void | Promise<unknown>;
}) {
  const { t } = useTranslation();
  return (
    <PlaceRequestsShell eventId={eventId}>
      <LoadError
        headingLevel={1}
        title={t('matchRegistration.requests.loadError.title')}
        body={t('matchRegistration.requests.loadError.body')}
        onRetry={onRetry}
      />
    </PlaceRequestsShell>
  );
}

/** The match was cancelled, started or has a result: nothing can be answered. */
export function PlaceRequestsUnavailable({
  eventId,
  reason
}: {
  eventId: string;
  reason: ManagementErrorCode;
}) {
  const { t } = useTranslation();
  return (
    <PlaceRequestsShell eventId={eventId} titleAs="h1">
      <MatchManagementUnavailable reason={reason} focus />
      <ButtonLink variant="secondary" to="/matches/$eventId" params={{ eventId }}>
        {t('matches.management.unavailable.backToMatch')}
      </ButtonLink>
    </PlaceRequestsShell>
  );
}

const bar = (style: stylex.StyleXStyles) => <span {...stylex.props(styles.bar, style)} />;

/** Frame jmwa5: three cards' shape, with a text status for assistive technology. */
export function PlaceRequestsLoading({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  return (
    <PlaceRequestsShell eventId={eventId} titleAs="h1">
      <output {...stylex.props(styles.status)}>{t('matchRegistration.requests.loading')}</output>
      <div aria-hidden="true" {...stylex.props(styles.list)}>
        {['first', 'second', 'third'].map((key) => (
          <Card key={key}>
            <div {...stylex.props(styles.row, styles.head)}>
              {bar(styles.avatar)}
              <div {...stylex.props(styles.text)}>
                {bar(styles.name)}
                {bar(styles.note)}
              </div>
              {bar(styles.level)}
            </div>
            {bar(styles.fit)}
            <div {...stylex.props(styles.row)}>
              {bar(styles.action)}
              {bar(styles.action)}
            </div>
          </Card>
        ))}
      </div>
    </PlaceRequestsShell>
  );
}

const REQUESTS_PATH = /^\/matches\/([^/]+)\/requests$/;

/**
 * The page has no loader of its own: match detail reads for it. The router can only show a pending
 * view for that parent, which would also blank match detail, so the wait is drawn here instead,
 * after the router's usual delay.
 */
export function PlaceRequestsPending({ children }: { children: ReactNode }) {
  const waitingFor = useRouterState({
    select: (state) => {
      const id = REQUESTS_PATH.exec(state.location.pathname)?.[1];
      // Coming from the same match, its data is already on screen.
      const from = state.resolvedLocation?.pathname;
      return state.isLoading && id && from && !from.startsWith(`/matches/${id}`) ? id : null;
    }
  });
  const [due, setDue] = useState<string | null>(null);
  useEffect(() => {
    if (!waitingFor) return undefined;
    const timer = setTimeout(() => setDue(waitingFor), 1000);
    return () => {
      clearTimeout(timer);
      setDue(null);
    };
  }, [waitingFor]);
  return waitingFor && due === waitingFor ? (
    <PlaceRequestsLoading eventId={waitingFor} />
  ) : (
    children
  );
}
