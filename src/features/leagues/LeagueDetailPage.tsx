import { AlertDialog } from '@base-ui/react/alert-dialog';
import * as stylex from '@stylexjs/stylex';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { Card } from '../../components/ui/Card/Card';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type {
  LeagueDetailResult,
  LeagueDto,
  LeagueErrorCode,
  UpdateLeagueChanges
} from './league-contracts';
import { isOffline } from '../../lib/connectivity';
import { leagueErrorCode } from './league-errors';
import {
  formatLeagueInstant,
  leagueFormValuesFromLeague,
  todayInZone,
  type LeagueFormInput
} from './league-form';
import type {
  LeagueStandingsAuditResult,
  LeagueStandingsResult,
  LeagueStandingsVersionsResult
} from './league-standings-contracts';
import { useRefreshWhenVisible } from './league-standings-refresh';
import { activateLeague, closeLeague, updateLeague } from './league.functions';
import { LeagueForm } from './LeagueForm';
import {
  LeagueStandings,
  LeagueStandingsRefreshing,
  LeagueStandingsUnavailable
} from './LeagueStandings';
import { LeagueStandingsHistory } from './LeagueStandingsHistory';
import { LeagueStatusBadge, useLeaguePeriodText } from './LeagueSummary';
import { styles as formStyles } from './league-form.styles';
import { styles } from './league.styles';
import { refreshRoute } from '../../lib/refresh-route';

type Feedback = { kind: 'success'; key: string } | { kind: 'error'; code: LeagueErrorCode } | null;

/** Only the fields that differ from the stored League, so a rename never touches the period. */
function changesFrom(league: LeagueDto, input: LeagueFormInput): UpdateLeagueChanges {
  const changes: UpdateLeagueChanges = {};
  if (input.name !== league.name) changes.name = input.name;
  if (input.description !== league.description) changes.description = input.description;
  if (input.minimum_matches !== league.minimum_matches_for_final_award)
    changes.minimum_matches_for_final_award = input.minimum_matches;
  if (
    input.end_mode !== league.end_mode ||
    input.start_date !== league.start_date ||
    input.end_date !== league.end_date
  ) {
    if (input.end_mode !== league.end_mode) changes.end_mode = input.end_mode;
    if (input.start_date !== league.start_date) changes.start_date = input.start_date;
    if (input.end_date !== league.end_date) changes.end_date = input.end_date;
  }
  return changes;
}

