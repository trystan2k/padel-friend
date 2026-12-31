import { Button as BaseButton } from '@base-ui/react/button';
import * as stylex from '@stylexjs/stylex';
import { useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import type { MatchEventDetail } from './match-contracts';
import type { ResultPlayer } from './match-result-model';
import { MatchResultScoreboard } from './MatchResultScoreboard';
import { recordResultStyles as s } from './record-match-result.styles';
import { formatResultMoment, resultMeaning } from './result-rules';
import { ResultMeaning } from './ResultMeaning';
import type { RecordPlayer, RecordResult } from './use-record-result';

/** Frames GPo9z, c0wbmu and NZk5H: what will be sent and what it means. */
export function RecordReviewStep({
  record,
  event,
  group,
  callerId,
  refusedPlayed,
  playedRef,
  onChangePlayed
}: {
  record: RecordResult;
  event: MatchEventDetail;
  group: number;
  callerId: string | null;
  /** The server's message about the time or the court. */
  refusedPlayed: string | null;
  playedRef: Ref<HTMLButtonElement>;
  onChangePlayed: () => void;
}) {
  const { t, i18n } = useTranslation();
  const headingId = useId();
  const { people, score, played, instant, estimate } = record;
  const court = played.court.trim();
  // The wall time of the match, so it is formatted without a zone shift.
  const playedAt = instant ? `${played.date}T${played.time}:00Z` : null;
  const player = (value: RecordPlayer): ResultPlayer => ({
    user_id: value.user_id,
    display_name: value.display_name,
    is_provisional: value.is_provisional ?? false
  });
  const pair = ([first, second]: [RecordPlayer, RecordPlayer]): [ResultPlayer, ResultPlayer] => [
    player(first),
    player(second)
  ];
  const teams = { team_a: pair(people.team_a), team_b: pair(people.team_b) };
  return (
    <>
      <div data-result-section="score-summary">
        <MatchResultScoreboard
          proposal={{ teams, sets: score.sets }}
          callerId={callerId}
          title={event.venue_name}
          place={[
            playedAt && formatResultMoment(playedAt, i18n.language, 'UTC'),
            t('matches.results.group', { number: group })
          ]
            .filter(Boolean)
            .join(' · ')}
          phase="not_sent"
        />
      </div>
      <section data-result-section="facts" aria-labelledby={headingId} {...stylex.props(s.meaning)}>
        <SectionHeader title={t('matches.results.meaning.title')} level={2} id={headingId} />
        <ResultMeaning
          aria-labelledby={headingId}
          meaning={resultMeaning({
            match: event,
            teams,
            sets: score.sets,
            callerId,
            estimate
          })}
          extra={[
            {
              key: 'window',
              icon: 'hourglass',
              tone: 'amber',
              title: t('matches.results.entry.reviewWindow'),
              meta: t('matches.results.entry.noAnswer')
            },
            {
              key: 'played',
              icon: 'map-pin',
              tone: refusedPlayed ? 'red' : undefined,
              title: playedAt
                ? t(`matches.results.entry.${court ? 'playedOnCourt' : 'playedNoCourt'}`, {
                    time: played.time,
                    court
                  })
                : t('matches.results.entry.playedMissing'),
              meta: refusedPlayed ?? t('matches.results.entry.changeTimeCourt'),
              render: <BaseButton ref={playedRef} onClick={onChangePlayed} />
            }
          ]}
        />
      </section>
    </>
  );
}
