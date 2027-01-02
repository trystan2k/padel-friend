import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { accessibilityStyles } from '../../accessibility.styles';
import { Avatar } from '../Avatar/Avatar';
import { styles as courtStyles } from '../CourtLineup/court-lineup.styles';
import { GlyphTile } from '../GlyphTile/GlyphTile';
import { HeroCard } from '../HeroCard/HeroCard';
import { styles } from './duel-court.styles';

/** All copy and numbers come formatted from the caller. */
export type DuelSide = {
  /** Shown on the court, such as "You" or "Pedro". */
  label: string;
  wins?: string;
} & (
  | {
      /** The place the viewer would take: dashed ring instead of initials. */
      claim: true;
      name?: never;
    }
  | {
      claim?: false;
      tile?: false;
      /** The player's name, for the initials. */
      name: string | null;
    }
  | {
      claim?: false;
      /** A community instead of a player: its tile, with the first letter. */
      tile: true;
      name: string;
    }
);

type DuelCourtProps = {
  /** The subject on the left, the other player on the right. */
  sides: readonly [DuelSide, DuelSide];
  /** The tag on the net, such as "2 draws". */
  draws?: string;
  /** Off for a duel between two other players. */
  highlight?: boolean;
  /** The sentence read in place of the drawing; without it the card says nothing. */
  spokenText?: string;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

function Side({
  side,
  highlight,
  column
}: {
  side: DuelSide;
  highlight: boolean;
  column: 'leftSide' | 'rightSide';
}) {
  return (
    <span {...stylex.props(styles.side, styles[column])}>
      {side.claim ? (
        <Avatar size="lg" tone="claim" />
      ) : side.tile ? (
        <GlyphTile size="lg" tone="green">
          {Array.from(side.name.trim())[0]?.toLocaleUpperCase()}
        </GlyphTile>
      ) : (
        <Avatar size="lg" tone={highlight ? 'self' : 'court'} name={side.name} />
      )}
      {side.wins !== undefined && (
        <span {...stylex.props(styles.wins, highlight && styles.highlight)}>{side.wins}</span>
      )}
      <span {...stylex.props(courtStyles.label, styles.name)}>
        <span {...stylex.props(courtStyles.name, side.claim && courtStyles.claimName)}>
          {side.label}
        </span>
      </span>
    </span>
  );
}

/** Two players face to face across the net, on the dark card. */
export function DuelCourt({
  sides: [left, right],
  draws,
  highlight = true,
  spokenText,
  xstyle
}: DuelCourtProps) {
  // Two-digit wins or a long tag reach each other at the net, so the tag moves under the names.
  const tagBelow =
    (left.wins?.length ?? 0) > 1 || (right.wins?.length ?? 0) > 1 || (draws?.length ?? 0) > 10;
  return (
    <HeroCard {...(xstyle && { xstyle })}>
      <div aria-hidden="true" {...stylex.props(courtStyles.court, styles.court)}>
        <span {...stylex.props(courtStyles.floor)} />
        <span {...stylex.props(courtStyles.wall)} />
        <span {...stylex.props(courtStyles.line, courtStyles.serviceLeft, styles.serviceLeft)} />
        <span {...stylex.props(courtStyles.line, courtStyles.serviceRight, styles.serviceRight)} />
        <span {...stylex.props(courtStyles.net)} />
        <Side side={left} highlight={highlight} column="leftSide" />
        <Side side={right} highlight={false} column="rightSide" />
        {draws && (
          <span
            {...stylex.props(styles.drawsRow, tagBelow ? styles.drawsBelow : styles.drawsNarrow)}
          >
            <span {...stylex.props(styles.draws)}>{draws}</span>
          </span>
        )}
      </div>
      {spokenText && <p {...stylex.props(accessibilityStyles.visuallyHidden)}>{spokenText}</p>}
    </HeroCard>
  );
}
