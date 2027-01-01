import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactElement } from 'react';
import { accessibilityStyles } from '../../accessibility.styles';
import { Avatar } from '../Avatar/Avatar';
import { Icon } from '../Icon/Icon';
import { styles } from './rank-row.styles';

type RankRowProps = {
  /** The place as drawn, such as "4". */
  place: string;
  /** The place as read out, such as "Place 4, shared". */
  placeLabel: string;
  /** Places moved since the last ranking; left out when unchanged or new. */
  movement?: {
    direction: 'up' | 'down';
    /** Places moved, formatted. */
    places: string;
    /** "Up 2 places". */
    label: string;
  };
  /** As shown, with "(you)" for the viewer. */
  name: string;
  /** For the initials: the name without "(you)". */
  avatarName: string | null;
  note?: string;
  /** What orders the list: the level, or the wins. */
  value: string;
  self?: boolean;
  /** The router `Link`, without children or styles: the whole row becomes that link. */
  render?: ReactElement<Record<string, unknown>>;
  /** Layout only. */
  xstyle?: StyleXStyles;
};

/** Frame texFj: one row of a ranking. Put it in an ordered list (`ListCard render={<ol />}`). */
export function RankRow({
  place,
  placeLabel,
  movement,
  name,
  avatarName,
  note,
  value,
  self = false,
  render,
  xstyle
}: RankRowProps) {
  return useRender({
    defaultTagName: 'div',
    render,
    props: {
      ...stylex.props(styles.row, self && styles.self, xstyle),
      children: (
        <>
          <span {...stylex.props(styles.place)}>
            <span aria-hidden="true" {...stylex.props(styles.placeNumber)}>
              {place}
            </span>
            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{placeLabel}</span>
            {movement && (
              <>
                <span
                  aria-hidden="true"
                  {...stylex.props(
                    styles.movement,
                    movement.direction === 'down' ? styles.down : self ? styles.upSelf : styles.up
                  )}
                >
                  <span {...stylex.props(styles.movementIcon)}>
                    <Icon name={movement.direction === 'up' ? 'arrow-up' : 'arrow-down'} />
                  </span>
                  {movement.places}
                </span>
                <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{movement.label}</span>
              </>
            )}
          </span>
          <Avatar name={avatarName} tone={self ? 'self' : 'player'} />
          <span {...stylex.props(styles.text)}>
            <span {...stylex.props(styles.name, self && styles.nameSelf)}>{name}</span>
            {note && <span {...stylex.props(styles.note, self && styles.noteSelf)}>{note}</span>}
          </span>
          <span {...stylex.props(styles.value)}>{value}</span>
        </>
      )
    }
  });
}
