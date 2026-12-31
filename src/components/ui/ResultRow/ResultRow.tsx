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

type Tile =
  | {
      outcome: LetterOutcome;
      /** Translated, such as "W". */
      letter: string;
      number?: never;
    }
  | { outcome: IconOutcome; letter?: never; number?: never }
  /** A group the viewer did not play in: the tile shows its number. */
  | { number: number; numberTone?: 'neutral' | 'amber' | 'green'; outcome?: never; letter?: never };

type ResultRowProps = Tile & {
  /** Says the outcome in words: letter and colour are never the only sign. */
  title: string;
  meta: ReactNode;
  /** Formatted sets, such as `['6–4', '7–6 (5)']`. */
  sets?: readonly string[];
  /** Omit when unknown. `text` carries the sign; `spoken` replaces it for assistive technology. */
  change?: { text: string; spoken?: string; gain: boolean };
  /** The state of the result in words, under the sets. */
  status?: { label: string; tone: 'positive' | 'warning' | 'neutral' };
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
  const { title, meta, sets, change, status, render } = props;
  const id = useId();
  const tone = props.outcome === undefined ? (props.numberTone ?? 'neutral') : tones[props.outcome];
  const icon =
    props.outcome === undefined || props.letter !== undefined ? undefined : icons[props.outcome];
  const hasScore = Boolean(sets?.length) || change !== undefined || status !== undefined;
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
            icon={icon}
            // A number is information, so it keeps the text colour.
            xstyle={tone === 'neutral' && props.outcome !== undefined && styles.mutedGlyph}
          >
            {props.outcome === undefined ? props.number : props.letter}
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
                  {status && (
                    <span {...stylex.props(styles.change, styles[status.tone])}>
                      {status.label}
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
