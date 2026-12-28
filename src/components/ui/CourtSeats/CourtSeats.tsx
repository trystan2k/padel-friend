import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { styles as drawing } from '../CourtLineup/court-lineup.styles';
import { styles } from './court-seats.styles';

type CourtSeatsProps = {
  taken: 0 | 1 | 2 | 3 | 4;
  /** The first seat is the player's own. */
  you?: boolean;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

// Fill order. Seats do not show real sides or pairs.
const places = [
  ['left', 'top'],
  ['left', 'bottom'],
  ['right', 'top'],
  ['right', 'bottom']
] as const;

/**
 * Small top view of a court. Decorative: it never appears without a label that says how many places
 * are taken.
 */
export function CourtSeats({ taken, you = false, xstyle }: CourtSeatsProps) {
  return (
    <span aria-hidden="true" {...stylex.props(styles.court, xstyle)}>
      <span {...stylex.props(drawing.floor)} />
      <span {...stylex.props(drawing.wall, styles.wall)} />
      <span {...stylex.props(drawing.line, drawing.serviceLeft)} />
      <span {...stylex.props(drawing.line, drawing.serviceRight)} />
      <span {...stylex.props(drawing.line, drawing.centreLine)} />
      <span {...stylex.props(drawing.net)} />
      {places.map(([side, row], index) => {
        const state = index >= taken ? 'free' : you && index === 0 ? 'self' : 'taken';
        return (
          <span
            key={`${side}-${row}`}
            data-seat={state}
            {...stylex.props(styles.seat, styles[side], styles[row], styles[state])}
          />
        );
      })}
    </span>
  );
}
