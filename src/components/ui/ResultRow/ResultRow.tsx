import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import { useId, type ReactElement, type ReactNode } from 'react';
import { accessibilityStyles } from '../../accessibility.styles';
import { GlyphTile, type GlyphTileTone } from '../GlyphTile/GlyphTile';
import type { IconName } from '../Icon/Icon';
import { styles } from './result-row.styles';

type LetterOutcome = 'won' | 'lost' | 'draw';
type IconOutcome = 'incomplete' | 'disputed' | 'pending' | 'awaiting' | 'cancelled' | 'reserve';
export type ResultOutcome = LetterOutcome | IconOutcome;

type ResultRowProps = (
  | { outcome: LetterOutcome; /** Translated, such as "W". */ letter: string }
  | { outcome: IconOutcome; letter?: never }
) & {
  /** Says the outcome in words: letter and colour are never the only sign. */
  title: string;
  meta: ReactNode;
  /** Formatted sets, such as `['6–4', '7–6 (5)']`. */
  sets?: readonly string[];
  /** Omit when unknown. `text` carries the sign; `spoken` replaces it for assistive technology. */
  change?: { text: string; spoken?: string; gain: boolean };
  /** The router `Link` or an anchor, without children or styles. */
  render: ReactElement<Record<string, unknown>>;
};

const tones: Record<ResultOutcome, GlyphTileTone> = {
  won: 'green',
  lost: 'red',
  draw: 'neutral',
  incomplete: 'neutral',
  disputed: 'amber',
  pending: 'amber',
  awaiting: 'neutral',
  cancelled: 'neutral',
  reserve: 'neutral'
};

const icons: Record<IconOutcome, IconName> = {
  incomplete: 'circle',
  disputed: 'flag',
  pending: 'hourglass',
  awaiting: 'hourglass',
  cancelled: 'ban',
  reserve: 'hourglass'
};

/** One past match, one link (frame NFoIh). The list around it belongs to the caller. */
export function ResultRow(props: ResultRowProps) {
  const { title, meta, sets, change, render } = props;
  const id = useId();
  const tone = tones[props.outcome];
  const hasScore = Boolean(sets?.length) || change !== undefined;
  return useRender({
    defaultTagName: 'a',
    render,
    props: {
      ...stylex.props(styles.row),
      'aria-labelledby': `${id}-title`,
      'aria-describedby': hasScore ? `${id}-meta ${id}-score` : `${id}-meta`,
      children: (
        <>
          <GlyphTile
            tone={tone}
            icon={props.letter === undefined ? icons[props.outcome] : undefined}
            xstyle={tone === 'neutral' && styles.mutedGlyph}
          >
            {props.letter}
          </GlyphTile>
          <span {...stylex.props(styles.body)}>
            <span {...stylex.props(styles.content)}>
              <span {...stylex.props(styles.text)}>
                <span id={`${id}-title`} {...stylex.props(styles.title)}>
                  {title}
                </span>
                <span id={`${id}-meta`} {...stylex.props(styles.meta)}>
                  {meta}
                </span>
              </span>
              {hasScore && (
                <span id={`${id}-score`} {...stylex.props(styles.score)}>
                  {sets && sets.length > 0 && (
                    <span {...stylex.props(styles.sets)}>
                      {sets.map((set, index) => (
                        <span key={index} {...stylex.props(styles.set)}>
                          {index < sets.length - 1 ? `${set},` : set}
                        </span>
                      ))}
                    </span>
                  )}
                  {change && (
                    <span {...stylex.props(styles.change, change.gain ? styles.gain : styles.loss)}>
                      {change.spoken ? (
                        <>
                          <span aria-hidden="true">{change.text}</span>
                          <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                            {change.spoken}
                          </span>
                        </>
                      ) : (
                        change.text
                      )}
                    </span>
                  )}
                </span>
              )}
            </span>
          </span>
        </>
      )
    }
  });
}
