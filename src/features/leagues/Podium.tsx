import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Avatar } from '../../components/ui/Avatar/Avatar';
import { HeroCard } from '../../components/ui/HeroCard/HeroCard';
import { styles } from './podium.styles';

export type PodiumEntry = {
  id: string;
  /** Decided by the caller; shared places repeat the number. */
  place: 1 | 2 | 3;
  /** The place as drawn on the block. */
  placeText: string;
  /** The place as read out, such as "1st place". */
  placeLabel: string;
  /** Shown name; "You" for the viewer. */
  name: string;
  /** For the initials. */
  avatarName: string | null;
  /** "9 wins". */
  wins: string;
  self?: boolean;
};

const blocks = { 1: styles.first, 2: styles.second, 3: styles.third };
// By reading position: the first goes in the middle, the second left of it.
const columns = [styles.middle, styles.left, styles.right];

/**
 * Frame DqWxH. Draws nothing when shared places put more than three players on it; the table below
 * is then enough.
 */
export function Podium({
  entries,
  xstyle
}: {
  entries: readonly PodiumEntry[];
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
}) {
  if (entries.length === 0 || entries.length > 3) return null;
  const ordered = entries.toSorted((a, b) => a.place - b.place);
  return (
    <HeroCard xstyle={[styles.card, xstyle]}>
      {/* Safari drops list semantics from a list without markers. */}
      <ol {...{ role: 'list' }} {...stylex.props(styles.steps)}>
        {ordered.map((entry, index) => (
          <li key={entry.id} {...stylex.props(styles.step, columns[index])}>
            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{entry.placeLabel}</span>
            <Avatar name={entry.avatarName} size="lg" tone={entry.self ? 'self' : 'court'} />
            <span {...stylex.props(styles.text)}>
              <span {...stylex.props(styles.name)}>{entry.name}</span>
              <span {...stylex.props(styles.wins)}>{entry.wins}</span>
            </span>
            <span aria-hidden="true" {...stylex.props(styles.block, blocks[entry.place])}>
              {entry.placeText}
            </span>
          </li>
        ))}
      </ol>
    </HeroCard>
  );
}
