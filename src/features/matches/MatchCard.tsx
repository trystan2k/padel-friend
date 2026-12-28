import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Children, cloneElement, isValidElement, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { CourtSeats } from '../../components/ui/CourtSeats/CourtSeats';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { capitalizeFirst } from '../../lib/capitalize-first';
import { relativeStart, startTime } from '../home/home-format';
import {
  matchNote,
  matchPills,
  matchSeats,
  seatLabel,
  type MatchCardContext,
  type MatchPill
} from './match-card-model';
import { styles as s } from './match-card.styles';
import type { MatchEventCard } from './match-contracts';

type MatchCardProps = {
  event: MatchEventCard;
  /** The list's server snapshot: every "now" on the card. */
  asOf: string;
  /** `next` is the dark card of the player's next match. */
  variant?: 'default' | 'next';
  context?: MatchCardContext;
  /** For a list without day headings. */
  dateInTime?: boolean;
  /** For a list with more than one timezone. */
  showZone?: boolean;
  /** One below the section heading around the card. */
  headingLevel?: 2 | 3;
  /** Up to two `Button` or `ButtonLink` elements with `size="sm"`, secondary first. They fill the row. */
  actions?: ReactNode;
  /** What went wrong with an action, announced above the buttons. */
  message?: string;
};

/** One match in a list (frame vkFDr). The venue links to the match and covers the card. */
export function MatchCard({
  event,
  asOf,
  variant = 'default',
  context = 'available',
  dateInTime = false,
  showZone = false,
  headingLevel = 3,
  actions,
  message
}: MatchCardProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const id = useId();
  const next = variant === 'next';
  const Heading = `h${headingLevel}` as const;
  const pills = matchPills(event, context, asOf);
  const note = matchNote(event, pills);
  const seats = matchSeats(event);
  const buttons = Children.toArray(actions);

  const level = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2
  });
  const price =
    event.price_minor !== null && event.currency !== null
      ? new Intl.NumberFormat(locale, { style: 'currency', currency: event.currency }).format(
          event.price_minor / 100
        )
      : null;
  // The next match says where to go, when that is known; other cards say level and price.
  const courtNote = next ? event.court_notes?.trim() : undefined;
  const group =
    next && event.caller_group_number
      ? t('matches.card.group', { number: event.caller_group_number })
      : undefined;
  const countdown =
    next && asOf ? relativeStart(asOf, event.starts_at, locale, event.timezone) : undefined;

  const inviter = event.caller_invitation?.inviter_name;
  // The name alone is ellipsized; its full text stays in the document.
  function invitedBy(name: string) {
    const [before, after] = t('matches.pills.invitedBy', { name: '\n' }).split('\n');
    return (
      <span>
        {before}
        <span {...stylex.props(s.inviter)}>{name}</span>
        {after}
      </span>
    );
  }
  const pillLabels: Record<MatchPill['key'], () => ReactNode> = {
    cancelled: () => t('matches.management.cancelled'),
    closed: () => t('matches.detail.registrationClosed'),
    reconfirm: () => t('matches.pills.reconfirm'),
    playing: () => t('matches.pills.youreIn'),
    reserve: () =>
      event.caller_reserve_position
        ? t('matches.pills.reservePlace', { position: event.caller_reserve_position })
        : t('matches.badges.reserve'),
    notPlaying: () => t('matches.badges.reserve_not_playing'),
    invited: () => (inviter ? invitedBy(inviter) : t('matches.badges.invited')),
    ranked: () => t('matches.competition.ranked'),
    organizer: () => t('matches.pills.organizer'),
    type: () => t(`matches.type.${event.event_type}`),
    approval: () => t('matches.pills.approval')
  };

  return (
    <article aria-labelledby={`${id}-venue`} {...stylex.props(s.card, next && s.next)}>
      <div {...stylex.props(s.summary)}>
        <div {...stylex.props(s.text)}>
          {countdown && (
            <p {...stylex.props(s.countdown, s.heroCopy)}>
              {capitalizeFirst(t('matches.card.countdown', countdown), locale)}
            </p>
          )}
          <span>
            <time dateTime={event.starts_at} {...stylex.props(s.time, next && s.nextTime)}>
              {dateInTime &&
                `${capitalizeFirst(
                  new Intl.DateTimeFormat(locale, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    timeZone: event.timezone
                  }).format(new Date(event.starts_at)),
                  locale
                )}, `}
              <span {...stylex.props(s.clock)}>
                {startTime(event.starts_at, locale, event.timezone)}
              </span>
            </time>
            {showZone && (
              <span {...stylex.props(s.zone, next && s.heroCopy)}>{event.timezone}</span>
            )}
          </span>
          <Heading id={`${id}-venue`} {...stylex.props(s.venue)}>
            <Link
              to="/matches/$eventId"
              params={{ eventId: event.event_id }}
              {...stylex.props(s.venueLink)}
            >
              {event.venue_name}
            </Link>
          </Heading>
          <p {...stylex.props(s.details, next && s.heroCopy)}>
            {courtNote || group ? (
              <span {...stylex.props(s.where)}>
                {courtNote && <span {...stylex.props(s.courtNote)}>{courtNote}</span>}
                {group && (
                  <span {...stylex.props(s.group)}>
                    {courtNote && ' · '}
                    {group}
                  </span>
                )}
              </span>
            ) : (
              <>
                {event.restriction_enabled && event.min_level !== null && event.max_level !== null
                  ? t('matches.card.level', {
                      range: `${level.format(event.min_level)}–${level.format(event.max_level)}`
                    })
                  : t('matches.card.anyLevel')}
                {price && (
                  <>
                    {' · '}
                    <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                      {t('matches.card.pricePerPlayer')}:{' '}
                    </span>
                    {price}
                  </>
                )}
              </>
            )}
          </p>
        </div>
        {seats && (
          <div {...stylex.props(s.places)}>
            <CourtSeats taken={seats.taken} you={seats.you} />
            <span {...stylex.props(s.placesLabel, next && s.nextPlacesLabel)}>
              {seatLabel(t, seats)}
            </span>
          </div>
        )}
      </div>
      {pills.length > 0 && (
        // Safari drops list semantics from a list without markers.
        // oxlint-disable-next-line jsx-a11y/no-redundant-roles
        <ul role="list" {...stylex.props(s.pills)}>
          {pills.map((pill) => (
            <li key={pill.key}>
              <StatusBadge tone={pill.tone} icon={pill.icon}>
                {pillLabels[pill.key]()}
                {pill.key === 'ranked' && event.league_name && (
                  <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                    , {event.league_name}
                  </span>
                )}
              </StatusBadge>
            </li>
          ))}
        </ul>
      )}
      {note && <p {...stylex.props(s.note, next && s.heroCopy)}>{t(`matches.detail.${note}`)}</p>}
      {message && (
        <p role="alert" {...stylex.props(s.note, next && s.heroCopy)}>
          {message}
        </p>
      )}
      {buttons.length > 0 && (
        <div {...stylex.props(s.actions)}>
          {buttons.map((button, index) => (
            <div key={index} {...stylex.props(s.action)}>
              {isValidElement<{ xstyle?: StyleXStyles }>(button)
                ? cloneElement(button, { xstyle: s.stretch })
                : button}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
