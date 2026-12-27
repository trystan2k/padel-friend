import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import { OptionCard } from '../../components/ui/OptionCard/OptionCard';
import { formatDisplayLevel } from '../player/rating-config';
import { pairBalance, pairSplits, plannedSplitIndex, shortNames } from './match-pairs';
import type { PairGroup, PairSplit } from './match-pairs';
import { matchPairsStyles as s } from './match-pairs.styles';

export function SetPairsDialog({
  group,
  pending,
  error,
  returnFocus,
  onClose,
  onSave,
  onClear
}: {
  group: PairGroup;
  pending: boolean;
  /** Translation key of the failed command. */
  error: string | null;
  returnFocus: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onSave: (teams: PairSplit<string>) => void;
  onClear: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  // A choice belongs to the players it was made for.
  const lineUp = group.attemptIds?.join() ?? '';
  const [choice, setChoice] = useState<{ lineUp: string; value: string } | null>(null);
  const selected =
    choice?.lineUp === lineUp
      ? choice.value
      : String(plannedSplitIndex(group.players.map((player) => player.planned_team)));
  const names = shortNames(group.players, t('home.ranking.unnamed'));
  const [a, b, c, d] = group.players;
  const options = a && b && c && d ? pairSplits([0, 1, 2, 3] as const) : [];
  const teamName = ([first, second]: [number, number]) =>
    t('matches.pairs.team', { first: names[first], second: names[second] });
  const levelsOf = ([first, second]: [number, number]) =>
    [
      group.players[first]?.display_level ?? null,
      group.players[second]?.display_level ?? null
    ] as const;
  const averages = (split: PairSplit<number>) => {
    const balance = pairBalance(levelsOf(split.teamA), levelsOf(split.teamB));
    return balance
      ? t('matches.pairs.averages', {
          first: formatDisplayLevel(balance.teamA, locale),
          second: formatDisplayLevel(balance.teamB, locale)
        })
      : undefined;
  };
  function save() {
    const split = options[Number(selected)];
    const ids = group.attemptIds;
    if (!split || !ids) return;
    const idsOf = ([first, second]: [number, number]): [string, string] => [
      ids[first]!,
      ids[second]!
    ];
    onSave({ teamA: idsOf(split.teamA), teamB: idsOf(split.teamB) });
  }
  return (
    <BottomSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      busy={pending}
      returnFocus={returnFocus}
      title={t('matches.pairs.sheetTitle')}
      description={t('matches.pairs.sheetContext', { number: group.group })}
      actions={
        <>
          <Button size="lg" busy={pending} disabled={!group.attemptIds} onClick={save}>
            {t(pending ? 'matches.pairs.saving' : 'matches.pairs.save')}
          </Button>
          <Button variant="secondary" size="md" disabled={pending} onClick={onClose}>
            {t('matches.pairs.cancel')}
          </Button>
        </>
      }
    >
      {error && (
        <Notice tone="error" render={<div role="alert" />}>
          {t(error)}
        </Notice>
      )}
      <RadioGroup
        aria-label={t('matches.pairs.sheetTitle')}
        value={selected}
        onValueChange={(value) => setChoice({ lineUp, value })}
        disabled={pending}
        {...stylex.props(s.options)}
      >
        {options.map((split, index) => (
          <OptionCard
            key={index}
            value={String(index)}
            title={t('matches.pairs.option', {
              teamA: teamName(split.teamA),
              teamB: teamName(split.teamB)
            })}
            meta={averages(split)}
          />
        ))}
      </RadioGroup>
      {group.paired && (
        <Button variant="ghost" size="md" disabled={pending} onClick={onClear}>
          {t('matches.pairs.clear')}
        </Button>
      )}
    </BottomSheet>
  );
}
