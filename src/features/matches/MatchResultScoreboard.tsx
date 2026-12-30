import { useTranslation } from 'react-i18next';
import { Scoreboard } from '../../components/ui/Scoreboard/Scoreboard';
import type { StatusBadgeTone } from '../../components/ui/StatusBadge/StatusBadge';
import type { ResultPlayer, ResultProposal } from './match-result-model';
import { resultOutcome, viewerSide, type ResultPhase, type ResultSide } from './result-rules';

const PHASE_TONES: Record<ResultPhase | 'not_sent', StatusBadgeTone> = {
  not_sent: 'neutral',
  pending: 'warning',
  confirming: 'warning',
  ranked_blocked: 'warning',
  disputed: 'danger',
  voided: 'neutral',
  confirmed: 'positive'
};

const PHASE_ICONS = {
  not_sent: 'pencil',
  pending: 'hourglass',
  confirming: 'hourglass',
  ranked_blocked: 'hourglass',
  disputed: 'flag',
  voided: 'circle-slash',
  confirmed: 'circle-check'
} as const;

const scoreboardSide = (side: ResultSide) => (side === 'team_a' ? 'a' : 'b');

/**
 * A result, sent or still a draft, as the shared `Scoreboard`. Without `title` and `phase` the card
 * around it has the heading and the state.
 */
export function MatchResultScoreboard({
  proposal,
  callerId = null,
  title,
  place,
  phase,
  neutral = false
}: {
  proposal: Pick<ResultProposal, 'sets'> &
    Partial<Pick<ResultProposal, 'status'>> & {
      teams: Record<ResultSide, readonly ResultPlayer[]>;
    };
  /** Draws the viewer's pair first and calls them "You". */
  callerId?: string | null;
  title?: string;
  place?: string;
  /** The pill beside `title`; `not_sent` for a draft. */
  phase?: ResultPhase | 'not_sent';
  /** Names everybody, for a viewer who settles the result instead of having played it. */
  neutral?: boolean;
}) {
  const { t } = useTranslation();
  const viewer = neutral ? null : callerId;
  const side = viewerSide(proposal.teams, viewer);
  const outcome = resultOutcome(proposal.teams, proposal.sets, viewer);
  const players = (team: ResultSide) =>
    proposal.teams[team].map((player) => {
      const isViewer = player.user_id === viewer;
      return {
        label: isViewer
          ? t('matches.results.you')
          : (player.display_name ?? t('matches.results.unknownPlayer')) +
            (player.is_provisional ? ` (${t('player.provisional.badge')})` : ''),
        name: player.display_name,
        isViewer
      };
    });
  return (
    <Scoreboard
      title={title}
      place={place}
      pill={
        phase && {
          label: t(
            `matches.results.pill.${phase === 'ranked_blocked' ? 'pending' : phase === 'not_sent' ? 'notSent' : phase}`
          ),
          tone: PHASE_TONES[phase],
          icon: PHASE_ICONS[phase]
        }
      }
      teams={{ a: players('team_a'), b: players('team_b') }}
      viewerSide={side && scoreboardSide(side)}
      sets={[1, 2, 3].map((position) => {
        const set = proposal.sets.find((entry) => entry.position === position);
        return set
          ? { a: set.team_a_games, b: set.team_b_games, unfinished: !set.completed }
          : null;
      })}
      winner={outcome.code === 'win' ? scoreboardSide(outcome.winner) : null}
      voided={phase === 'voided'}
      draft={phase === 'not_sent'}
      equalPairs={title !== undefined}
      confirmed={phase ? phase === 'confirmed' : proposal.status === 'confirmed'}
      labels={{
        table: t('matches.results.setScores'),
        pairs: t('matches.results.matrixTeams'),
        set: (number) => t('matches.results.setNumber', { number }),
        notPlayed: t('matches.results.setState.notPlayed'),
        notFinished: t('matches.results.setState.inProgress')
      }}
    />
  );
}
