import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { playerInitials } from '../../../lib/player-initials';
import { Icon } from '../Icon/Icon';
import { styles } from './avatar.styles';

type AvatarProps = {
  size?: 'md' | 'lg';
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | {
      /** A free place: dashed ring with a plus. */
      tone: 'open';
      name?: never;
    }
  | {
      /** The free place this player would take: dashed lime ring with a plus. */
      tone: 'claim';
      name?: never;
    }
  | {
      /** `court` is the neutral player on the dark green card. */
      tone?: 'player' | 'self' | 'court';
      name: string | null;
    }
);

/** Decorative: the name next to it is the accessible text. */
export function Avatar({ name, size = 'md', tone = 'player', xstyle }: AvatarProps) {
  return (
    <span aria-hidden="true" {...stylex.props(styles.avatar, styles[size], styles[tone], xstyle)}>
      {tone === 'open' || tone === 'claim' ? (
        <span {...stylex.props(styles.icon)}>
          <Icon name="plus" />
        </span>
      ) : (
        playerInitials(name ?? '') || '?'
      )}
    </span>
  );
}
