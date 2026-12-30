import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { cloneElement, useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Card } from '../../components/ui/Card/Card';
import { CourtSeats } from '../../components/ui/CourtSeats/CourtSeats';
import { GlyphTile, type GlyphTileTone } from '../../components/ui/GlyphTile/GlyphTile';
import type { IconName } from '../../components/ui/Icon/Icon';
import { placeCardStyles as s } from './place-card.styles';

type Seats = Pick<ComponentProps<typeof CourtSeats>, 'taken' | 'you'> & {
  /** How many places are taken, for assistive technology. */
  label: string;
};

/** The court of the player's group, or a tile with an icon or a number. */
type PlaceMark =
  | { seats: Seats }
  | { tone: GlyphTileTone; icon: IconName }
  | { tone: GlyphTileTone; text: string };

type PlaceCardProps = {
  title: string;
  body?: ReactNode;
  mark?: PlaceMark;
  /** A secondary `Button` or `ButtonLink` with `size="sm"`; it fills the card's width. */
  action?: ReactElement<{ xstyle?: StyleXStyles }>;
  /** An id for the title, which can then take focus. */
  headingId?: string;
  /** Heading level in the caller's outline. */
  level: 2 | 3;
};

/** The player's place, the state of a request, or "Change of plans?" (frame EzZsJ). */
export function PlaceCard({ title, body, mark, action, headingId, level }: PlaceCardProps) {
  const ownId = useId();
  const titleId = headingId ?? ownId;
  const Heading = `h${level}` as const;
  return (
    <Card render={<section />} aria-labelledby={titleId} xstyle={s.card}>
      <div {...stylex.props(s.summary)}>
        <div {...stylex.props(s.text)}>
          <Heading id={titleId} tabIndex={headingId ? -1 : undefined} {...stylex.props(s.title)}>
            {title}
          </Heading>
          {body && <p {...stylex.props(s.body)}>{body}</p>}
        </div>
        {mark &&
          ('seats' in mark ? (
            <>
              <CourtSeats taken={mark.seats.taken} you={mark.seats.you} />
              <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{mark.seats.label}</span>
            </>
          ) : 'icon' in mark ? (
            <GlyphTile size="lg" tone={mark.tone} icon={mark.icon} />
          ) : (
            <GlyphTile size="lg" tone={mark.tone}>
              {mark.text}
            </GlyphTile>
          ))}
      </div>
      {action && cloneElement(action, { xstyle: s.action })}
    </Card>
  );
}
