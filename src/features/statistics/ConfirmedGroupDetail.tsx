import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card/Card';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { LevelChange } from '../../components/ui/LevelChange/LevelChange';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { ProvisionalBadge } from '../../components/ui/ProvisionalBadge/ProvisionalBadge';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { TopBar, TopBarAction } from '../../components/ui/TopBar/TopBar';
import { shareLink } from '../../lib/share-link';
import { resultScreenStyles as screen } from '../matches/match-result-screen.styles';
import { matchResultStyles as result } from '../matches/match-result.styles';
import { MatchResultScoreboard } from '../matches/MatchResultScoreboard';
import type { ResultAmendment } from '../matches/result-amendment-model';
import { canRequestResultCorrection } from '../matches/result-correction-entitlements';
import {
  formatResultMoment,
  resultMeaning,
  shortName,
  viewerSide,
  type ResultSide
} from '../matches/result-rules';
import { resultLeagueFact } from '../matches/ResultMeaning';
import { levelSummary } from '../notifications/notification-level';
import {
  formatFraction,
  formatLevel,
  formatPercentPoints,
  formatSignedDelta
} from '../player/rating-format';
import type {
  DetailPlayer,
  DetailTimelineEntry,
  GroupDetail
} from './statistics-history-contracts';
import { historyStyles as s } from './statistics-history.styles';

/** What the match page knows and the report's own read does not. */
export type ReportMatch = {
  callerId?: string | null;
  creatorId: string | null;
  isAdmin: boolean;
  amendments: ResultAmendment[];
  amendmentsError: boolean;
};

const LIVE = new Set(['requested', 'proposal_pending', 'disputed', 'approved_pending_repair']);

/**
 * Frame BcpYH, the match report: who won, what it did to the viewer's level, how it was confirmed,
 * and everything else about the result under "More details". Without `match` the viewer is unknown
 * and it reads the same for everybody.
 */
