import { Radio } from '@base-ui/react/radio';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId } from 'react';
import { controlStyles } from '../control.styles';
import { styles } from './option-card.styles';

type OptionCardProps = {
  value: string;
  title: string;
  meta?: string;
  disabled?: boolean;
  /** Layout only: margins, grid placement, flex sizing. */
  xstyle?: StyleXStyles;
};

/** One boxed radio of the caller's Base UI `RadioGroup`; the whole card selects it. */
export function OptionCard({ value, title, meta, disabled, xstyle }: OptionCardProps) {
  const titleId = useId();
  const metaId = useId();
  return (
    <Radio.Root
      value={value}
      disabled={disabled}
      aria-labelledby={titleId}
      aria-describedby={meta ? metaId : undefined}
      {...stylex.props(styles.card, controlStyles.focusRing, xstyle)}
    >
      <Radio.Indicator keepMounted {...stylex.props(styles.radio)} />
      <span {...stylex.props(styles.text)}>
        <span id={titleId} {...stylex.props(styles.title)}>
          {title}
        </span>
        {meta && (
          <span id={metaId} {...stylex.props(styles.meta)}>
            {meta}
          </span>
        )}
      </span>
    </Radio.Root>
  );
}
