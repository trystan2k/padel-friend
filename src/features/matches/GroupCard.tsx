import * as stylex from '@stylexjs/stylex';
import { Children, isValidElement, useId, type ReactNode } from 'react';
import { Card } from '../../components/ui/Card/Card';
import { groupCardStyles as s } from './group-card.styles';

type GroupCardProps = {
  title: string;
  /** Such as "Average 3.70". */
  average?: string;
  /** Heading level in the caller's outline. */
  level: 2 | 3;
  /** On the section, so a link can point at it. */
  id?: string;
  /** Lets code move focus to the heading. */
  focusable?: boolean;
  /** Up to four `PlayerRow`, one per child. */
  children: ReactNode;
};

/** One group and its players (frame L40TsO). */
export function GroupCard({ title, average, level, id, focusable, children }: GroupCardProps) {
  const titleId = useId();
  const Heading = `h${level}` as const;
  return (
    <Card render={<section />} id={id} aria-labelledby={titleId} xstyle={s.card}>
      <div {...stylex.props(s.head)}>
        <Heading id={titleId} tabIndex={focusable ? -1 : undefined} {...stylex.props(s.title)}>
          {title}
        </Heading>
        {average && <p {...stylex.props(s.average)}>{average}</p>}
      </div>
      {/* Safari drops list semantics from a list without markers. */}
      {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles */}
      <ul role="list" aria-labelledby={titleId} {...stylex.props(s.list)}>
        {Children.toArray(children).map((child, index) => (
          <li key={isValidElement(child) ? child.key : index}>{child}</li>
        ))}
      </ul>
    </Card>
  );
}
