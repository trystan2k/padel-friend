import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { controlStyles } from '../../components/ui/control.styles';
import { styles } from './standings-table.styles';

export type StandingsTableRow = {
  id: string;
  /** The place as drawn. */
  place: string;
  /** Read after the place when it is shared: "Shared place 3". */
  sharedLabel?: string;
  /** With "(you)" for the viewer; null is an erased or departed player. */
  name: string | null;
  /** Beside the name, such as "Provisional". */
  tag?: string;
  /** Under the name, only for a player below the minimum: "3 more to qualify". */
  note?: string;
  self?: boolean;
  played: string;
  /** "7–1–0". */
  record: string;
  /** The record in words. */
  recordLabel: string;
  /** Signed set difference. */
  sets: string;
};

type Column = {
  /** Drawn in the header. */
  short: string;
  /** Read out instead of it. */
  full: string;
};

type StandingsTableProps = {
  rows: readonly StandingsTableRow[];
  labels: {
    place: Column;
    player: string;
    played: Column;
    record: Column;
    sets: Column;
    formerPlayer: string;
  };
  /** Shows only the first rows, and the viewer's own after them, until asked for all. */
  limit?: { rows: number; showAllLabel: string };
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
} & (
  | { 'aria-label': string; 'aria-labelledby'?: undefined }
  | { 'aria-label'?: undefined; 'aria-labelledby': string }
);

function HeadCell({
  column,
  xstyle,
  width
}: {
  column: Column;
  xstyle?: StyleXStyles;
  width: StyleXStyles;
}) {
  return (
    <th scope="col" {...stylex.props(styles.cell, styles.head, xstyle)}>
      <span aria-hidden="true" {...stylex.props(width)}>
        {column.short}
      </span>
      <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{column.full}</span>
    </th>
  );
}

/** Frame iIFHk: the standings as a table. Order, places and numbers are the caller's. */
export function StandingsTable({
  rows,
  labels,
  limit,
  xstyle,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy
}: StandingsTableProps) {
  const [all, setAll] = useState(false);
  const firstRevealed = useRef<HTMLTableCellElement>(null);
  const cut = !all && limit && rows.length > limit.rows ? limit.rows : rows.length;
  const shown = rows.filter((row, index) => index < cut || row.self);

  // The button leaves the page with the click, so focus moves to the first row it revealed.
  useEffect(() => {
    if (all) firstRevealed.current?.focus();
  }, [all]);

  return (
    <div {...stylex.props(styles.root, xstyle)}>
      <Card xstyle={styles.card}>
        <table
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          {...stylex.props(styles.table)}
        >
          <thead>
            <tr>
              <HeadCell column={labels.place} xstyle={styles.first} width={styles.placeWidth} />
              <th scope="col" {...stylex.props(styles.cell, styles.head, styles.player)}>
                {labels.player}
              </th>
              <HeadCell column={labels.played} width={styles.playedWidth} />
              <HeadCell column={labels.record} width={styles.recordWidth} />
              <HeadCell column={labels.sets} xstyle={styles.last} width={styles.setsWidth} />
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const revealed = all && limit && row === rows[limit.rows];
              return (
                <tr
                  key={row.id}
                  aria-current={row.self ? 'true' : undefined}
                  {...stylex.props(styles.row, row.self && styles.self)}
                >
                  <td {...stylex.props(styles.cell, styles.first, styles.placeValue)}>
                    {row.place}
                    {row.sharedLabel && (
                      <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                        {row.sharedLabel}
                      </span>
                    )}
                  </td>
                  <th
                    scope="row"
                    ref={revealed ? firstRevealed : undefined}
                    tabIndex={revealed ? -1 : undefined}
                    {...stylex.props(styles.cell, styles.player, controlStyles.focusRing)}
                  >
                    <span {...stylex.props(styles.name, row.self && styles.nameSelf)}>
                      {row.name ?? labels.formerPlayer}
                      {row.tag && (
                        <span {...stylex.props(styles.tag, row.self && styles.onSelf)}>
                          {row.tag}
                        </span>
                      )}
                    </span>
                    {row.note && (
                      <span {...stylex.props(styles.note, row.self && styles.onSelf)}>
                        {row.note}
                      </span>
                    )}
                  </th>
                  <td {...stylex.props(styles.cell)}>{row.played}</td>
                  <td {...stylex.props(styles.cell, styles.record)}>
                    <span aria-hidden="true">{row.record}</span>
                    <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                      {row.recordLabel}
                    </span>
                  </td>
                  <td {...stylex.props(styles.cell, styles.last, styles.sets)}>{row.sets}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {shown.length < rows.length && limit && (
        <Button variant="secondary" size="md" onClick={() => setAll(true)}>
          {limit.showAllLabel}
        </Button>
      )}
    </div>
  );
}
