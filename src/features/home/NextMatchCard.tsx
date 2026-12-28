import * as stylex from '@stylexjs/stylex';
import { Fragment, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui/Avatar/Avatar';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { CourtLineup, type CourtPlace } from '../../components/ui/CourtLineup/CourtLineup';
import { Icon } from '../../components/ui/Icon/Icon';
import { IconButtonAnchor } from '../../components/ui/IconButton/IconButtonLink';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { waitingFor } from '../matches/match-model';
import { shortNames } from '../matches/match-pairs';
import { courtPairs, PairedCourt } from '../matches/PairedCourt';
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

function LineUp({ event }: { event: HomeNextMatch }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const lineUp = event.line_up;
  if (lineUp.status === 'reserve')
    return (
      <p {...stylex.props(s.reserve)}>
        {waitingFor({ playing: event.playing_count, maximum: event.maximum_registrations }) ===
        'group'
          ? t('home.nextMatch.filling')
          : t('home.nextMatch.reserve', { position: lineUp.position })}
      </p>
    );
  if (lineUp.status === 'not_playing')
    return <p {...stylex.props(s.reserve)}>{t('home.nextMatch.notPlaying')}</p>;
  if (lineUp.status !== 'playing') return null;
  const players = [...lineUp.players].sort((a, b) => Number(b.is_self) - Number(a.is_self));
  const names = shortNames(players, t('home.ranking.unnamed'));
  const nameOf = (player: HomeLineUpPlayer) =>
    player.is_self ? t('home.nextMatch.you') : names[players.indexOf(player)]!;
  const levelOf = (player: HomeLineUpPlayer) =>
    player.level === null ? null : formatDisplayLevel(player.level, locale);
  const pairs = courtPairs(players);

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

  return <PairedCourt pairs={pairs} />;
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
  ].filter((detail) => typeof detail === 'string');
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
          {courtNotes}
          {details.map((detail, index) => (
            <Fragment key={detail}>
              {(index > 0 || courtNotes) && '\u00a0· '}
              <span {...stylex.props(s.unit)}>{detail}</span>
            </Fragment>
          ))}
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
