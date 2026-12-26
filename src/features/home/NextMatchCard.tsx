import * as stylex from '@stylexjs/stylex';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui/Avatar/Avatar';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { CourtLineup, type CourtPlace } from '../../components/ui/CourtLineup/CourtLineup';
import { Icon } from '../../components/ui/Icon/Icon';
import { IconButtonAnchor } from '../../components/ui/IconButton/IconButtonLink';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { pairBalance } from '../matches/match-pairs';
import { formatDisplayLevel } from '../player/rating-config';
import type { HomeLineUpPlayer, HomeNextMatch } from './home-contracts';
import { relativeStart, startTime, zoneName } from './home-format';
import { nextMatchStyles as s } from './next-match-card.styles';

type NextMatchCardProps =
  | {
      variant: 'planned';
      event: HomeNextMatch;
      asOf: string;
      /** The selected community's zone, null when unknown. */
      timezone: string | null;
    }
  | {
      variant: 'none';
      title: string;
      sentence: string;
      /** A secondary `md` `ButtonLink` styled with `nextMatchStyles.action`. */
      action: ReactElement;
      playerName: string | null;
    };

/** Frame Ki9BG, variants `planned` (XzhyB, DwIVy, N7mMw) and `none` (ANDPY). */
export function NextMatchCard(props: NextMatchCardProps) {
  return props.variant === 'planned' ? <Planned {...props} /> : <None {...props} />;
}

function None({
  title,
  sentence,
  action,
  playerName
}: Extract<NextMatchCardProps, { variant: 'none' }>) {
  const { t } = useTranslation();
  const free: CourtPlace = { free: true, label: t('home.nextMatch.free') };
  return (
    <article aria-labelledby="home-no-match-title" {...stylex.props(s.card)}>
      <div {...stylex.props(s.summary)}>
        <h3 id="home-no-match-title" {...stylex.props(s.heading)}>
          {title}
        </h3>
        <p {...stylex.props(s.copy)}>{sentence}</p>
      </div>
      <CourtLineup
        sides={[
          {
            label: t('home.nextMatch.yourSide'),
            places: [{ label: t('home.nextMatch.you'), name: playerName, isSelf: true }, free]
          },
          { label: t('home.nextMatch.otherSide'), places: [free, free] }
        ]}
      />
      {action}
    </article>
  );
}

/** First names on the card; the full name when two players share one. */
function shortNames(players: HomeLineUpPlayer[], unnamed: string): string[] {
  const full = players.map((player) => player.display_name?.trim() || unnamed);
  const first = full.map((name) => name.split(/\s+/u)[0] ?? name);
  return first.map((name, index) =>
    first.filter((other) => other === name).length > 1 ? full[index]! : name
  );
}

type Pairs = [[HomeLineUpPlayer, HomeLineUpPlayer], [HomeLineUpPlayer, HomeLineUpPlayer]];

/** The two set pairs, the caller's first with the caller leading; null unless all four have one. */
function pairsOf(players: HomeLineUpPlayer[]): Pairs | null {
  const ordered = [...players].sort((a, b) => Number(b.is_self) - Number(a.is_self));
  const self = ordered[0];
  if (!self?.pair) return null;
  const [me, partner, ...extra] = ordered.filter((player) => player.pair === self.pair);
  const [third, fourth, ...more] = ordered.filter(
    (player) => player.pair !== null && player.pair !== self.pair
  );
  if (!me || !partner || !third || !fourth || extra.length > 0 || more.length > 0) return null;
  return [
    [me, partner],
    [third, fourth]
  ];
}

