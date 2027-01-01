import * as stylex from '@stylexjs/stylex';
import { useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { firstName } from '../../lib/first-name';
import type { LeagueDto, LeagueErrorCode } from './league-contracts';
import { finalResult } from './final-result';
import type { LeagueStandingsResult } from './league-standings-contracts';
import { styles } from './league.styles';

/** "Who would win now", from the live table. */
function useOutcome(standings: LeagueStandingsResult | null): Fact | null {
  const { t, i18n } = useTranslation();
  if (!standings) return null;
  const { winners, runnerUp } = finalResult(standings.entries);
  const nameOf = (name: string | null) => (name ? firstName(name) : t('player.formerPlayer'));
  const [winner] = winners;
  const fact = { key: 'outcome', icon: 'medal', tone: 'green' } as const;
  if (!winner)
    return {
      ...fact,
      title: t('leagues.detail.closeConfirm.noWinner'),
      meta: t('leagues.page.qualify', { count: standings.minimum_matches_for_final_award })
    };
  if (winners.length > 1)
    return {
      ...fact,
      title: t('leagues.detail.closeConfirm.shared', {
        names: new Intl.ListFormat(i18n.language).format(
          winners.map((entry) => nameOf(entry.display_name))
        )
      }),
      meta: t('leagues.detail.closeConfirm.winsEach', { count: winner.wins })
    };
  const values = { count: winner.wins, name: nameOf(runnerUp?.display_name ?? null) };
  return {
    ...fact,
    title: t('leagues.detail.closeConfirm.winner', { name: nameOf(winner.display_name) }),
    meta: !runnerUp
      ? t('leagues.detail.closeConfirm.wins', values)
      : runnerUp.wins < winner.wins
        ? t('leagues.detail.closeConfirm.ahead', { ...values, other: runnerUp.wins })
        : t('leagues.detail.closeConfirm.tiebreak', values)
  };
}

/** Frame d6ANDN: what ending the League does, before the one action that cannot be undone. */
export function EndLeagueSheet({
  league,
  standings,
  awaiting,
  open,
  busy,
  error,
  onClose,
  onConfirm,
  keepRef,
  returnFocus,
  fallbackFocus
}: {
  league: LeagueDto;
  standings: LeagueStandingsResult | null;
  /** Results waiting for review; null when unknown. */
  awaiting: number | null;
  open: boolean;
  busy: boolean;
  error: LeagueErrorCode | null;
  onClose: () => void;
  onConfirm: () => void;
  /** "Keep it going": the safe action holds the first focus. */
  keepRef: RefObject<HTMLButtonElement | null>;
  returnFocus: RefObject<HTMLElement | null>;
  fallbackFocus: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const outcome = useOutcome(standings);
  const confirm = useRef<HTMLButtonElement>(null);
  const facts: Fact[] = [
    ...(outcome ? [outcome] : []),
    ...(awaiting
      ? [
          {
            key: 'waiting',
            icon: 'hourglass' as const,
            tone: 'amber' as const,
            title: t('leagues.detail.closeConfirm.waiting', { count: awaiting }),
            meta: t('leagues.detail.closeConfirm.waitingMeta', { count: awaiting })
          }
        ]
      : [])
  ];
  return (
    <BottomSheet
      alert
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('leagues.detail.closeConfirm.title', { name: league.name })}
      description={t('leagues.detail.closeConfirm.body')}
      busy={busy}
      initialFocus={keepRef}
      returnFocus={returnFocus}
      fallbackFocus={fallbackFocus}
      actions={
        <>
          <Button ref={confirm} variant="destructiveSolid" busy={busy} onClick={onConfirm}>
            {t('leagues.detail.closeConfirm.confirm')}
          </Button>
          <Button ref={keepRef} variant="secondary" disabled={busy} onClick={onClose}>
            {t('leagues.detail.closeConfirm.cancel')}
          </Button>
        </>
      }
    >
      {facts.length > 0 && <FactList facts={facts} />}
      {error && (
        <p role="alert" {...stylex.props(styles.errorText)}>
          {t(`leagues.errors.${error}`)}
        </p>
      )}
    </BottomSheet>
  );
}
