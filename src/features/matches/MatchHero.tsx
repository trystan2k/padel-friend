import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ComponentProps, ReactNode } from 'react';
import { CourtLineup } from '../../components/ui/CourtLineup/CourtLineup';
import { Icon, type IconName } from '../../components/ui/Icon/Icon';
import { matchHeroStyles as s } from './match-hero.styles';
import { pairedCourtStyles as court } from './paired-court.styles';
import { PairedCourt } from './PairedCourt';

/** The group as joined, or the two set pairs with their balance line. */
type HeroCourt =
  | ComponentProps<typeof CourtLineup>
  | { pairs: ComponentProps<typeof PairedCourt>['pairs'] };

/** The start time over the venue as the page's only `h1`, or the venue alone as text. */
type HeroTitle =
  | {
      /** On the `h1`, which can take focus. */
      headingId: string;
      startsAt: string;
      time: string;
    }
  | { headingId?: never; startsAt?: never; time?: never };

type MatchHeroProps = HeroTitle & {
  /** Such as "Tomorrow, Sat 28 Sep". */
  date: string;
  /** A `StatusBadge`. */
  pill?: ReactNode;
  venue: string;
  /** Such as "Until 12:00 · Autumn League". */
  details?: string;
  group?: {
    title: string;
    /** Such as "2 places left". */
    places?: string;
    court: HeroCourt;
  };
  insight?: { icon: IconName; text: string };
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

/** The dark card at the top of a match (frame o6etVb). All copy comes formatted from the caller. */
export function MatchHero({
  headingId,
  date,
  pill,
  startsAt,
  time,
  venue,
  details,
  group,
  insight,
  xstyle
}: MatchHeroProps) {
  const head = group && (
    <div {...stylex.props(s.line)}>
      <h2 {...stylex.props(s.groupTitle)}>{group.title}</h2>
      {group.places && <p {...stylex.props(s.places)}>{group.places}</p>}
    </div>
  );
  return (
    <div {...stylex.props(s.hero, xstyle)}>
      <div {...stylex.props(s.summary)}>
        <div {...stylex.props(s.line)}>
          <p {...stylex.props(s.date)}>{date}</p>
          {pill}
        </div>
        {headingId === undefined ? (
          <p {...stylex.props(s.heading)}>
            <span {...stylex.props(s.venue)}>{venue}</span>
          </p>
        ) : (
          <h1 id={headingId} tabIndex={-1} {...stylex.props(s.heading)}>
            <time dateTime={startsAt} {...stylex.props(s.time)}>
              {time}
            </time>{' '}
            <span {...stylex.props(s.venue)}>{venue}</span>
          </h1>
        )}
        {details && <p {...stylex.props(s.details)}>{details}</p>}
      </div>
      {group &&
        ('pairs' in group.court ? (
          <PairedCourt pairs={group.court.pairs} head={head} />
        ) : (
          <div {...stylex.props(court.group)}>
            {head}
            <CourtLineup {...group.court} />
          </div>
        ))}
      {insight && (
        <p {...stylex.props(court.balance)}>
          <span aria-hidden="true" {...stylex.props(court.balanceIcon)}>
            <Icon name={insight.icon} />
          </span>
          {insight.text}
        </p>
      )}
    </div>
  );
}