export function LeagueDetailPage({
  data,
  standings,
  standingsError,
  versions,
  audit,
  auditFailed,
  viewerId
}: {
  data: LeagueDetailResult;
  /** Null when the standings reader failed (see `standingsError`): the page stays usable. */
  standings: LeagueStandingsResult | null;
  standingsError: LeagueErrorCode | null;
  /** Null when the version history reader was unavailable. */
  versions: LeagueStandingsVersionsResult | null;
  /** Owner/Admin only; null for everyone else or when unavailable. */
  audit: LeagueStandingsAuditResult | null;
  /** True when an owner/Admin's audit read failed, so it is retryable rather than "not allowed". */
  auditFailed: boolean;
  viewerId: string | null;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { community } = data;
  // Server-derived: a former participant reads this League but is no longer in its community.
  const former = data.access_mode === 'former_participant';
  // The latest command result wins until a refreshed loader brings a version at least as new.
  const [result, setResult] = useState<LeagueDto | null>(null);
  const league = result && result.version >= data.league.version ? result : data.league;
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [retryingStandings, setRetryingStandings] = useState(false);
  // True only while the reload that follows a command is in flight; once it settles with the
  // standings still disagreeing, the page offers a retry instead of waiting forever.
  const [reloading, setReloading] = useState(false);
  const closeTrigger = useRef<HTMLButtonElement>(null);
  const keepOpen = useRef<HTMLButtonElement>(null);
  const period = useLeaguePeriodText(league);
  // The editor replaces the page: focus follows it in, and back to its button on the way out.
  const editHeading = useRef<HTMLHeadingElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) editHeading.current?.focus();
    else if (wasEditing.current) editTrigger.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  useRefreshWhenVisible(
    () => refreshRoute(router),
    league.status === 'active',
    league.end_mode === 'fixed_date' ? league.end_at : null,
    `league:${league.id}`
  );
  const reload = () => {
    setReloading(true);
    void refreshRoute(router)
      .catch(() => undefined)
      .finally(() => setReloading(false));
  };
  const retryStandings = () => {
    setRetryingStandings(true);
    void refreshRoute(router)
      .catch(() => undefined)
      .finally(() => setRetryingStandings(false));
  };
  const selectVersion = (version: number | null) =>
    void router.navigate({
      to: '.',
      search: (previous: Record<string, unknown>) => ({
        ...previous,
        version: version ?? undefined
      })
    });

  const canActivate =
    league.can_manage &&
    league.status === 'upcoming' &&
    (league.blocked_reason !== null || league.activation_due);
  const canClose = league.can_manage && league.status === 'active' && league.end_mode === 'manual';
  const canEdit = league.can_manage && league.status !== 'closed';

  const run = async (command: () => Promise<LeagueDto>, success: string): Promise<boolean> => {
    if (busy) return false;
    if (isOffline()) {
      setFeedback({ kind: 'error', code: 'LEAGUE_OFFLINE' });
      return false;
    }
    setBusy(true);
    setFeedback(null);
    try {
      setResult(await command());
      setFeedback({ kind: 'success', key: success });
      reload();
      return true;
    } catch (error) {
      const code = leagueErrorCode(error);
      setFeedback({ kind: 'error', code });
      if (code === 'LEAGUE_VERSION_CONFLICT' || code === 'LEAGUE_UNCONFIRMED') reload();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async (input: LeagueFormInput): Promise<LeagueErrorCode | null> => {
    const changes = changesFrom(league, input);
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return null;
    }
    if (isOffline()) return 'LEAGUE_OFFLINE';
    try {
      setResult(
        await updateLeague({
          data: { league_id: league.id, expected_version: league.version, changes }
        })
      );
      setEditing(false);
      setFeedback({ kind: 'success', key: 'leagues.detail.saved' });
      reload();
      return null;
    } catch (error) {
      const code = leagueErrorCode(error);
      if (code === 'LEAGUE_VERSION_CONFLICT' || code === 'LEAGUE_UNCONFIRMED') reload();
      return code;
    }
  };

  if (editing && canEdit)
    return (
      <main data-route-chrome="navigation" {...stylex.props(formStyles.page)}>
        <TopBar
          headingRef={editHeading}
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
          onSubmit={save}
        />
      </main>
    );

  return (
    <main data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <TopBar
        xstyle={styles.barFrame}
        headingId="league-heading"
        title={league.name}
        back={
          former
            ? { to: '/matches/past', label: t('leagues.former.back') }
            : {
                to: '/community/$communityId/leagues',
                params: { communityId: community.id },
                label: t('leagues.back')
              }
        }
      />
      <p {...stylex.props(styles.context, styles.contextCenter)}>
        {t('leagues.communityContext', { community: community.name })}
      </p>

      <div {...stylex.props(styles.content)}>
        <output
          aria-live="polite"
          {...stylex.props(feedback?.kind === 'success' && styles.successText)}
        >
          {feedback?.kind === 'success' ? t(feedback.key) : null}
        </output>
        {feedback?.kind === 'error' && (
          <p role="alert" {...stylex.props(styles.errorText)}>
            {t(`leagues.errors.${feedback.code}`)}
          </p>
        )}

        {former && (
          <Card xstyle={styles.formerNotice} data-testid="former-participant-notice">
            <span {...stylex.props(styles.formerGlyph)}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                data-testid="former-participant-icon"
                {...stylex.props(styles.formerIcon)}
              >
                <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </span>
            <div {...stylex.props(styles.formerCopy)}>
              <h2 {...stylex.props(styles.formerTitle)}>{t('leagues.former.title')}</h2>
              <p {...stylex.props(styles.muted)}>{t('leagues.former.body')}</p>
            </div>
          </Card>
        )}

        <Card xstyle={styles.card}>
          <div {...stylex.props(styles.itemHeader)}>
            <LeagueStatusBadge status={league.status} />
            <span {...stylex.props(styles.muted)}>{period}</span>
          </div>
          {league.blocked_reason && (
            <p {...stylex.props(styles.blocked)}>{t(`leagues.blocked.${league.blocked_reason}`)}</p>
          )}
          {league.description && <p {...stylex.props(styles.text)}>{league.description}</p>}
          <dl {...stylex.props(styles.details)}>
            <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.owner')}</dt>
            <dd {...stylex.props(styles.detailValue)}>
              {league.owner_name ?? t('leagues.detail.ownerUnknown')}
            </dd>
            <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.timezone')}</dt>
            <dd {...stylex.props(styles.detailValue)}>{league.timezone}</dd>
            <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.minimum')}</dt>
            <dd {...stylex.props(styles.detailValue)}>{league.minimum_matches_for_final_award}</dd>
            {league.closed_at && league.closed_reason && (
              <>
                <dt {...stylex.props(styles.detailLabel)}>{t('leagues.detail.closed')}</dt>
                <dd {...stylex.props(styles.detailValue)}>
                  {formatLeagueInstant(league.closed_at, i18n.language, league.timezone)} ·{' '}
                  {t(`leagues.detail.closedReason.${league.closed_reason}`)}
                </dd>
              </>
            )}
          </dl>
        </Card>

        {standings === null ? (
          <>
            <LeagueStandingsUnavailable
              message={t(`leagues.errors.${standingsError ?? 'LEAGUE_UNAVAILABLE'}`)}
              busy={retryingStandings}
              onRetry={retryStandings}
            />
            {(standingsError === 'LEAGUE_STANDINGS_VERSION_NOT_FOUND' ||
              standingsError === 'LEAGUE_STANDINGS_VERSION_INVALID') && (
              <Button variant="secondary" onClick={() => selectVersion(null)}>
                {t('leagues.history.viewLatest')}
              </Button>
            )}
          </>
        ) : standings.status !== league.status ? (
          // A command moved the League but the standings still describe its previous state:
          // never show that table (nor label it final); reload until both agree.
          reloading ? (
            <LeagueStandingsRefreshing />
          ) : (
            <LeagueStandingsUnavailable
              message={t('leagues.errors.LEAGUE_UNAVAILABLE')}
              busy={retryingStandings}
              onRetry={retryStandings}
            />
          )
        ) : (
          <>
            <LeagueStandings standings={standings} viewerId={viewerId} />
            {standings.source === 'final' && (
              <LeagueStandingsHistory
                league={league}
                standings={standings}
                versions={versions}
                audit={audit}
                auditFailed={auditFailed}
                onSelect={selectVersion}
              />
            )}
          </>
        )}
        {!former && league.status !== 'upcoming' && (
          <TextLink
            to="/community/$communityId/statistics"
            params={{ communityId: community.id }}
            search={{ leagueId: league.id }}
            xstyle={styles.textLink}
          >
            {t('statistics.community.open')}
          </TextLink>
        )}
        {!former && league.status === 'closed' && (
          <TextLink
            to="/community/$communityId/leagues"
            params={{ communityId: community.id }}
            xstyle={styles.textLink}
          >
            {t('leagues.history.previousLeagues')}
          </TextLink>
        )}

        {(canActivate || canClose || canEdit) && (
          <div {...stylex.props(styles.actions)}>
            {canActivate && (
              <Button
                busy={busy}
                onClick={() =>
                  void run(
                    () =>
                      activateLeague({
                        data: { league_id: league.id, expected_version: league.version }
                      }),
                    'leagues.detail.activated'
                  )
                }
              >
                {t('leagues.detail.activate')}
              </Button>
            )}
            {canClose && (
              <Button
                ref={closeTrigger}
                variant="destructive"
                disabled={busy}
                onClick={() => setCloseOpen(true)}
              >
                {t('leagues.detail.close')}
              </Button>
            )}
            {canEdit && (
              <Button
                ref={editTrigger}
                variant="secondary"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                {t('leagues.detail.edit')}
              </Button>
            )}
          </div>
        )}
        {canActivate && league.blocked_reason === 'active_league_exists' && (
          <p {...stylex.props(styles.muted)}>{t('leagues.detail.activateHint')}</p>
        )}
      </div>

      <AlertDialog.Root open={closeOpen} onOpenChange={(open) => !busy && setCloseOpen(open)}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop {...stylex.props(styles.dialogBackdrop)} />
          <AlertDialog.Viewport {...stylex.props(styles.dialogViewport)}>
            <AlertDialog.Popup
              initialFocus={keepOpen}
              finalFocus={closeTrigger}
              {...stylex.props(styles.dialog)}
            >
              <AlertDialog.Title {...stylex.props(styles.dialogTitle)}>
                {t('leagues.detail.closeConfirm.title', { name: league.name })}
              </AlertDialog.Title>
              <AlertDialog.Description {...stylex.props(styles.dialogBody)}>
                {t('leagues.detail.closeConfirm.body')}
              </AlertDialog.Description>
              {feedback?.kind === 'error' && (
                <p role="alert" {...stylex.props(styles.errorText)}>
                  {t(`leagues.errors.${feedback.code}`)}
                </p>
              )}
              <div {...stylex.props(styles.dialogActions)}>
                <Button
                  variant="destructiveSolid"
                  busy={busy}
                  onClick={async () => {
                    const closed = await run(
                      () =>
                        closeLeague({
                          data: { league_id: league.id, expected_version: league.version }
                        }),
                      'leagues.detail.closedDone'
                    );
                    if (closed) setCloseOpen(false);
                  }}
                >
                  {t('leagues.detail.closeConfirm.confirm')}
                </Button>
                <AlertDialog.Close
                  disabled={busy}
                  render={
                    <Button ref={keepOpen} variant="secondary">
                      {t('leagues.detail.closeConfirm.cancel')}
                    </Button>
                  }
                />
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </main>
  );
}
