import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps } from 'react';
import { buttonContent, buttonProps, type ButtonAppearance } from './button-appearance';

type ButtonProps = ComponentProps<typeof BaseButton> &
  ButtonAppearance & {
    busy?: boolean;
  };

export function Button({
  variant,
  size,
  leadingIcon,
  busy = false,
  disabled,
  type = 'button',
  xstyle,
  className,
  style,
  children,
  ...props
}: ButtonProps) {
  const {
    className: stylexClassName,
    style: stylexStyle,
    ...stylexProps
  } = buttonProps({ variant, size, xstyle });
  const mergedClassName =
    typeof className === 'function'
      ? (state: Parameters<typeof className>[0]) =>
          [stylexClassName, className(state)].filter(Boolean).join(' ')
      : [stylexClassName, className].filter(Boolean).join(' ');
  const mergedStyle =
    typeof style === 'function'
      ? (state: Parameters<typeof style>[0]) => ({ ...stylexStyle, ...style(state) })
      : { ...stylexStyle, ...style };

  return (
    <BaseButton
      {...stylexProps}
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={mergedClassName}
      style={mergedStyle}
    >
      {buttonContent({ size, leadingIcon }, children)}
    </BaseButton>
  );
}
