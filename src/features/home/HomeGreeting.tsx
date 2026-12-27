import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { greetingStyles as s } from './home-greeting.styles';

/** Frame EzerL: the date, the page's only `h1` and the community switcher. It loads nothing. */
export function HomeGreeting({
  date,
  title,
  switcher
}: {
  /** Null when the Home read failed. */
  date: { instant: string; label: string } | null;
  title: string;
  /** Absent without communities. */
  switcher?: ReactNode;
}) {
  return (
    <div {...stylex.props(s.root)}>
      <div {...stylex.props(s.text)}>
        {date && (
          <time dateTime={date.instant} {...stylex.props(s.date)}>
            {date.label}
          </time>
        )}
        <h1 id="home-greeting" {...stylex.props(s.title)}>
          {title}
        </h1>
      </div>
      {switcher}
    </div>
  );
}
