import * as stylex from '@stylexjs/stylex';
import { Card } from '../../components/ui/Card/Card';
import { useTranslation } from 'react-i18next';
import { ProvisionalBadge } from '../../components/ui/ProvisionalBadge/ProvisionalBadge';
import type { ResultPlayer } from './match-result-model';
import { matchResultStyles as s } from './match-result.styles';

export function MatchResultTeams({
  teams
}: {
  teams: { team_a: readonly ResultPlayer[]; team_b: readonly ResultPlayer[] };
}) {
  const { t } = useTranslation();
  return (
    <Card render={<section />} xstyle={s.card} aria-label={t('matches.results.confirmPlayers')}>
      <h2 {...stylex.props(s.heading)}>{t('matches.results.confirmPlayers')}</h2>
      {(['team_a', 'team_b'] as const).map((side) => (
        <section key={side} {...stylex.props(s.teamGroup)}>
          <h3 {...stylex.props(s.label)}>{t(`matches.results.teams.${side}`)}</h3>
          <div {...stylex.props(s.row, s.chipRow)}>
            {teams[side].map((player) => (
              <span key={player.user_id} {...stylex.props(s.chip, s.chipGap)}>
                {player.display_name ?? t('matches.results.unknownPlayer')}
                {player.is_provisional && <ProvisionalBadge />}
              </span>
            ))}
          </div>
        </section>
      ))}
      {[...teams.team_a, ...teams.team_b].some((player) => player.is_provisional) && (
        <p {...stylex.props(s.copy)}>{t('player.provisional.reviewNote')}</p>
      )}
    </Card>
  );
}
