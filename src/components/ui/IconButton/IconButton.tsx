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
  xstyle,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button {...props} type={type} aria-label={label} {...iconButtonProps(xstyle)}>
      {iconButtonContent({ icon, badge })}
    </button>
  );
}
