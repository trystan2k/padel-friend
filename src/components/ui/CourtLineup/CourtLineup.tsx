import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Avatar } from '../Avatar/Avatar';
import { styles } from './court-lineup.styles';

/** All copy comes formatted from the caller. */
export type CourtPlace =
  | {
      free: true;
      label: string;
      /** The place this player would take; the label says so, such as "Your place". */
      claim?: boolean;
      /** Read instead of `label`, such as when a claimed place is not taken yet. */
      spokenName?: string;
    }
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
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | {
      /** Left and right of the net. */
      sides: readonly [CourtSide, CourtSide];
      list?: never;
    }
  | {
      sides: readonly [Pick<CourtSide, 'places'>, Pick<CourtSide, 'places'>];
      /** Names one list of four in joining order, for a group whose pairs are not set. */
      list: string;
    }
);

const placeKeys = ['top', 'bottom'] as const;

function PlayerPlace({ place }: { place: CourtPlace }) {
  const claim = place.free && place.claim;
  const self = !place.free && place.isSelf;
  return (
    <span {...stylex.props(styles.player, (self || claim) && styles.selfPlayer)}>
      {place.free ? (
        <Avatar tone={claim ? 'claim' : 'open'} />
      ) : (
        <Avatar tone={self ? 'self' : 'court'} name={place.name} />
      )}
      <span {...stylex.props(styles.label)}>
        <span {...stylex.props(styles.name, claim && styles.claimName)}>{place.label}</span>
        {!place.free && place.level && (
          <span {...stylex.props(styles.level)}> · {place.level.text}</span>
        )}
      </span>
    </span>
  );
}

function PlaceList({ label, places }: { label: string; places: readonly CourtPlace[] }) {
  return (
    <ul aria-label={label} {...stylex.props(styles.visuallyHidden)}>
      {places.map((place, index) => (
        <li key={index}>
          {place.free
            ? (place.spokenName ?? place.label)
            : [place.spokenName ?? place.label, place.level?.spoken].filter(Boolean).join(', ')}
        </li>
      ))}
    </ul>
  );
}

/**
 * Top view of a 20 × 10 m padel court. The drawing is hidden from assistive technology, which gets
 * one list per side with the full names, or one for the group with `list`.
 */
export function CourtLineup(props: CourtLineupProps) {
  const [left, right] = props.sides;
  return (
    <div {...stylex.props(styles.root, props.xstyle)}>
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
      {props.list === undefined ? (
        props.sides.map((side, column) => (
          <PlaceList
            key={column === 0 ? 'left' : 'right'}
            label={side.label}
            places={side.places}
          />
        ))
      ) : (
        <PlaceList label={props.list} places={[...left.places, ...right.places]} />
      )}
    </div>
  );
}
