import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Avatar } from '../Avatar/Avatar';
import { styles } from './court-lineup.styles';

/** All copy comes formatted from the caller. */
export type CourtPlace =
  | { free: true; label: string }
  | {
      free?: false;
      /** Shown on the court, such as "You" or "Ana". */
      label: string;
      /** Read instead of `label`, such as the full name. */
      spokenName?: string;
      /** The player's name, for the initials. */
      name: string | null;
      /** `text` is drawn ("3.82"); `spoken` is read ("level 3.82"). */
      level?: { text: string; spoken: string };
      isSelf?: boolean;
    };

export type CourtSide = {
  /** Names the side's list, such as "Your side". */
  label: string;
  places: readonly [CourtPlace, CourtPlace];
};

type CourtLineupProps = {
  /** Left and right of the net. */
  sides: readonly [CourtSide, CourtSide];
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

const placeKeys = ['top', 'bottom'] as const;

function PlayerPlace({ place }: { place: CourtPlace }) {
  const self = !place.free && place.isSelf;
  return (
    <span {...stylex.props(styles.player, self && styles.selfPlayer)}>
      {place.free ? (
        <Avatar tone="open" />
      ) : (
        <Avatar tone={self ? 'self' : 'court'} name={place.name} />
      )}
      <span {...stylex.props(styles.label)}>
        <span {...stylex.props(styles.name)}>{place.label}</span>
        {!place.free && place.level && (
          <span {...stylex.props(styles.level)}> · {place.level.text}</span>
        )}
      </span>
    </span>
  );
}

/**
 * Top view of a 20 × 10 m padel court. The drawing is hidden from assistive technology, which gets
 * one list per side with the full names.
 */
export function CourtLineup({ sides, xstyle }: CourtLineupProps) {
  const [left, right] = sides;
  return (
    <div {...stylex.props(styles.root, xstyle)}>
      <div aria-hidden="true" {...stylex.props(styles.court)}>
        <span {...stylex.props(styles.floor)} />
        <span {...stylex.props(styles.wall)} />
        <span {...stylex.props(styles.line, styles.serviceLeft)} />
        <span {...stylex.props(styles.line, styles.serviceRight)} />
        <span {...stylex.props(styles.line, styles.centreLine)} />
        <span {...stylex.props(styles.net)} />
        {[left, right].map((side, column) => (
          <div
            key={column === 0 ? 'left' : 'right'}
            {...stylex.props(styles.half, column === 0 ? styles.leftHalf : styles.rightHalf)}
          >
            {side.places.map((place, index) => (
              <PlayerPlace key={placeKeys[index]} place={place} />
            ))}
          </div>
        ))}
      </div>
      {sides.map((side, column) => (
        <ul
          key={column === 0 ? 'left' : 'right'}
          aria-label={side.label}
          {...stylex.props(styles.visuallyHidden)}
        >
          {side.places.map((place, index) => (
            <li key={placeKeys[index]}>
              {place.free
                ? place.label
                : [place.spokenName ?? place.label, place.level?.spoken].filter(Boolean).join(', ')}
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
