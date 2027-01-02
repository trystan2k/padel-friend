import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import { useId, type ReactElement, type ReactNode } from 'react';
import { GlyphTile, type GlyphTileTone } from '../GlyphTile/GlyphTile';
import { Icon, type IconName } from '../Icon/Icon';
import { styles as rowStyles } from '../ListRow/list-row.styles';
import { styles } from './community-row.styles';

type CommunityRowProps = {
  name: string;
  note?: ReactNode;
  /** Decorative initial in the leading tile. */
  glyph?: string;
  /** Takes the place of the initial, such as for all communities at once. */
  icon?: IconName;
  /** `current` is the community on screen; `waiting` is an invitation or request to open. */
  state?: 'other' | 'current' | 'waiting';
  /** A `StatusBadge`. Part of the row, not a control of its own. */
  status?: ReactNode;
  /** The row is loading: a spinner takes the place of the trailing icon. */
  busy?: boolean;
  /** The router `Link` or `button`, without children or styles. Defaults to a `button`. */
  render?: ReactElement<Record<string, unknown>>;
};

const tones: Record<NonNullable<CommunityRowProps['state']>, GlyphTileTone> = {
  other: 'green',
  current: 'greenSolid',
  waiting: 'neutral'
};

/** One community in a list. The whole row is one control, named by the community. */
export function CommunityRow({
  name,
  note,
  glyph,
  icon,
  state = 'other',
  status,
  busy = false,
  render
}: CommunityRowProps) {
  const nameId = useId();
  const noteId = useId();
  const statusId = useId();
  const current = state === 'current';
  const hasStatus = Boolean(status);
  const hasNote = note !== undefined && note !== null;
  const describedBy = [hasNote && noteId, hasStatus && statusId].filter(Boolean).join(' ');
  return useRender({
    defaultTagName: 'button',
    render,
    props: {
      ...stylex.props(rowStyles.row, styles.row, current && styles.current),
      'aria-labelledby': nameId,
      'aria-describedby': describedBy || undefined,
      'aria-current': current ? 'true' : undefined,
      'aria-busy': busy || undefined,
      children: (
        <>
          <GlyphTile tone={tones[state]} icon={icon}>
            {glyph}
          </GlyphTile>
          <span {...stylex.props(styles.body)}>
            <span {...stylex.props(rowStyles.text, styles.text)}>
              <span id={nameId} {...stylex.props(rowStyles.title, styles.name)}>
                {name}
              </span>
              {hasNote && (
                <span id={noteId} {...stylex.props(rowStyles.meta, current && styles.currentNote)}>
                  {note}
                </span>
              )}
            </span>
            {hasStatus && (
              <span id={statusId} {...stylex.props(styles.status)}>
                {status}
              </span>
            )}
          </span>
          {busy ? (
            <span aria-hidden="true" {...stylex.props(rowStyles.chevron, styles.spinner)}>
              <Icon name="loader-circle" />
            </span>
          ) : current ? (
            <span aria-hidden="true" {...stylex.props(styles.check)}>
              <Icon name="circle-check" />
            </span>
          ) : state === 'waiting' ? (
            <span aria-hidden="true" {...stylex.props(rowStyles.chevron)}>
              <Icon name="chevron-right" />
            </span>
          ) : null}
        </>
      )
    }
  });
}
