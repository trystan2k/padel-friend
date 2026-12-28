import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
  type ReactNode
} from 'react';
import { accessibilityStyles } from '../../accessibility.styles';
import { Avatar } from '../Avatar/Avatar';
import { GlyphTile, type GlyphTileTone } from '../GlyphTile/GlyphTile';
import type { IconName } from '../Icon/Icon';
import { styles } from './notification-row.styles';

type RowAction = ReactElement<{ size?: 'sm'; xstyle?: StyleXStyles }>;

type NotificationRowProps = {
  title: string;
  meta?: ReactNode;
  /** The router `Link` or an anchor, without styles. Without it the row is static. */
  render?: ReactElement<Record<string, unknown>>;
  /** One or two `Button` or `ButtonLink` elements, secondary first. */
  actions?: RowAction | (RowAction | false | null | undefined)[];
  xstyle?: StyleXStyles;
} & (
  | {
      /** A short time, usually a `<time>` element. */
      time: ReactNode;
      unread?: boolean;
      /** Says "Unread" to assistive technology; weight and dot are not enough. */
      unreadLabel: string;
    }
  /** A row for something still to do: it has no age and no read state. */
  | { time?: never; unread?: never; unreadLabel?: never }
) &
  (
    | { avatar: { name: string | null }; icon?: never; tone?: never; image?: never }
    | { avatar?: never; icon: IconName; tone?: GlyphTileTone; image?: never }
    /** A decorative picture filling the tile, e.g. the app icon of a push preview. */
    | { avatar?: never; icon?: never; tone?: never; image: string }
  );

/** Frame nRDvo. The title is the link and covers the row; the buttons sit above it. */
export function NotificationRow({
  title,
  meta,
  time,
  unread = false,
  unreadLabel,
  render,
  actions,
  avatar,
  icon,
  tone = 'neutral',
  image,
  xstyle
}: NotificationRowProps) {
  const timeId = useId();
  const metaId = useId();
  const titleContent = (
    <>
      {title}
      {unread && (
        <>
          {' '}
          <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{unreadLabel}</span>
        </>
      )}
    </>
  );
  const link = useRender({
    defaultTagName: 'a',
    // The element's own children would win over the row's, and drop the "Unread" label.
    render: render && cloneElement(render, { children: titleContent }),
    enabled: render !== undefined,
    props: {
      ...stylex.props(styles.link, stylex.defaultMarker()),
      'aria-describedby':
        [meta ? metaId : null, time ? timeId : null].filter(Boolean).join(' ') || undefined
    }
  });
  const buttons = Children.toArray(actions).filter((action): action is RowAction =>
    isValidElement(action)
  );
  return (
    <div {...stylex.props(styles.row, xstyle)}>
      <span {...stylex.props(styles.slot)}>
        {avatar ? (
          <Avatar name={avatar.name} />
        ) : image ? (
          <GlyphTile xstyle={styles.imageTile}>
            <img src={image} alt="" {...stylex.props(styles.image)} />
          </GlyphTile>
        ) : (
          <GlyphTile tone={tone} icon={icon} />
        )}
      </span>
      <div {...stylex.props(styles.text)}>
        <div {...stylex.props(styles.titleLine)}>
          <span {...stylex.props(styles.title, unread && styles.unreadTitle)}>
            {render ? link : titleContent}
          </span>
          {time && (
            <span {...stylex.props(styles.state)}>
              <span id={timeId} {...stylex.props(styles.time)}>
                {time}
              </span>
              {unread && <span aria-hidden="true" {...stylex.props(styles.dot)} />}
            </span>
          )}
        </div>
        {meta && (
          <span id={metaId} {...stylex.props(styles.meta)}>
            {meta}
          </span>
        )}
        {buttons.length > 0 && (
          <div {...stylex.props(styles.actions)}>
            {buttons.map((button) => cloneElement(button, { size: 'sm', xstyle: styles.action }))}
          </div>
        )}
      </div>
    </div>
  );
}