function LineUp({ event }: { event: HomeNextMatch }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const lineUp = event.line_up;
  if (lineUp.status === 'reserve')
    return (
      <p {...stylex.props(s.reserve)}>
        {t('home.nextMatch.reserve', { position: lineUp.position })}
      </p>
    );
  if (lineUp.status !== 'playing') return null;
  const players = [...lineUp.players].sort((a, b) => Number(b.is_self) - Number(a.is_self));
  const names = shortNames(players, t('home.ranking.unnamed'));
  const nameOf = (player: HomeLineUpPlayer) =>
    player.is_self ? t('home.nextMatch.you') : names[players.indexOf(player)]!;
  const levelOf = (player: HomeLineUpPlayer) =>
    player.level === null ? null : formatDisplayLevel(player.level, locale);
  const pairs = pairsOf(players);

  if (!pairs)
    return (
      <ul aria-label={t('home.nextMatch.players')} {...stylex.props(s.players)}>
        {players.map((player, index) => (
          // The group is a fixed set of four with no ids.
          <li key={index} {...stylex.props(s.player)}>
            <Avatar tone={player.is_self ? 'self' : 'court'} name={player.display_name} />
            <span {...stylex.props(s.playerName)}>{nameOf(player)}</span>
            {levelOf(player) !== null && (
              <span {...stylex.props(s.playerLevel)}>{levelOf(player)}</span>
            )}
          </li>
        ))}
      </ul>
    );

  const place = (player: HomeLineUpPlayer): CourtPlace => {
    const level = levelOf(player);
    return {
      label: nameOf(player),
      spokenName: player.is_self ? undefined : (player.display_name ?? undefined),
      name: player.display_name,
      isSelf: player.is_self,
      ...(level !== null && {
        level: { text: level, spoken: t('home.nextMatch.spokenLevel', { level }) }
      })
    };
  };
  const [mine, theirs] = pairs;
  const balance = pairBalance([mine[0].level, mine[1].level], [theirs[0].level, theirs[1].level]);
  return (
    <>
      <CourtLineup
        sides={[
          {
            label: t('home.nextMatch.yourSide'),
            places: [place(mine[0]), place(mine[1])]
          },
          {
            label: t('home.nextMatch.otherSide'),
            places: [place(theirs[0]), place(theirs[1])]
          }
        ]}
      />
      {balance && (
        <p {...stylex.props(s.balance)}>
          <span aria-hidden="true" {...stylex.props(s.balanceIcon)}>
            <Icon name="scale" />
          </span>
          {balance.even
            ? t('home.nextMatch.evenMatch', {
                level: formatDisplayLevel(balance.overall, locale)
              })
            : t('home.nextMatch.pairAverages', {
                yours: formatDisplayLevel(balance.teamA, locale),
                theirs: formatDisplayLevel(balance.teamB, locale)
              })}
        </p>
      )}
    </>
  );
}

function Planned({ event, asOf, timezone }: Extract<NextMatchCardProps, { variant: 'planned' }>) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const headingId = `home-next-${event.event_id}`;
  const { day, relative } = relativeStart(asOf, event.starts_at, locale, event.timezone);
  const fullGroup = event.line_up.status === 'playing';
  const details = [
    event.line_up.status === 'playing' &&
      t('home.nextMatch.group', { number: event.line_up.group }),
    fullGroup
      ? t('home.nextMatch.fullGroup')
      : t('home.nextMatch.playing', { count: event.playing_count + event.reserve_count })
  ]
    .filter(Boolean)
    .join(' · ');
  const courtNotes = event.court_notes?.trim();

  return (
    <article aria-labelledby={headingId} {...stylex.props(s.card)}>
      <div {...stylex.props(s.summary)}>
        <div {...stylex.props(s.top)}>
          <p {...stylex.props(s.when)}>{t('home.nextMatch.when', { day, relative })}</p>
          {event.competition_status === 'ranked' && (
            <StatusBadge tone="highlight" icon="star">
              {t('matches.competition.ranked')}
            </StatusBadge>
          )}
        </div>
        <p {...stylex.props(s.time)}>
          <time dateTime={event.starts_at}>
            {startTime(event.starts_at, locale, event.timezone)}
          </time>
          {event.timezone !== timezone && (
            <span {...stylex.props(s.zone)}>
              {zoneName(event.starts_at, locale, event.timezone)}
            </span>
          )}
        </p>
        <h3 id={headingId} {...stylex.props(s.venue)}>
          {event.venue_name}
        </h3>
        <p {...stylex.props(s.details)}>
          {courtNotes && <span {...stylex.props(s.courtNotes)}>{courtNotes}</span>}
          <span>{courtNotes ? `· ${details}` : details}</span>
        </p>
      </div>
      <LineUp event={event} />
      <div {...stylex.props(s.actions)}>
        <ButtonLink
          to="/matches/$eventId"
          params={{ eventId: event.event_id }}
          aria-describedby={headingId}
          variant="secondary"
          size="md"
          xstyle={[s.action, s.openAction]}
        >
          {t('home.nextMatch.open')}
        </ButtonLink>
        {event.maps_url && (
          <IconButtonAnchor
            href={event.maps_url}
            target="_blank"
            rel="noopener noreferrer"
            label={t('home.nextMatch.directions', { venue: event.venue_name })}
            icon={<Icon name="navigation" />}
            xstyle={s.action}
          />
        )}
      </div>
    </article>
  );
}
