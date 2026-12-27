import type { ComponentProps } from 'react';
import {
  iconButtonContent,
  iconButtonProps,
  type IconButtonAppearance
} from './icon-button-appearance';

type IconButtonProps = Omit<
  ComponentProps<'button'>,
  'aria-label' | 'children' | 'className' | 'style'
> &
  IconButtonAppearance;

export function IconButton({
  label,
  icon,
  badge,
  size,
  xstyle,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      {...props}
      type={type}
      aria-label={label}
      {...iconButtonProps({ label, icon, size, xstyle })}
    >
      {iconButtonContent({ icon, badge })}
    </button>
  );
}
