import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { LoadError } from '../../components/ui/LoadError/LoadError';
import { PlayerRow } from '../../components/ui/PlayerRow/PlayerRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatStrip, type Stat } from '../../components/ui/StatStrip/StatStrip';
import { StatusBadge, type StatusBadgeTone } from '../../components/ui/StatusBadge/StatusBadge';
import { textLinkProps } from '../../components/ui/TextLink/TextLink';
import type { IconName } from '../../components/ui/Icon/Icon';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { startTime } from '../home/home-format';
import { formatDisplayLevel } from '../player/rating-config';
import { GroupRow } from './GroupRow';
import { competitionPill, groupPlaces } from './match-court';
import type { MatchEventDetail } from './match-contracts';
import {
  closingDay,
  endTime,
  matchDay,
  otherZoneName,
  startedDay,
  weekdayDeadline
} from './match-detail-format';
import {
  averageLevel,
  canFormGroup,
  groupAverage,
  heroGroup,
  matchFacts,
  matchInsight,
  ownGroup,
  signUpClosed,
  type ForecastPlace,
  type MatchGroup,
  type MatchInsight,
  type MatchRosterGroups
} from './match-detail-model';
import { seats } from './match-model';
import { shortNames } from './match-pairs';
import type { MatchRosterEntry } from './match-registration-model';
import { MatchCommunityCard } from './MatchCommunityJoin';
import { MatchDetailsCard } from './MatchDetailsCard';
import { MatchHero } from './MatchHero';
import type { InvitationStage } from './match-invitation-stage';
import { matchOverviewStyles as s } from './match-overview.styles';
import { MatchWaitingFacts } from './MatchPlaceStatus';
import { courtPairs } from './PairedCourt';
import { answerEffect } from './place-request-rules';
import { usePlayerZone } from './use-player-zone';
import { VenueCard } from './VenueCard';

type MatchOverviewProps = {
  event: MatchEventDetail;
  /** Null when the roster could not be read. */
  groups: MatchRosterGroups | null;
  /** The caller's `accepted_order`, when they hold a confirmed place. */
  callerOrder: number | null;
  callerLevel: number | null;
  /** The caller holds a place, so nothing about getting one is said. */
  joined: boolean;
  /** The caller organizes the match, holds a place and it has not begun. */
  organizerPlays: boolean;
  /** The place a newcomer would get. */
  forecast: ForecastPlace | null;
  /** The caller can take that place with the button on this page. */
  canAct: boolean;
  /** The place is drawn as the caller's: they can take it, now or after joining the community. */
  showClaim: boolean;
  /** Set pairs are told to the players of the match and to its organizer only. */
  pairsVisible: boolean;
  /** The community card, for a members-only match the caller can't join yet. */
  communityName: string | null;
  /** The page is at its limit of registrations. */
  full: boolean;
  onRetry: () => void | Promise<void>;
  /** The organizer can remove players, which is done on the Players page. */
  canManagePlayers: boolean;
  /** The caller's request waits for the organizer: the page then tells that and little else. */
  waiting?: { requestedAt: string | null } | null;
  /** The caller's place or request and panels that need an answer, right below the hero. */
  children?: ReactNode;
  /** The organizer who doesn't play, after the facts. */
  role?: ReactNode;
  /** What matters less than the players and the place: after the venue. */
  afterVenue?: ReactNode;
  /** Set while the page tells an invitation: it then shows only what its frames have. */
  invitation?: InvitationStage | null;
  /** Who invited and what became of it, after the facts. */
  invitationFact?: ReactNode;
  /** Replaces "Request sent" on the waiting screen. */
  waitingTitle?: string;
};

