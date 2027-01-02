import { Button } from '@base-ui/react/button';
import * as stylex from '@stylexjs/stylex';
import type { Ref } from 'react';
import { controlStyles } from '../control.styles';
import { Icon } from '../Icon/Icon';
import { styles } from './community-switcher.styles';

type CommunitySwitcherProps = {
  /** The community on screen, or the "all communities" label. */
  name: string;
  /** The accessible name: the current community and what the button does. */
  label: string;
  /** Draws the `users` icon instead of an initial. */
  all?: boolean;
  /** `heading` is the page title of `TabPageHead`: a large tile and name without the pill. */
  look?: 'pill' | 'heading';
  /** Its dialog is open. */
  expanded: boolean;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
};

const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '').toUpperCase();

/** The `heading` look without anything to choose: the same tile and name as plain text. */
export function CommunityHeading({ name }: { name: string }) {
  return (
    <span {...stylex.props(styles.headingContent)}>
      <span aria-hidden="true" {...stylex.props(styles.initial, styles.headingInitial)}>
        {initialOf(name)}
      </span>
      <span {...stylex.props(styles.name)}>{name}</span>
    </span>
  );
}

/** The button that opens the list of communities. It holds no list of its own. */
export function CommunitySwitcher({
  name,
  label,
  all = false,
  look = 'pill',
  expanded,
  onClick,
  ref
}: CommunitySwitcherProps) {
  const heading = look === 'heading';
  return (
    <Button
      ref={ref}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      onClick={onClick}
      {...stylex.props(styles.trigger, heading && styles.headingTrigger, controlStyles.focusRing)}
    >
      <span aria-hidden="true" {...stylex.props(styles.initial, heading && styles.headingInitial)}>
        {all ? (
          <span {...stylex.props(styles.allIcon)}>
            <Icon name="users" />
          </span>
        ) : (
          initialOf(name)
        )}
      </span>
      <span {...stylex.props(heading ? styles.headingName : styles.nameSlot)}>
        <span {...stylex.props(styles.name)}>{name}</span>
        <span aria-hidden="true" {...stylex.props(styles.caret, heading && styles.headingCaret)}>
          <Icon name="chevron-down" />
        </span>
      </span>
    </Button>
  );
}