export function ConfirmedGroupDetail({
  detail,
  match,
  sharePlatform
}: {
  detail: GroupDetail;
  match?: ReportMatch;
  sharePlatform?: Parameters<typeof shareLink>[1];
}) {
  const { t, i18n } = useTranslation();
  const aboutId = useId();
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null);
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language;
  const moment = (instant: string, dateOnly = false) =>
    formatResultMoment(instant, i18n.language, detail.timezone, { dateOnly });
  const { confirmation, league, teams } = detail;
  const { classification, sets_a, sets_b, games_a, games_b, sets } = detail.result;
  const callerId = match?.callerId ?? null;
  const side = viewerSide(teams, callerId);
  const name = (player: { display_name: string | null }) =>
    player.display_name ?? t('matches.results.unknownPlayer');
  const first = (player: { display_name: string | null }) =>
    shortName(player.display_name) ?? t('matches.results.unknownPlayer');
  const incomplete = classification === 'incomplete';
  const competitive = detail.match_type === 'competitive';
  const amendments = (match?.amendments ?? []).filter(
    (item) => item.proposal_id === detail.game_group_id
  );
  const voided = amendments.some(
    (item) => item.lifecycle === 'applied' && item.resolution?.decision === 'void'
  );
  const open = amendments.find((item) => LIVE.has(item.lifecycle));

  const [winner, loser]: ResultSide[] =
    classification === 'team_b' ? ['team_b', 'team_a'] : ['team_a', 'team_b'];
  const winnerSets = winner === 'team_a' ? sets_a : sets_b;
  const loserSets = loser === 'team_a' ? sets_a : sets_b;
  // The viewer reads their own games first; anybody else reads the winners' first.
  const lead: ResultSide = side ?? winner!;
  const games = lead === 'team_a' ? [games_a, games_b] : [games_b, games_a];
  const heading = (() => {
    if (voided) return t('matches.results.voided.heading');
    if (incomplete) return t('statistics.detail.report.incomplete');
    if (classification === 'draw')
      return t('statistics.detail.report.draw', { score: `${sets_a}–${sets_b}` });
    if (side === null)
      return t('statistics.detail.report.pairWon', {
        first: first(teams[winner!][0]!),
        second: first(teams[winner!][1]!),
        score: `${winnerSets}–${loserSets}`
      });
    const won = side === classification;
    return t(`statistics.detail.report.${won ? 'youWon' : 'youLost'}`, {
      score: won ? `${winnerSets}–${loserSets}` : `${loserSets}–${winnerSets}`
    });
  })();
  const partner = side ? teams[side].find((player) => player.user_id !== callerId) : undefined;
  const body = voided
    ? t('matches.results.voided.intro')
    : t(`statistics.detail.report.${partner ? 'gamesWithPartner' : 'games'}`, {
        won: games[0],
        lost: games[1],
        ...(partner && { partner: first(partner) })
      });

  const own = side ? teams[side].find((player) => player.user_id === callerId)?.rating : undefined;
  const rated = own !== undefined && competitive && !incomplete && !voided;

  const facts: Fact[] = [];
  const meaning = resultMeaning({
    match: {
      event_type: detail.match_type,
      competition_status: league ? 'ranked' : 'unranked',
      league_name: league?.name ?? null
    },
    teams,
    sets,
    callerId
  });
  const leagueRow = voided ? null : resultLeagueFact(t, meaning);
  if (leagueRow) {
    const twoUp =
      partner && side === classification && winnerSets === 2 && loserSets === 0 && !leagueRow.meta;
    facts.push({
      ...leagueRow,
      ...(twoUp && { meta: t('statistics.detail.report.setsUp', { partner: first(partner) }) }),
      ...(league &&
        !league.eligible && {
          title: league.name,
          meta: t('statistics.detail.summary.leagueNotCounted')
        }),
      ...(league && {
        render: (
          <Link
            to="/community/$communityId/leagues/$leagueId"
            params={{ communityId: detail.community.id, leagueId: league.id }}
          />
        )
      })
    });
  }
  const approver = confirmation.approver;
  facts.push({
    key: 'confirmation',
    icon: 'check',
    tone: 'green',
    title: confirmation.automatic
      ? t('statistics.detail.report.confirmedItself')
      : confirmation.source === 'ADMIN_OVERRIDE'
        ? t('statistics.detail.report.adminConfirmed')
        : approver && approver.user_id === callerId
          ? t('matches.results.approved.youApproved')
          : t('statistics.detail.report.approvedBy', {
              name: approver ? name(approver) : t('matches.results.unknownPlayer')
            }),
    meta: moment(confirmation.confirmed_at)
  });
  if (detail.correction.corrected)
    facts.push({
      key: 'corrected',
      icon: 'pencil',
      title: t('statistics.detail.correction.badge'),
      meta: t('statistics.detail.correction.help', { version: detail.correction.version })
    });
  const askable =
    match &&
    !match.amendmentsError &&
    match.creatorId !== null &&
    !voided &&
    canRequestResultCorrection({ teams }, match.creatorId, callerId, match.isAdmin);
  if (open || askable)
    facts.push({
      key: 'correction',
      icon: 'pencil',
      title: open
        ? t('statistics.detail.report.correctionOpen')
        : t('statistics.detail.report.requestCorrection'),
      meta: t('statistics.detail.report.staysValid'),
      render: (
        <Link
          to="/matches/$eventId/results/$proposalId/correction"
          params={{ eventId: detail.event_id, proposalId: detail.game_group_id }}
        />
      )
    });

  // The address and a title only: the link can reach people outside the community.
  async function share() {
    setShared(null);
    try {
      const outcome = await shareLink(
        new URL(
          `/matches/${detail.event_id}/groups/${detail.game_group_id}`,
          window.location.origin
        ).toString(),
        sharePlatform ?? window.navigator,
        t('statistics.detail.report.title')
      );
      if (outcome === 'copied') setShared('copied');
    } catch {
      setShared('failed');
    }
  }

  return (
    <main data-route-chrome="navigation" {...stylex.props(screen.page)}>
      <TopBar
        titleAs="p"
        title={t('statistics.detail.report.title')}
        back={{
          to: '/matches/$eventId',
          params: { eventId: detail.event_id },
          label: t('statistics.detail.back')
        }}
        trailing={
          <TopBarAction onClick={() => void share()}>
            {t('statistics.detail.report.share')}
          </TopBarAction>
        }
      />
      <div {...stylex.props(screen.content)}>
        {shared && (
          <Notice tone={shared === 'copied' ? 'success' : 'error'} render={<output />}>
            {t(`statistics.detail.report.${shared === 'copied' ? 'linkCopied' : 'shareFailed'}`)}
          </Notice>
        )}
        <PageHeading title={heading} body={body} />
        <MatchResultScoreboard
          proposal={{ teams, sets }}
          callerId={callerId}
          title={detail.venue_name}
          place={[
            moment(detail.played_at, true),
            t('matches.results.group', { number: detail.group_number }),
            !competitive && t('matches.results.entry.friendly'),
            league && t('matches.competition.ranked')
          ]
            .filter(Boolean)
            .join(' · ')}
          phase={voided ? 'voided' : 'confirmed'}
        />
        {rated &&
          (own.state === 'applied' && own.before_level !== null && own.after_level !== null ? (
            <LevelChange
              label={t('statistics.detail.report.yourLevel')}
              before={own.before_level}
              after={own.after_level}
              locale={i18n.language}
              noChangeLabel={t('notifications.level.noChange')}
              summary={levelSummary(t, i18n.language, own.before_level, own.after_level)}
            />
          ) : (
            own.reason !== 'not_rated' && (
              <FactList
                facts={[
                  {
                    key: 'level',
                    icon: 'trending-up',
                    title: t('matches.results.approved.levelSoon')
                  }
                ]}
              />
            )
          ))}
        <section aria-labelledby={aboutId} {...stylex.props(screen.section)}>
          <SectionHeader title={t('statistics.detail.report.about')} level={2} id={aboutId} />
          <FactList aria-labelledby={aboutId} facts={facts} />
        </section>
        <MoreDetails detail={detail} locale={locale} name={name} />
      </div>
    </main>
  );
}

