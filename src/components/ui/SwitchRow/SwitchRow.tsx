import { Switch } from '@base-ui/react/switch';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useId, type ReactNode } from 'react';
import { controlStyles } from '../control.styles';
import { GlyphTile, type GlyphTileTone } from '../GlyphTile/GlyphTile';
import type { IconName } from '../Icon/Icon';
import { styles } from './switch-row.styles';

type SwitchRowProps = {
  title: ReactNode;
  meta?: ReactNode;
  /** Decorative leading tile. */
  icon?: IconName;
  tone?: GlyphTileTone;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The change is being saved: the switch keeps focus and ignores input. */
  saving?: boolean;
  xstyle?: StyleXStyles;
};

/** Frame Ib8eu. The whole row toggles; the title names the switch and the meta describes it. */
export function SwitchRow({
  title,
  meta,
  icon,
  tone = 'green',
  checked,
  onCheckedChange,
  disabled = false,
  saving = false,
  xstyle
}: SwitchRowProps) {
  const titleId = useId();
  const metaId = useId();
  return (
    <label
      {...stylex.props(styles.row, saving && styles.saving, disabled && styles.disabled, xstyle)}
    >
      {icon && <GlyphTile tone={tone} icon={icon} />}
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
      <Switch.Root
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value)}
        disabled={disabled}
        readOnly={saving}
        aria-busy={saving || undefined}
        aria-labelledby={titleId}
        aria-describedby={meta ? metaId : undefined}
        {...stylex.props(styles.track, saving && styles.trackSaving, controlStyles.focusRing)}
      >
        <Switch.Thumb {...stylex.props(styles.knob)} />
      </Switch.Root>
    </label>
  );
}
