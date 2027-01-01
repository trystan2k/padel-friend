import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Children, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import { Avatar } from '../Avatar/Avatar';
import { Button } from '../Button/Button';
import { Card } from '../Card/Card';
import { controlStyles } from '../control.styles';
import { Icon, type IconName } from '../Icon/Icon';
import { Notice } from '../Notice/Notice';
import { StatusBadge, type StatusBadgeTone } from '../StatusBadge/StatusBadge';
import { styles } from './request-card.styles';

type RequestAction = {
  label: string;
  /** Names the player, such as "Approve request from Mariana". */
  accessibleName: string;
  onClick: (event: MouseEvent<HTMLElement>) => void;
};

const pills = {
  approved: { tone: 'positive', icon: 'check' },
  declined: { tone: 'neutral', icon: 'x' },
  unavailable: { tone: 'warning', icon: 'triangle-alert' },
  expired: { tone: 'warning', icon: 'hourglass' }
} satisfies Record<string, { tone: StatusBadgeTone; icon: IconName }>;

type RequestCardProps = {
  /** The name behind the initials; null draws the fallback. */
  avatarName: string | null;
  /** The card's heading: the player, or what happened to the request. */
  title: string;
  note: string;
  headingLevel: 2 | 3 | 4;
  /** On the heading, which can take focus. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | {
      state: 'open';
      /** A number with its label, or the words that replace a missing level. */
      level: { value: string; label: string } | { text: string };
      /** `StatusBadge`s. */
      flags?: ReactNode;
      /** What a yes does. */
      fit?: { icon: 'scale' | 'list-ordered'; text: string };
      decline: RequestAction;
      /** Without it, Decline takes the whole row. */
      approve?: RequestAction;
      /** The answer being saved. Both buttons wait for it. */
      saving?: 'decline' | 'approve';
      disabled?: boolean;
      /** Why the last answer failed; announced. */
      error?: string;
    }
  | {
      state: keyof typeof pills;
      pill: string;
      /** A small button under the note. */
      action?: RequestAction & { saving?: boolean; disabled?: boolean };
    }
);

/** One request for a place, as a list item (frame F77Yo). All copy comes from the caller. */
export function RequestCard(props: RequestCardProps) {
  const { avatarName, title, note, headingLevel, headingRef, xstyle } = props;
  const Heading = `h${headingLevel}` as const;
  // Only a card answered on screen fades in; one that arrives answered does not.
  const [arrivedOpen] = useState(props.state === 'open');
  const text = (action?: ReactNode) => (
    <div {...stylex.props(styles.text)}>
      <Heading
        ref={headingRef}
        tabIndex={-1}
        {...stylex.props(
          styles.heading,
          controlStyles.focusRing,
          props.state === 'open' ? styles.openHeading : styles.compactHeading
        )}
      >
        {title}
      </Heading>
      <p {...stylex.props(styles.note)}>{note}</p>
      {action}
    </div>
  );

  if (props.state !== 'open') {
    const { tone, icon } = pills[props.state];
    const { action } = props;
    return (
      <Card
        render={<li />}
        xstyle={[styles.item, styles.compact, arrivedOpen && styles.answered, xstyle]}
      >
        <Avatar size="lg" name={avatarName} />
        {text(
          action && (
            <Button
              variant="secondary"
              size="sm"
              aria-label={action.accessibleName}
              busy={action.saving ?? false}
              disabled={action.disabled ?? false}
              focusableWhenDisabled
              onClick={action.onClick}
              xstyle={styles.compactAction}
            >
              {action.label}
            </Button>
          )
        )}
        <StatusBadge tone={tone} icon={icon} xstyle={styles.pill}>
          {props.pill}
        </StatusBadge>
      </Card>
    );
  }

  const { level, fit, decline, approve, saving, disabled = false, error } = props;
  const flags = Children.toArray(props.flags);
  const button = (kind: 'decline' | 'approve', action: RequestAction, peer?: string) => (
    <Button
      variant={kind === 'approve' ? 'primary' : 'secondary'}
      size="md"
      aria-label={action.accessibleName}
      data-peer={peer}
      busy={saving === kind}
      disabled={disabled || saving !== undefined}
      // Keeps focus on the pressed button while it waits.
      focusableWhenDisabled
      onClick={action.onClick}
      xstyle={[styles.action, kind === 'approve' && styles.approve]}
    >
      <span {...stylex.props(saving === kind && styles.busyLabel)}>{action.label}</span>
      {saving === kind && (
        <span aria-hidden="true" {...stylex.props(styles.spinner)}>
          <Icon name="loader-circle" />
        </span>
      )}
    </Button>
  );

  return (
    <Card render={<li />} xstyle={[styles.item, xstyle]}>
      <div {...stylex.props(styles.head)}>
        <Avatar size="lg" name={avatarName} />
        {text()}
        <p {...stylex.props(styles.level)}>
          {'value' in level ? (
            <>
              <span {...stylex.props(styles.levelValue)}>{level.value}</span>{' '}
              <span {...stylex.props(styles.levelLabel)}>{level.label}</span>
            </>
          ) : (
            <span {...stylex.props(styles.levelLabel)}>{level.text}</span>
          )}
        </p>
      </div>
      {flags.length > 0 && <div {...stylex.props(styles.flags)}>{flags}</div>}
      {fit && (
        <p {...stylex.props(styles.fit)}>
          <span aria-hidden="true" {...stylex.props(styles.fitIcon)}>
            <Icon name={fit.icon} />
          </span>
          {fit.text}
        </p>
      )}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <div {...stylex.props(styles.actions)}>
        {button('decline', decline, approve?.label)}
        {approve && button('approve', approve, decline.label)}
      </div>
    </Card>
  );
}