/** Closed by default: the levels of all players, the match strength, the facts and the history. */
function MoreDetails({
  detail,
  locale,
  name
}: {
  detail: GroupDetail;
  locale: string;
  name: (player: { display_name: string | null }) => string;
}) {
  const { t, i18n } = useTranslation();
  const stamp = (instant: string) =>
    formatResultMoment(instant, i18n.language, detail.timezone, {});
  const { matchup, confirmation, league, teams } = detail;
  return (
    <details>
      <summary {...stylex.props(result.summary)}>{t('statistics.detail.report.more')}</summary>
      <div {...stylex.props(screen.section)}>
        <Block title={t('statistics.detail.sections.teams')}>
          <p {...stylex.props(s.copy)}>
            {t(`statistics.detail.rating.state.${detail.rating_state}`)}
          </p>
          {(['team_a', 'team_b'] as const).map((side) => (
            <div key={side} {...stylex.props(s.team)}>
              <h3 {...stylex.props(s.teamLabel)}>{t(`matches.results.teams.${side}`)}</h3>
              {teams[side].map((player) => (
                <PlayerRatingCard
                  key={player.user_id}
                  player={player}
                  locale={locale}
                  name={name(player)}
                />
              ))}
            </div>
          ))}
        </Block>

        <Block title={t('statistics.detail.matchup.title')}>
          {matchup.reason === null &&
          matchup.team_a_strength !== null &&
          matchup.team_b_strength !== null &&
          matchup.team_a_expected !== null &&
          matchup.team_b_expected !== null ? (
            <>
              {(['team_a', 'team_b'] as const).map((side) => (
                <div key={side}>
                  <p {...stylex.props(s.copy)}>
                    {t('statistics.detail.matchup.strength', {
                      team: t(`matches.results.teams.${side}`),
                      value: formatLevel(
                        side === 'team_a' ? matchup.team_a_strength! : matchup.team_b_strength!,
                        locale
                      )
                    })}
                  </p>
                  <p {...stylex.props(s.copy)}>
                    {t('statistics.detail.matchup.expected', {
                      team: t(`matches.results.teams.${side}`),
                      value: formatPercentPoints(
                        (side === 'team_a' ? matchup.team_a_expected! : matchup.team_b_expected!) *
                          100,
                        locale
                      )
                    })}
                  </p>
                </div>
              ))}
              {matchup.upset && (
                <output aria-label={t('statistics.detail.matchup.upsetAria')}>
                  <StatusBadge tone="positive">{t('statistics.detail.matchup.upset')}</StatusBadge>
                </output>
              )}
            </>
          ) : (
            <p {...stylex.props(s.copy)}>
              {t(`statistics.detail.rating.absent.${matchup.reason ?? 'missing_evidence'}`)}
            </p>
          )}
        </Block>

        <Card>
          <dl {...stylex.props(s.facts)}>
            <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.summary.community')}</dt>
            <dd {...stylex.props(s.factValue)}>{detail.community.name}</dd>
            <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.summary.venue')}</dt>
            <dd {...stylex.props(s.factValue)}>
              {detail.venue_name}
              {detail.court_label && (
                <> · {t('statistics.detail.summary.court', { label: detail.court_label })}</>
              )}
            </dd>
            <dt {...stylex.props(s.factLabel)}>{t('statistics.history.title')}</dt>
            <dd {...stylex.props(s.factValue)}>
              <time dateTime={detail.played_at}>{stamp(detail.played_at)}</time>
            </dd>
            <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.summary.type')}</dt>
            <dd {...stylex.props(s.factValue)}>{t(`matches.type.${detail.match_type}`)}</dd>
            {league && (
              <>
                <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.summary.league')}</dt>
                <dd {...stylex.props(s.factValue)}>
                  {league.name} ·{' '}
                  {t(
                    league.eligible
                      ? 'statistics.detail.summary.leagueCounts'
                      : 'statistics.detail.summary.leagueNotCounted'
                  )}
                </dd>
              </>
            )}
          </dl>
          {detail.result.classification === 'incomplete' && (
            <p {...stylex.props(s.copy)}>{t('statistics.detail.incompleteNote')}</p>
          )}
        </Card>

        <Block title={t('statistics.detail.sections.confirmation')}>
          <p {...stylex.props(s.copy)}>
            {t('statistics.detail.confirmation.confirmedAt', {
              date: stamp(confirmation.confirmed_at)
            })}
          </p>
          <p {...stylex.props(s.copy)}>
            {t('statistics.detail.confirmation.effectiveAt', {
              date: stamp(confirmation.effective_at)
            })}
          </p>
          <p {...stylex.props(s.copy)}>
            {t('statistics.detail.confirmation.submittedBy', {
              name: name(detail.submitter),
              date: stamp(detail.submitter.submitted_at)
            })}
          </p>
        </Block>

        <Block title={t('statistics.detail.sections.timeline')}>
          <ol {...stylex.props(s.timeline)}>
            {detail.timeline.map((entry) => (
              <li key={`${entry.kind}-${entry.occurred_at}`}>
                <TimelineText entry={entry} stamp={stamp} />
              </li>
            ))}
          </ol>
        </Block>
      </div>
    </details>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} {...stylex.props(screen.section)}>
      <SectionHeader title={title} level={2} id={id} />
      <Card xstyle={s.block}>{children}</Card>
    </section>
  );
}

