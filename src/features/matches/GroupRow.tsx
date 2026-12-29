import { useRender } from '@base-ui/react/use-render';
import * as stylex from '@stylexjs/stylex';
import type { ComponentProps, ReactElement } from 'react';
import { useId } from 'react';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { CourtSeats } from '../../components/ui/CourtSeats/CourtSeats';
import { Icon } from '../../components/ui/Icon/Icon';
import { groupRowStyles as s } from './group-row.styles';

type GroupRowProps = {
  /** Such as "Group 1 · 3.70". */
  title: string;
  /** First names, in joining order. */
  names: readonly string[];
  taken: ComponentProps<typeof CourtSeats>['taken'];
  you?: boolean;
  /** How many places are taken, for assistive technology: the drawing shows it otherwise. */
  seatsLabel: string;
  /** The router `Link`, without children or styles. */
  render: ReactElement<Record<string, unknown>>;
};

/** One other group (frame D94nY). The whole row is one link; it goes inside a `ListCard`. */
export function GroupRow({ title, names, taken, you, seatsLabel, render }: GroupRowProps) {
  const id = useId();
  return useRender({
    render,
    props: {
      ...stylex.props(s.row),
      'aria-labelledby': `${id}-title`,
      'aria-describedby': `${id}-names ${id}-seats`,
      children: (
        <>
          <CourtSeats taken={taken} you={you} />
          <span {...stylex.props(s.text)}>
            <span id={`${id}-title`} {...stylex.props(s.title)}>
              {title}
            </span>
            {/* The ellipsis is visual only: the whole text stays in the document. */}
            <span id={`${id}-names`} {...stylex.props(s.names)}>
              {names.join(', ')}
            </span>
            <span id={`${id}-seats`} {...stylex.props(accessibilityStyles.visuallyHidden)}>
              {seatsLabel}
            </span>
          </span>
          <span aria-hidden="true" {...stylex.props(s.chevron)}>
            <Icon name="chevron-right" />
          </span>
        </>
      )
    }
  });
}
