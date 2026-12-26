import { Meter } from '@base-ui/react/meter';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { styles } from './progress-meter.styles';

type ProgressMeterProps = {
  label: string;
  /** Clamped to `min`–`max`. */
  value: number;
  /** The formatted value, shown and announced. */
  valueText: string;
  min?: number;
  max?: number;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

export function ProgressMeter({
  label,
  value,
  valueText,
  min = 0,
  max = 100,
  xstyle
}: ProgressMeterProps) {
  return (
    <Meter.Root
      value={value}
      min={min}
      max={max}
      getAriaValueText={() => valueText}
      {...stylex.props(styles.root, xstyle)}
    >
      <span {...stylex.props(styles.labels)}>
        <Meter.Label {...stylex.props(styles.text)}>{label}</Meter.Label>
        <Meter.Value {...stylex.props(styles.text)}>{() => valueText}</Meter.Value>
      </span>
      <Meter.Track {...stylex.props(styles.track)}>
        <Meter.Indicator {...stylex.props(styles.indicator)} />
      </Meter.Track>
    </Meter.Root>
  );
}
