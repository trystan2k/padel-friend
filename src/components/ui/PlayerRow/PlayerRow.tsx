import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { accessibilityStyles } from '../../accessibility.styles';
import { Avatar } from '../Avatar/Avatar';
import { styles } from './player-row.styles';

type PlayerRowProps = {
  /** Shown as the player's name, such as "You" or the fallback for a player without one. */
  name: string;
  /** The place in a queue. */
  position?: number;
  /** A line under the name. */
  note?: ReactNode;
  /** A badge under the name, such as `ProvisionalBadge`. */
  badge?: ReactNode;
  /** `text` is drawn ("3.82"); `spoken` is read ("level 3.82"). Null draws nothing. */
  level?: { text: string; spoken: string } | null;
  /** A control at the end of the row, such as the organizer's Remove. */
  action?: ReactNode;
  /** The caller's own row. */
  highlighted?: boolean;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | {
      /** `claim` is the place this player would take; `open` any other free place. */
      tone: 'claim' | 'open';
      avatarName?: never;
    }
  | {
      tone?: 'player' | 'self';
      /** The name behind the initials, when `name` is not the player's own. */
      avatarName?: string | null;
    }
);

/** One player in a list. The list and its rows' semantics belong to the caller. */
export function PlayerRow(props: PlayerRowProps) {
  const { name, position, note, badge, level, action, highlighted = false, xstyle } = props;
  return (
    <div {...stylex.props(styles.row, highlighted && styles.highlighted, xstyle)}>
      {position !== undefined && <span {...stylex.props(styles.position)}>{position}</span>}
      {props.tone === 'claim' || props.tone === 'open' ? (
        <Avatar tone={props.tone} />
      ) : (
        <Avatar
          tone={props.tone ?? (highlighted ? 'self' : 'player')}
          name={props.avatarName === undefined ? name : props.avatarName}
        />
      )}
      <div {...stylex.props(styles.text)}>
        <span {...stylex.props(styles.name, props.tone === 'open' && styles.freeName)}>{name}</span>
        {note && <span {...stylex.props(styles.note)}>{note}</span>}
        {badge}
      </div>
      {(level || action) && (
        <div {...stylex.props(styles.end)}>
          {level && (
            <span {...stylex.props(styles.level)}>
              <span aria-hidden="true">{level.text}</span>
              <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{level.spoken}</span>
            </span>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
