import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { accessibilityStyles } from '../../accessibility.styles';
import { Avatar } from '../Avatar/Avatar';
import type { IconName } from '../Icon/Icon';
import { StatusBadge, type StatusBadgeTone } from '../StatusBadge/StatusBadge';
import { styles } from './scoreboard.styles';

export type ScoreboardSide = 'a' | 'b';

export type ScoreboardPlayer = {
  /** Shown text, such as "You", a name or the former-player label. */
  label: string;
  /** Gives the avatar its initials; null for a player without a name. */
  name: string | null;
  isViewer?: boolean;
};

export type ScoreboardSet = { a: number; b: number; unfinished?: boolean };

type ScoreboardProps = {
  /** Left out, with `pill`, inside a card that already has a heading. */
  title?: string;
  place?: string;
  /** The outcome or the state of the result. */
  pill?: { label: string; tone: StatusBadgeTone; icon?: IconName };
  /** Both pairs, in the order of the result. */
  teams: Record<ScoreboardSide, ScoreboardPlayer[]>;
  /** The viewer's pair is drawn first; null when the viewer did not play. */
  viewerSide?: ScoreboardSide | null;
  /** In play order. A missing or null entry is a set that was not played. */
  sets: (ScoreboardSet | null)[];
  /** Null for a draw or an incomplete match. */
  winner?: ScoreboardSide | null;
  /** The winning pair is lit only once the result is confirmed. */
  confirmed?: boolean;
  /** Not sent yet: nobody is dimmed, the viewer's pair is bold and only played sets have a column. */
  draft?: boolean;
  /** Neither pair is dimmed; the viewer's pair and a confirmed winner are bold (frames DsXAh, BcpYH). */
  equalPairs?: boolean;
  /** The result counts for nobody: no pair and no set is lit or dimmed (frame kLPas). */
  voided?: boolean;
  labels: {
    /** Names the table. */
    table: string;
    /** Heading of the players column. */
    pairs: string;
    set: (number: number) => string;
    notPlayed: string;
    notFinished: string;
  };
  xstyle?: StyleXStyles;
};

const SET_NUMBERS = [1, 2, 3] as const;

/** Frame Gq9hw: the result as a table of pairs by sets. */
export function Scoreboard({
  title,
  place,
  pill,
  teams,
  viewerSide = null,
  sets,
  winner = null,
  confirmed = false,
  draft = false,
  equalPairs = false,
  voided = false,
  labels,
  xstyle
}: ScoreboardProps) {
  const order: ScoreboardSide[] = viewerSide === 'b' ? ['b', 'a'] : ['a', 'b'];
  // A match won in two sets has no third one to draw; at one set each the gap is worth showing.
  const straight =
    !sets[2] &&
    (['a', 'b'] as const).some((side) =>
      [sets[0], sets[1]].every(
        (set) => set && !set.unfinished && set[side] > set[side === 'a' ? 'b' : 'a']
      )
    );
  const columns = SET_NUMBERS.filter((number) =>
    draft ? sets[number - 1] : number < 3 || !straight
  );
  return (
    <div {...stylex.props(styles.card, xstyle)}>
      {title && pill && (
        <div {...stylex.props(styles.heading)}>
          <div {...stylex.props(styles.match)}>
            <p {...stylex.props(styles.name)}>{title}</p>
            {place && <p {...stylex.props(styles.place)}>{place}</p>}
          </div>
          <StatusBadge tone={pill.tone} {...(pill.icon && { icon: pill.icon })}>
            {pill.label}
          </StatusBadge>
        </div>
      )}
      <table {...stylex.props(styles.table)}>
        <caption {...stylex.props(accessibilityStyles.visuallyHidden)}>{labels.table}</caption>
        <thead>
          <tr {...stylex.props(styles.tableRow)}>
            <th scope="col" {...stylex.props(styles.pairColumn)}>
              <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{labels.pairs}</span>
            </th>
            {columns.map((number) => (
              <th key={number} scope="col" {...stylex.props(styles.setColumn, styles.setHeading)}>
                <span aria-hidden="true">{number}</span>
                <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                  {labels.set(number)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {order.map((side, row) => {
            const rowStyle = row === 0 ? styles.firstRow : styles.secondRow;
            const lit = confirmed && winner === side;
            const even = draft || voided || equalPairs;
            return (
              <tr key={side} {...stylex.props(styles.tableRow)}>
                <th scope="row" {...stylex.props(styles.pairColumn, rowStyle)}>
                  <div {...stylex.props(styles.pair)}>
                    <span {...stylex.props(styles.avatars)}>
                      {teams[side].map((player, index) => (
                        <Avatar
                          key={index}
                          name={player.name}
                          tone={player.isViewer ? 'self' : 'court'}
                        />
                      ))}
                    </span>
                    <span
                      {...stylex.props(
                        styles.names,
                        lit && styles.lit,
                        even && styles.draft,
                        even && side === viewerSide && styles.lit
                      )}
                    >
                      {teams[side].map((player, index) => (
                        <span key={index}>{player.label}</span>
                      ))}
                    </span>
                  </div>
                </th>
                {columns.map((number) => {
                  const set = sets[number - 1];
                  const other = side === 'a' ? 'b' : 'a';
                  const won = !!set && !set.unfinished && set[side] > set[other];
                  return (
                    <td
                      key={number}
                      {...stylex.props(
                        styles.setColumn,
                        rowStyle,
                        row === 1 && styles.secondRowSet,
                        styles.games,
                        won && styles.won,
                        voided && styles.draft
                      )}
                    >
                      {set ? (
                        <>
                          {set[side]}
                          {set.unfinished && (
                            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                              {' '}
                              {labels.notFinished}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">–</span>
                          <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
                            {labels.notPlayed}
                          </span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
