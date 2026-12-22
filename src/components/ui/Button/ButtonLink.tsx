import { Link, type LinkComponent } from '@tanstack/react-router';
import type { ComponentProps, ReactNode } from 'react';
import { buttonContent, buttonProps, type ButtonAppearance } from './button-appearance';

type ButtonAnchorProps = Omit<ComponentProps<'a'>, 'className' | 'style'> & ButtonAppearance;

/** A plain anchor (full document navigation, mail, in-page) with the button appearance. */
export function ButtonAnchor({
  variant,
  size,
  leadingIcon,
  xstyle,
  children,
  ...props
}: ButtonAnchorProps) {
  return (
    <a {...props} {...buttonProps({ variant, size, xstyle })}>
      {buttonContent({ size, leadingIcon }, children)}
    </a>
  );
}

function RouterButtonLink({
  variant,
  size,
  leadingIcon,
  xstyle,
  children,
  ...props
}: ButtonAppearance & Omit<ComponentProps<typeof Link>, 'children'> & { children?: ReactNode }) {
  return (
    <Link {...props} {...buttonProps({ variant, size, xstyle })}>
      {buttonContent({ size, leadingIcon }, children)}
    </Link>
  );
}

/** A router `Link` with the button appearance; typed like `Link` (`to`, `params`, `search`). */
// `createLink` would give this type, but it runs at import and breaks tests that mock only `Link`.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
export const ButtonLink = RouterButtonLink as unknown as LinkComponent<typeof ButtonAnchor>;