function TimelineText({
  entry,
  stamp: format
}: {
  entry: DetailTimelineEntry;
  stamp: (instant: string) => string;
}) {
  const { t } = useTranslation();
  const key =
    entry.kind === 'confirmed'
      ? entry.source === 'AUTO_48H'
        ? 'confirmedAuto'
        : 'confirmedManual'
      : entry.kind;
  return (
    <>
      <strong>
        {entry.kind === 'confirmed' && entry.source === 'ADMIN_OVERRIDE'
          ? t('matches.corrections.adminOverride')
          : t(`statistics.detail.timeline.${key}`, { version: entry.version })}
      </strong>
      {entry.actor && (
        <>
          {' '}
          {t('statistics.detail.timeline.by', {
            name: entry.actor.display_name ?? t('matches.results.unknownPlayer')
          })}
        </>
      )}
      <br />
      <time dateTime={entry.occurred_at} {...stylex.props(s.copy)}>
        {format(entry.occurred_at)}
      </time>
    </>
  );
}

function PlayerRatingCard({
  player,
  locale,
  name
}: {
  player: DetailPlayer;
  locale: string;
  name: string;
}) {
  const { t } = useTranslation();
  const { rating } = player;
  return (
    <div {...stylex.props(s.player)}>
      <h4 {...stylex.props(s.playerName)}>
        {name}
        {player.is_provisional && <ProvisionalBadge />}
      </h4>
      {rating.state === 'applied' &&
      rating.before_level !== null &&
      rating.after_level !== null &&
      rating.delta !== null &&
      rating.before_reliability !== null &&
      rating.after_reliability !== null &&
      rating.expected_score !== null ? (
        <dl {...stylex.props(s.facts)}>
          <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.rating.before')}</dt>
          <dd {...stylex.props(s.factValue)}>{formatLevel(rating.before_level, locale)}</dd>
          <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.rating.after')}</dt>
          <dd {...stylex.props(s.factValue)}>{formatLevel(rating.after_level, locale)}</dd>
          <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.rating.change')}</dt>
          <dd {...stylex.props(s.factValue)}>{formatSignedDelta(rating.delta, locale)}</dd>
          <dt {...stylex.props(s.factLabel)}>
            {t('statistics.history.ratingChange', { delta: '' }).trim()}
          </dt>
          <dd {...stylex.props(s.factValue)}>
            {t('statistics.detail.rating.reliability', {
              before: formatPercentPoints(rating.before_reliability, locale)
                .replace('%', '')
                .trim(),
              after: formatPercentPoints(rating.after_reliability, locale).replace('%', '').trim()
            })}
          </dd>
          <dt {...stylex.props(s.factLabel)}>{t('statistics.detail.summary.ratingKind')}</dt>
          <dd {...stylex.props(s.factValue)}>
            {t('statistics.detail.rating.expected', {
              value: formatFraction(rating.expected_score, locale)
            })}
          </dd>
        </dl>
      ) : (
        <p {...stylex.props(s.copy)}>
          {t(`statistics.detail.rating.absent.${rating.reason ?? 'missing_evidence'}`)}
        </p>
      )}
    </div>
  );
}
