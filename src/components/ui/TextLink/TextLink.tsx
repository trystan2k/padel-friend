import { Button as BaseButton } from '@base-ui/react/button';
import * as stylex from '@stylexjs/stylex';
import { Link, type LinkProps } from '@tanstack/react-router';
import type { ComponentProps, ReactNode } from 'react';
import type { StyleXStyles } from '@stylexjs/stylex';
import { controlStyles } from '../control.styles';
import { styles } from './text-link.styles';

type TextLinkProps = {
  to: LinkProps['to'];
  params?: LinkProps['params'];
  search?: LinkProps['search'];
  children: ReactNode;
  reloadDocument?: boolean;
  xstyle?: StyleXStyles;
};

export function textLinkProps(xstyle?: StyleXStyles) {
  return stylex.props(styles.link, controlStyles.focusRing, xstyle);
}

/** A plain anchor (full document navigation, mail) with the text link look. */
export function TextAnchor({
  xstyle,
  children,
  ...props
}: Omit<ComponentProps<'a'>, 'className' | 'style'> & { xstyle?: StyleXStyles }) {
  return (
    <a {...props} {...textLinkProps(xstyle)}>
      {children}
    </a>
  );
}

/** An action with the text link look, such as "Remove third set". */
export function TextButton({
  xstyle,
  ref,
  ...props
}: Omit<ComponentProps<typeof BaseButton>, 'className' | 'style'> & { xstyle?: StyleXStyles }) {
  return <BaseButton ref={ref} {...props} {...textLinkProps([styles.button, xstyle])} />;
}

export function TextLink({ children, xstyle, ...props }: TextLinkProps) {
  return (
    <Link {...props} {...textLinkProps(xstyle)}>
      {children}
    </Link>
  );
}
