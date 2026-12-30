import * as stylex from '@stylexjs/stylex';
import { useState, type ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { Icon } from '../Icon/Icon';
import { styles } from './disclosure.styles';

/** A closed block behind its title. The chevron says it opens, and turns when it is open. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary {...stylex.props(styles.summary, controlStyles.focusRing)}>
        <span {...stylex.props(styles.title)}>{title}</span>
        <span
          aria-hidden="true"
          data-disclosure-chevron={open ? 'open' : 'closed'}
          {...stylex.props(styles.chevron, open && styles.chevronOpen)}
        >
          <Icon name="chevron-down" />
        </span>
      </summary>
      <div {...stylex.props(styles.content)}>{children}</div>
    </details>
  );
}
