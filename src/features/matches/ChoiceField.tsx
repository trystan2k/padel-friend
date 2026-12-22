import * as stylex from '@stylexjs/stylex';
import { useId, type ReactNode } from 'react';
import { createMatchStyles as s } from './create-match.styles';

/** A wizard choice with its visible label; the control takes the label's id. */
export function ChoiceField({
  legend,
  children
}: {
  legend: string;
  children: (labelId: string) => ReactNode;
}) {
  const labelId = useId();
  return (
    <div {...stylex.props(s.choiceGroup)}>
      <span id={labelId} {...stylex.props(s.choiceLabel)}>
        {legend}
      </span>
      {children(labelId)}
    </div>
  );
}
