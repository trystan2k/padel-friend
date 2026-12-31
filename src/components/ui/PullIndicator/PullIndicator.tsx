import * as stylex from '@stylexjs/stylex';
import { Icon, type IconName } from '../Icon/Icon';
import { styles } from './pull-indicator.styles';

export type PullState = 'pull' | 'release' | 'refreshing';

const ICONS: Record<PullState, IconName> = {
  pull: 'arrow-down',
  release: 'arrow-up',
  refreshing: 'loader-circle'
};

/** Frame F7wWn and variants. The caller announces the state: this is what is drawn. */
export function PullIndicator({ state, label }: { state: PullState; label: string }) {
  return (
    <div data-pull-state={state} {...stylex.props(styles.space)}>
      <div {...stylex.props(styles.pill)}>
        <span
          aria-hidden="true"
          {...stylex.props(styles.glyph, state === 'refreshing' && styles.spin)}
        >
          <Icon name={ICONS[state]} />
        </span>
        {label}
      </div>
    </div>
  );
}