/** Everything a player reads before deciding: when, where, with whom and under which terms. */
export function MatchOverview({
  event,
  groups,
  callerOrder,
  callerLevel,
  joined,
  organizerPlays,
  forecast,
  canAct,
  showClaim,
  pairsVisible,
  communityName,
  full,
  onRetry,
  canManagePlayers,
  waiting = null,
  children,
  role,
  afterVenue,
  invitation = null,
  invitationFact,
  waitingTitle
}: MatchOverviewProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const playerZone = usePlayerZone();
  const queueId = useId();
  const playingId = useId();
  const zone = event.timezone;
  const cancelled = event.status === 'cancelled';
  const closed = !cancelled && signUpClosed(event);
  // Frame iXRPp: no price, level range, closing time or terms once the match began.
  const started = !cancelled && event.is_past;
  const friendly = event.event_type === 'friendly';
  const level = (value: number) => formatDisplayLevel(value, locale);
  // A range reads "2.5–5.0": a second decimal only when the organizer set one.
  const bound = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2
  });
  const playerLevel = (value: number | null) =>
    value === null
      ? null
      : {
          text: level(value),
          spoken: t('home.nextMatch.spokenLevel', { level: level(value) })
        };
  const names = (players: MatchRosterEntry[]) =>
    shortNames(players, t('matchRegistration.roster.playerFallback'));

  const own = groups && !cancelled ? ownGroup(groups, callerOrder) : null;
  const hero = groups && !cancelled ? heroGroup(groups, callerOrder) : null;
  // What a yes would give a waiting player now; their claim on the court is a question.
  const effect = waiting ? answerEffect(event) : null;
  // The invited player sees their place on the court before they answer.
  const offered = invitation?.kind === 'invited' ? answerEffect(event) : null;
  const invitedClaim =
    offered !== null &&
    'group' in offered &&
    hero?.number === offered.group &&
    event.caller_eligibility !== 'ranked_members_only';
  // A place the organizer still has to grant is a question, before and after the answer.
  const unsure = {
    label: t('matchRegistration.waiting.claim'),
    spokenName: t('matchRegistration.waiting.claimSpoken')
  };
  const claim = invitedClaim
    ? event.caller_requires_approval
      ? unsure
      : { label: t('matches.detail.yourPlace') }
    : effect
      ? 'group' in effect && hero?.number === effect.group
        ? unsure
        : null
      : showClaim && forecast?.kind === 'group' && hero?.number === forecast.group
        ? { label: t('matches.detail.yourPlace') }
        : null;

  function court(group: MatchGroup): NonNullable<ComponentProps<typeof MatchHero>['group']> {
    const pairs = courtPairs(
      group.players.map((player) => ({
        display_name: player.display_name,
        level: player.display_level,
        is_self: player.accepted_order === callerOrder,
        pair: pairsVisible ? (player.planned_team ?? null) : null
      }))
    );
    const [first, second, third, fourth] = groupPlaces({
      t,
      locale,
      players: group.players,
      callerOrder,
      claim
    });
    const name = t('matches.card.group', { number: group.number });
    const mine = group.number === own?.number;
    const seatsLine =
      group.complete || group.placesLeft === 0
        ? // Frames c27ucrt, YpxUC: the accepted invitee and the organizer read "Full".
          t(
            `matches.seats.${mine && invitation?.kind !== 'in' && !organizerPlays ? 'playing' : 'full'}`
          )
        : t('matches.seats.placesLeft', { count: group.placesLeft });
    return {
      ...(started
        ? mine
          ? { title: t('matches.detail.yourGroup'), places: name }
          : { title: name }
        : { title: name, places: seatsLine }),
      court: pairs
        ? { pairs }
        : {
            list: t('matches.detail.groupPlayers', { number: group.number }),
            sides: [{ places: [first, second] }, { places: [third, fourth] }]
          }
    };
  }

  const heroCourt = hero ? court(hero) : undefined;
  const paired = heroCourt !== undefined && 'pairs' in heroCourt.court;

  function insightLine(insight: MatchInsight | null): { icon: IconName; text: string } | undefined {
    switch (insight?.kind) {
      case 'your_group':
      case 'with_you':
      case 'group_average':
        return {
          icon: 'scale',
          text: t(
            `matches.detail.insight.${insight.kind === 'your_group' ? 'yourGroup' : insight.kind === 'with_you' ? 'withYou' : 'groupAverage'}`,
            { average: level(insight.average) }
          )
        };
      case 'close_to_you':
        return {
          icon: 'scale',
          text: t('matches.detail.insight.closeToYou', {
            average: level(insight.average),
            level: level(insight.level)
          })
        };
      case 'fill':
        return {
          icon: 'users',
          text: t(`matches.detail.insight.${insight.others === 0 ? 'fillYou' : 'fillOneMore'}`)
        };
      case 'queue_only':
        // With no group to wait for, the bar says so instead.
        if (!canFormGroup(event.maximum_registrations ?? null)) return undefined;
        return {
          icon: 'hourglass',
          text:
            insight.waiting === 0
              ? t('matches.detail.insight.queueEmpty')
              : t('matches.detail.insight.queue', { count: insight.waiting })
        };
      // `PairedCourt` draws the balance of set pairs itself.
      default:
        return undefined;
    }
  }

  function waitingInsight(
    answer: NonNullable<typeof effect>
  ): NonNullable<ReturnType<typeof insightLine>> {
    if (answer.kind === 'full') return { icon: 'users', text: t('matches.detail.action.limit') };
    if (answer.kind !== 'reserve')
      return { icon: 'hourglass', text: t('matchRegistration.waiting.insight') };
    return {
      icon: 'list-ordered',
      text: answer.canFormGroup
        ? t('matchRegistration.waiting.insightReserve')
        : t('matches.detail.action.noGroup')
    };
  }

  // An invitation shows the group's average, also in a friendly match, when every level is known.
  function invitationInsight(): ReturnType<typeof insightLine> {
    if (!hero) return undefined;
    if (invitation?.kind === 'declined' && !hero.complete) {
      const count = (['one', 'two', 'three'] as const)[hero.players.length - 1];
      if (count) return { icon: 'users', text: t(`matches.invitations.waiting.${count}`) };
    }
    if (hero.players.length === 0) return undefined;
    const levels = hero.players.map((player) => player.display_level);
    const kind = own ? 'your_group' : invitedClaim ? 'with_you' : 'group_average';
    const average = averageLevel(kind === 'with_you' ? [...levels, callerLevel] : levels);
    return average === null ? undefined : insightLine({ kind, average });
  }

  // Frames fRHJZ, YpxUC: the organizer reads the group's average once it is complete, as anyone's.
  function forOrganizer(found: MatchInsight | null): MatchInsight | null {
    if (!organizerPlays || found?.kind !== 'your_group') return found;
    return own?.complete ? { ...found, kind: 'group_average' } : null;
  }

  const insight = effect
    ? waitingInsight(effect)
    : invitation && !paired
      ? invitationInsight()
      : groups && !cancelled && !paired
        ? insightLine(
            forOrganizer(
              matchInsight({
                friendly,
                callerLevel,
                own,
                hero,
                forecast,
                canAct,
                registrationOpen: event.registration_open,
                waiting: groups.queue.length
              })
            )
          )
        : undefined;

  const pill = ((): { tone: StatusBadgeTone; icon: IconName; text: string } => {
    if (cancelled) return { tone: 'neutral', icon: 'ban', text: t('matches.management.cancelled') };
    if (waiting)
      return { tone: 'warning', icon: 'hourglass', text: t('matchRegistration.waiting.pill') };
    if (!started) {
      if (invitation?.kind === 'invited')
        return { tone: 'highlight', icon: 'mail', text: t('matches.invitations.pill.invited') };
      if (invitation?.kind === 'in')
        return { tone: 'positive', icon: 'circle-check', text: t('matches.invitations.pill.in') };
      if (closed) return { tone: 'neutral', icon: 'lock', text: t('matches.detail.pill.closed') };
      if (own && !own.complete && own.placesLeft > 0)
        return {
          tone: 'warning',
          icon: 'hourglass',
          text: t('matches.detail.pill.needs', { count: own.placesLeft })
        };
      if (invitation?.kind === 'declined')
        return { tone: 'neutral', icon: 'x', text: t('matches.invitations.pill.declined') };
      if (full) return { tone: 'neutral', icon: 'users', text: t('matches.seats.full') };
    }
    return competitionPill(t, event);
  })();

  const zoneNote = otherZoneName(event.starts_at, locale, zone, playerZone);
  const end = endTime(event.starts_at, event.duration_minutes, locale, zone);
  const kind = friendly
    ? t('matches.detail.justForFun')
    : event.competition_status === 'ranked'
      ? event.league_name
      : t('matches.detail.competitive');
  const details = [end && t('matches.detail.until', { time: end }), kind, zoneNote]
    .filter(Boolean)
    .join(' · ');

  const money = (price: { minor: number; currency: string }) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: price.currency }).format(
      price.minor / 100
    );
  const { price: matchPrice } = matchFacts(event);

  function facts(): Stat[] {
    const found = matchFacts(event);
    // An invitation always says until when to answer, also when the match is full.
    const values = invitation
      ? { ...found, last: { kind: 'closes' as const, at: event.registration_cutoff_at } }
      : found;
    const levelFact = {
      value: values.level
        ? `${bound.format(values.level.min)}–${bound.format(values.level.max)}`
        : t('matches.detail.facts.any'),
      // An open range has its own label: "Todos niveles", short enough for a narrow column.
      label: t(`matches.detail.facts.${values.level ? 'level' : 'anyLevel'}`)
    };
    const price = values.price
      ? [
          {
            value: money(values.price),
            unbroken: true,
            label: t('matches.detail.facts.perPlayer')
          }
        ]
      : [];
    if (values.last.kind === 'players')
      return [
        { value: String(values.last.count), label: t('matches.detail.facts.playing') },
        levelFact,
        ...price
      ];
    const closing = closingDay(event.as_of, values.last.at, locale, zone);
    // A narrow column may break between the day and the time, never inside "22:30 PM" or a date.
    const whole = (text: string) => text.replace(/\s/gu, '\u00a0');
    const when = (day: string, time: string) => ({
      value: `${whole(day)} ${whole(time)}`,
      unbroken: true
    });
    return [
      levelFact,
      ...price,
      invitation && closed
        ? {
            // The deadline ends in the time: what precedes it is the day.
            ...when(
              weekdayDeadline(event.as_of, values.last.at, locale, zone).slice(
                0,
                -closing.time.length - 1
              ),
              closing.time
            ),
            label: t('matches.detail.facts.closed')
          }
        : closing.day === 'date'
          ? {
              ...when(capitalizeFirst(closing.date, locale), closing.time),
              label: t('matches.detail.facts.closes')
            }
          : {
              value: whole(closing.time),
              unbroken: true,
              label: t(`matches.detail.facts.closes_${closing.day}`)
            }
    ];
  }

  const organizer = event.creator_name?.trim().split(/\s+/u)[0];
  const open = !cancelled && !closed && !joined;
  const approval = open && event.caller_requires_approval;
  const range = matchFacts(event).level !== null && callerLevel !== null;
  const reason =
    event.caller_eligibility === 'nonmember'
      ? t('matches.detail.approval.guests')
      : event.caller_eligibility === 'out_of_range'
        ? range
          ? t('matches.detail.approval.outside', { level: level(callerLevel) })
          : undefined
        : range
          ? t('matches.detail.approval.inside', { level: level(callerLevel) })
          : undefined;
  const levelChanges =
    open && event.event_type === 'competitive' && event.competition_status === 'unranked';

  const queueClaim = showClaim && forecast?.kind === 'reserve' ? forecast.position : null;
  const queue = !cancelled && groups ? groups.queue : [];
  const others =
    groups && !cancelled
      ? [...groups.complete, ...(groups.filling ? [groups.filling] : [])].filter(
          (group) => group.number !== hero?.number && group.players.length > 0
        )
      : [];

  const playersPage = { to: '/matches/$eventId/players', params: { eventId: event.event_id } };
  // With a single group there is no "Also playing": the page still leads to the full list.
  const listed =
    groups !== null &&
    !cancelled &&
    groups.complete.length +
      (groups.filling?.players.length ?? 0) +
      groups.queue.length +
      groups.notPlaying.length +
      (canManagePlayers ? groups.awaiting.length : 0) >
      0;

  return (
    <>
      <MatchHero
        headingId="match-detail-heading"
        date={capitalizeFirst(
          started
            ? (startedDay(event.as_of, event.starts_at, locale, zone) ??
                t('matches.detail.startedToday'))
            : matchDay(event.as_of, event.starts_at, locale, zone),
          locale
        )}
        pill={
          <StatusBadge tone={pill.tone} icon={pill.icon}>
            {pill.text}
          </StatusBadge>
        }
        startsAt={event.starts_at}
        time={startTime(event.starts_at, locale, zone)}
        venue={event.venue_name}
        details={details || undefined}
        group={heroCourt}
        insight={insight}
      />
      {children}
      {!cancelled && !groups && (
        <LoadError
          title={t('matches.detail.playersUnavailable')}
          headingLevel={2}
          afterAction
          onRetry={onRetry}
        />
      )}
      {communityName !== null && <MatchCommunityCard name={communityName} />}
      {!cancelled && !started && (!joined || invitation || organizerPlays) && (
        <StatStrip facts={facts()} />
      )}
      {invitationFact}
      {waiting && (
        <MatchWaitingFacts
          event={event}
          organizer={organizer}
          requestedAt={waiting.requestedAt}
          title={waitingTitle}
        />
      )}
      {role}
      {!waiting && (approval || (levelChanges && !invitation)) && (
        <ListCard>
          {[
            ...(approval
              ? [
                  <ListRow
                    key="approval"
                    isStatic
                    tone="green"
                    icon="user-check"
                    title={
                      organizer
                        ? t('matches.detail.approval.named', { name: organizer })
                        : t('matches.detail.approval.organizer')
                    }
                    meta={reason}
                  />
                ]
              : []),
            ...(levelChanges && !invitation
              ? [
                  <ListRow
                    key="level"
                    isStatic
                    icon="trending-up"
                    title={t('matches.detail.approval.levelChanges')}
                    meta={t('matches.detail.approval.leagueUnchanged')}
                  />
                ]
              : [])
          ]}
        </ListCard>
      )}
      {(queue.length > 0 || queueClaim !== null) && (
        <section aria-labelledby={queueId} {...stylex.props(s.section)}>
          <SectionHeader
            id={queueId}
            level={2}
            title={t('matchRegistration.roster.reserveTitle')}
          />
          <ListCard render={<ol />}>
            {[
              ...queue.map((player, index) => {
                const self = player.accepted_order === callerOrder;
                return (
                  <PlayerRow
                    key={player.accepted_order}
                    position={player.reserve_position ?? index + 1}
                    name={
                      self
                        ? t('matchRegistration.roster.you')
                        : (player.display_name ?? t('matchRegistration.roster.playerFallback'))
                    }
                    avatarName={player.display_name}
                    level={playerLevel(player.display_level)}
                    highlighted={self}
                  />
                );
              }),
              ...(queueClaim !== null
                ? [
                    <PlayerRow
                      key="claim"
                      tone="claim"
                      position={queueClaim}
                      name={t('matches.detail.yourPlace')}
                      level={playerLevel(callerLevel)}
                    />
                  ]
                : [])
            ]}
          </ListCard>
        </section>
      )}
      {others.length > 0 && (
        <section aria-labelledby={playingId} {...stylex.props(s.section)}>
          <SectionHeader
            id={playingId}
            level={2}
            title={t('matches.detail.alsoPlaying')}
            link={
              <Link {...playersPage} {...textLinkProps()}>
                {t('matches.detail.allPlayers')}
              </Link>
            }
          />
          <ListCard>
            {others.map((group) => {
              const average = friendly ? null : groupAverage(group);
              return (
                <GroupRow
                  key={group.number}
                  title={
                    average === null
                      ? t('matches.card.group', { number: group.number })
                      : t('matches.detail.groupAverage', {
                          number: group.number,
                          average: level(average)
                        })
                  }
                  names={names(group.players)}
                  taken={seats(group.players.length)}
                  seatsLabel={t('matches.detail.seatsTaken', { count: group.players.length })}
                  you={group.players.some((player) => player.accepted_order === callerOrder)}
                  render={<Link {...playersPage} hash={`group-${group.number}`} />}
                />
              );
            })}
          </ListCard>
        </section>
      )}
      {listed && !waiting && !invitation && others.length === 0 && (
        <ListCard>
          <ListRow
            icon="users"
            title={t('matches.detail.allPlayers')}
            render={<Link {...playersPage} />}
          />
        </ListCard>
      )}
      {!invitation && (
        <VenueCard
          level={2}
          name={event.venue_name}
          address={event.venue_address}
          photoUrl={event.photo_url}
          directions={{
            href: event.maps_url,
            label: t('matches.detail.viewCourtLocationFor', { venue: event.venue_name })
          }}
        />
      )}
      {afterVenue}
      {!started && !waiting && !invitation && (
        <MatchDetailsCard
          event={event}
          price={
            joined && !cancelled && matchPrice
              ? t('matches.detail.details.perPlayer', { price: money(matchPrice) })
              : null
          }
        />
      )}
    </>
  );
}
