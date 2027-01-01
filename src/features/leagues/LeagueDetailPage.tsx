import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TopBar, TopBarAction } from '../../components/ui/TopBar/TopBar';
import { refreshRoute } from '../../lib/refresh-route';
import { EndLeagueSheet } from './EndLeagueSheet';
import type { LeagueDetailResult, LeagueErrorCode, LeagueViewerContext } from './league-contracts';
import { leagueFormValuesFromLeague, todayInZone, type LeagueFormInput } from './league-form';
import { styles as formStyles } from './league-form.styles';
import type {
  LeagueStandingsAuditResult,
  LeagueStandingsResult,
  LeagueStandingsVersionsResult
} from './league-standings-contracts';
import { useRefreshWhenVisible } from './league-standings-refresh';
import { LeagueActivePage } from './LeagueActivePage';
import { LeagueFinalPage } from './LeagueFinalPage';
import { LeagueForm } from './LeagueForm';
import { LeagueUpcomingPage } from './LeagueUpcomingPage';
import { leagueActions, ManageLeague } from './ManageLeague';
import { useLeagueCommands } from './use-league-commands';

export function LeagueDetailPage({
  data,
  standings,
  standingsError,
  unknownVersion = false,
  versions,
  audit,
  auditFailed,
  viewer,
  viewerId,
  asOf
}: {
  data: LeagueDetailResult;
  /** Null when the standings reader failed (see `standingsError`): the page stays usable. */
  standings: LeagueStandingsResult | null;
  standingsError: LeagueErrorCode | null;
  /** The address asked for a version that does not exist; the current one was read. */
  unknownVersion?: boolean;
  /** Null when the version history reader was unavailable. */
  versions: LeagueStandingsVersionsResult | null;
  /** Owner/Admin only; null for everyone else or when unavailable. */
  audit: LeagueStandingsAuditResult | null;
  /** True when an owner/Admin's audit read failed, so it is retryable rather than "not allowed". */
  auditFailed: boolean;
  /** Next match, waiting results and own places; null when unread or not needed. */
  viewer: LeagueViewerContext | null;
  viewerId: string | null;
  asOf: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { league, busy, feedback, reloading, clearFeedback, abandon, activate, end, save } =
    useLeagueCommands(data.league);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<'manage' | 'end' | null>(null);
  const actions = leagueActions(league);
  // The League closed, or the role changed, underneath the editor: leave it and say why.
  if (editing && !actions.edit) {
    setEditing(false);
    abandon(
      league.status === 'closed'
        ? 'leagues.detail.endedWhileEditing'
        : 'leagues.errors.LEAGUE_FORBIDDEN'
    );
  }
  // Whichever view is on screen hands its `h1` to this ref.
  const heading = useRef<HTMLHeadingElement>(null);
  const manage = useRef<HTMLButtonElement>(null);
  const keepGoing = useRef<HTMLButtonElement>(null);
  // The editor replaces the page: focus follows it in, and back to "Manage" on the way out, or to
  // the heading when the page no longer offers it.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) heading.current?.focus();
    else if (wasEditing.current) (manage.current ?? heading.current)?.focus();
    wasEditing.current = editing;
  }, [editing]);
  useRefreshWhenVisible(
    () => refreshRoute(router),
    league.status === 'active',
    league.end_mode === 'fixed_date' ? league.end_at : null,
    `league:${league.id}`
  );
  const retry = () => refreshRoute(router);
  const closeSheet = () => setSheet(null);

  if (editing)
    return (
      <main data-route-chrome="navigation" {...stylex.props(formStyles.page)}>
        <TopBar
          headingRef={heading}
          title={t('leagues.form.editTitle')}
          backAction={{
            label: t('leagues.form.backToLeague'),
            onClick: () => setEditing(false)
          }}
        />
        <LeagueForm
          initialValues={leagueFormValuesFromLeague(league)}
          today={todayInZone(league.timezone)}
          originalStartDate={league.start_date}
          periodLocked={league.period_locked}
          startLocked={league.status === 'active'}
          submitLabel={t('leagues.detail.save')}
          submittingLabel={t('leagues.detail.saving')}
          onCancel={() => setEditing(false)}
          onSubmit={async (input: LeagueFormInput) => {
            const code = await save(input);
            if (code === null) setEditing(false);
            return code;
          }}
        />
      </main>
    );

  const action = actions.any && (
    <TopBarAction
      ref={manage}
      aria-haspopup="dialog"
      onClick={() => {
        clearFeedback();
        setSheet('manage');
      }}
    >
      {t('leagues.detail.manage')}
    </TopBarAction>
  );
  // The end sheet shows its own failure, in place.
  const pageFeedback = sheet === 'end' && actions.end ? null : feedback;
  const shared = {
    data,
    league,
    headingRef: heading,
    feedback: pageFeedback
  };
  const live = {
    standings,
    standingsError,
    viewerId,
    reloading,
    onRetry: retry
  };

  return (
    <>
      {league.status === 'closed' ? (
        <LeagueFinalPage
          {...shared}
          {...live}
          unknownVersion={unknownVersion}
          versions={versions}
          audit={audit}
          auditFailed={auditFailed}
          viewer={viewer}
          asOf={asOf}
        />
      ) : league.status === 'active' ? (
        <LeagueActivePage {...shared} {...live} viewer={viewer} asOf={asOf} action={action} />
      ) : (
        <LeagueUpcomingPage {...shared} asOf={asOf} action={action} />
      )}
      <ManageLeague
        league={league}
        open={sheet === 'manage' && actions.any}
        busy={busy}
        onClose={closeSheet}
        onEdit={() => {
          closeSheet();
          setEditing(true);
        }}
        onActivate={() => void activate().then(closeSheet)}
        onEnd={() => setSheet('end')}
        // "End league" swaps the sheets: focus belongs to the safe action of the next one.
        returnFocus={sheet === 'end' ? keepGoing : manage}
        fallbackFocus={heading}
      />
      <EndLeagueSheet
        league={league}
        standings={standings?.source === 'live' ? standings : null}
        awaiting={viewer?.awaiting_results ?? null}
        open={sheet === 'end' && actions.end}
        busy={busy}
        error={feedback?.kind === 'error' ? feedback.code : null}
        onClose={closeSheet}
        onConfirm={() => void end().then((ended) => ended && closeSheet())}
        keepRef={keepGoing}
        returnFocus={manage}
        fallbackFocus={heading}
      />
    </>
  );
}
