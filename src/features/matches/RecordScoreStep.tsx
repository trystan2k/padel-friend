import * as stylex from '@stylexjs/stylex';
import { useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui/Avatar/Avatar';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { Notice } from '../../components/ui/Notice/Notice';
import { SetScore, type SetScoreHandle } from '../../components/ui/SetScore/SetScore';
import { SwitchRow } from '../../components/ui/SwitchRow/SwitchRow';
import { TextButton } from '../../components/ui/TextLink/TextLink';
import { recordResultStyles as s } from './record-match-result.styles';
import { resultOutcome, shortName, viewerSide } from './result-rules';
import { resultVerdict } from './ResultMeaning';
import type { SetRowState } from './result-score-entry';
import type { RecordResult } from './use-record-result';

/** The viewer's pair first: the order of the columns, never of the data sent. */
export function scoreSides(people: RecordResult['people'], callerId: string | null) {
  return viewerSide(people, callerId) === 'team_b'
    ? (['team_b', 'team_a'] as const)
    : (['team_a', 'team_b'] as const);
}

/** Why a set is wrong, or null while the player has not finished with it. */
export function shownError(record: RecordResult, row: SetRowState): 'server' | 'client' | null {
  if (record.failedSet === row.position) return 'server';
  return row.error !== null && (record.attempted || record.touched.includes(row.position))
    ? 'client'
    : null;
}

/** Frames lKv9B, XySt5, wsXWA, bBkPc and fYzda. */
export function RecordScoreStep({
  record,
  callerId,
  refused,
  handles
}: {
  record: RecordResult;
  callerId: string | null;
  /** The server's message for the set it refused. */
  refused: string;
  /** The sets on screen by position, for moving focus to one. */
  handles: RefObject<(SetScoreHandle | null)[]>;
}) {
  const { t } = useTranslation();
  const { people, entry, score } = record;
  const addThird = useRef<HTMLButtonElement>(null);
  const columns = scoreSides(people, callerId).map((side) => {
    const members = [...people[side]].sort(
      (a, b) => Number(b.user_id === callerId) - Number(a.user_id === callerId)
    );
    const [first, second] = members.map((player) =>
      player.user_id === callerId
        ? t('matches.results.you')
        : (shortName(player.display_name) ?? t('matches.results.unknownPlayer'))
    );
    return { side, members, name: t('matches.results.groups.pair', { first, second }) };
  });
  const outcome =
    score.errors.length === 0 && record.failedSet === null
      ? resultOutcome(people, score.sets, callerId)
      : null;

  function renderSet(row: SetRowState) {
    const set = entry.sets[row.position];
    const number = row.position + 1;
    const invalid = shownError(record, row);
    const [first, second] = columns.map((column) => ({
      key: column.side,
      name: column.name,
      value: set[column.side],
      onChange: (games: number) => record.changeGames(row.position, column.side, games),
      label: t('matches.results.entry.games', { number, team: column.name }),
      addLabel: t('matches.results.increase', { number, team: column.name }),
      removeLabel: t('matches.results.decrease', { number, team: column.name })
    }));
    const extra = row.position === 2 && score.third === 'extra';
    return (
      <div key={row.position} {...stylex.props(s.sets)}>
        <SetScore
          ref={(handle) => {
            handles.current[row.position] = handle;
          }}
          label={t('matches.results.setNumber', { number })}
          pairs={[first!, second!]}
          error={
            invalid === 'server'
              ? refused
              : invalid === 'client'
                ? t(
                    row.error === 'decided'
                      ? 'matches.results.errors.thirdSetAfterDecided'
                      : 'matches.results.entry.scoreRange'
                  )
                : null
          }
          errorAction={
            invalid === 'client' && row.canStop
              ? {
                  label: t('matches.results.entry.weStopped'),
                  onClick: () => {
                    flushSync(() => record.stopAt(row.position));
                    // The action goes away with the error: stay on its set.
                    handles.current[row.position]?.focus();
                  }
                }
              : undefined
          }
          onBlur={() => record.touch(row.position)}
        />
        {(row.stopped || extra) && (
          <div {...stylex.props(s.stopped)}>
            <span {...stylex.props(s.stoppedLabel)}>
              {row.stopped && t('matches.results.entry.weStopped')}
            </span>
            {extra && (
              <TextButton
                onClick={() => {
                  flushSync(() => record.setThird('thirdAfterDecided', false));
                  addThird.current?.focus();
                }}
              >
                {t('matches.results.entry.removeThirdSet')}
              </TextButton>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div data-result-section="sets" {...stylex.props(s.sets)}>
        <div {...stylex.props(s.headings)}>
          <div {...stylex.props(s.headingRow)}>
            <span aria-hidden="true" {...stylex.props(s.headingSpace)} />
            {columns.map((column) => (
              <div key={column.side} {...stylex.props(s.pairHeading)}>
                <span {...stylex.props(s.avatars)}>
                  {column.members.map((player) => (
                    <Avatar
                      key={player.user_id}
                      name={player.display_name}
                      tone={player.user_id === callerId ? 'self' : 'player'}
                    />
                  ))}
                </span>
                <span {...stylex.props(s.pairName)}>{column.name}</span>
              </div>
            ))}
          </div>
        </div>
        {score.rows.filter((row) => row.position < 2).map(renderSet)}
        {score.third === 'switch' && (
          <ListCard render={<div />}>
            <SwitchRow
              title={t('matches.results.entry.thirdSetQuestion')}
              meta={t('matches.results.entry.thirdSetOff')}
              checked={entry.thirdAfterSplit}
              onCheckedChange={(checked) => record.setThird('thirdAfterSplit', checked)}
            />
          </ListCard>
        )}
        {score.rows.filter((row) => row.position === 2).map(renderSet)}
        {score.third === 'extra' && !entry.thirdAfterDecided && (
          <TextButton
            ref={addThird}
            xstyle={s.addThird}
            onClick={() => {
              flushSync(() => record.setThird('thirdAfterDecided', true));
              handles.current[2]?.focus();
            }}
          >
            {t('matches.results.entry.addThirdSet')}
          </TextButton>
        )}
      </div>
      {/* Stays mounted, so the outcome is announced when it appears. */}
      <output>
        {outcome && (
          <Notice tone={outcome.code === 'win' ? 'success' : 'neutral'}>
            {resultVerdict(t, outcome)}
          </Notice>
        )}
      </output>
    </>
  );
}
