import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './icon.styles';

// Lucide geometry, matching the icon names used in the Pencil components.
const paths = {
  plus: <path d="M5 12h14M12 5v14" />,
  'arrow-up-right': <path d="M7 7h10v10M7 17 17 7" />,
  'refresh-cw': (
    <>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </>
  ),
  'loader-circle': <path d="M21 12a9 9 0 1 1-6.219-8.56" />,
  search: (
    <>
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </>
  )
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths | 'google';

/** Decorative only: the control that carries it provides the accessible name. */
export function Icon({ name }: { name: IconName }) {
  if (name === 'google') {
    return (
      <span aria-hidden="true" {...stylex.props(styles.google)}>
        G
      </span>
    );
  }
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...stylex.props(styles.svg)}
    >
      {paths[name]}
    </svg>
  );
}
