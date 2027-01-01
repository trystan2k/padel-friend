import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { styles } from './field-label.styles';

type FieldLabelProps = {
  children: ReactNode;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | {
      /** Inside a `fieldset`, which it then names. */
      as: 'legend';
      id?: string;
    }
  | {
      as?: 'span';
      /** For the group's `aria-labelledby`. */
      id: string;
    }
) &
  (
    | { note?: undefined; noteId?: undefined }
    | {
        /** At the end of the line, such as the full date next to "Day". */
        note: string;
        /** For the group's `aria-describedby`: the note is not part of the name. */
        noteId: string;
      }
  );

/** Label above a control that has none of its own: segmented control, chips, option cards. */
export function FieldLabel({ as = 'span', id, note, noteId, children, xstyle }: FieldLabelProps) {
  const Root = as;
  return (
    <Root {...stylex.props(styles.label, styles.row, xstyle)}>
      <span id={id} {...stylex.props(styles.text)}>
        {children}
      </span>
      {note && (
        // A legend is named by all its text, so the note is hidden from it and only referenced.
        <span id={noteId} aria-hidden={as === 'legend' || undefined} {...stylex.props(styles.note)}>
          {note}
        </span>
      )}
    </Root>
  );
}
