import { Link, type LinkComponent } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import {
  iconButtonContent,
  iconButtonProps,
  type IconButtonAppearance
} from './icon-button-appearance';

type IconButtonAnchorProps = Omit<
  ComponentProps<'a'>,
  'aria-label' | 'children' | 'className' | 'style'
> &
  IconButtonAppearance;

/** A plain anchor, for another site or a new tab. */
export function IconButtonAnchor({
  label,
  icon,
  badge,
  size,
  xstyle,
  ...props
}: IconButtonAnchorProps) {
  return (
    <a {...props} aria-label={label} {...iconButtonProps({ label, icon, size, xstyle })}>
      {iconButtonContent({ icon, badge })}
    </a>
  );
}

function RouterIconButtonLink({
  label,
  icon,
  badge,
  size,
  xstyle,
  ...props
}: IconButtonAppearance & Omit<ComponentProps<typeof Link>, 'children'>) {
  return (
    <Link {...props} aria-label={label} {...iconButtonProps({ label, icon, size, xstyle })}>
      {iconButtonContent({ icon, badge })}
    </Link>
  );
}

/** A router `Link` with the icon button appearance; typed like `Link` (`to`, `params`, `search`). */
// `createLink` would give this type, but it runs at import and breaks tests that mock only `Link`.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
export const IconButtonLink = RouterIconButtonLink as unknown as LinkComponent<
  typeof IconButtonAnchor
>;
