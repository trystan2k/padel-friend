import { useTranslation } from 'react-i18next';
import { Scoreboard } from '../../components/ui/Scoreboard/Scoreboard';
import type { ResultProposal } from './match-result-model';

/** A sent result as the shared `Scoreboard`; the card around it has the heading and the state. */
export function MatchResultScoreboard({ proposal }: { proposal: ResultProposal }) {
  const { t } = useTranslation();
  const players = (side: 'team_a' | 'team_b') =>
    proposal.teams[side].map((player) => ({
      label:
        (player.display_name ?? t('matches.results.unknownPlayer')).split(' ')[0]! +
        (player.is_provisional ? ` (${t('player.provisional.badge')})` : ''),
      name: player.display_name
    }));
  return (
    <Scoreboard
      teams={{ a: players('team_a'), b: players('team_b') }}
      sets={[1, 2, 3].map((position) => {
        const set = proposal.sets.find((entry) => entry.position === position);
        return set
          ? { a: set.team_a_games, b: set.team_b_games, unfinished: !set.completed }
          : null;
      })}
      winner={
        proposal.classification === 'team_a'
          ? 'a'
          : proposal.classification === 'team_b'
            ? 'b'
            : null
      }
      confirmed={proposal.status === 'confirmed'}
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
