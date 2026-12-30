import * as stylex from '@stylexjs/stylex';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { Notice } from '../../components/ui/Notice/Notice';
import { MANAGEMENT_ERROR_COPY } from './match-management-error-copy';
import type { ManagementParticipant } from './match-management-model';
import { pairGroups, type PairGroup, type PairSplit } from './match-pairs';
import { matchPairsStyles as s } from './match-pairs.styles';
import type { MatchRosterEntry } from './match-registration-model';
import { courtPairs, PairedCourt } from './PairedCourt';
import { SetPairsDialog } from './SetPairsDialog';
import { useMatchManagement } from './use-match-management';

type Commands = ReturnType<typeof useMatchManagement>;

/**
 * Planned pairs on Match detail: the court of every paired group, and for the organizer the card
 * that sets, changes and clears them. Only full groups can be paired.
 */
export function MatchPairsSection({
  eventId,
  roster,
  participants,
  callerOrder,
  canManage,
  courtAbove
}: {
  eventId: string;
  /** Null when it could not be read, which says nothing about who is playing. */
  roster: MatchRosterEntry[] | null;
  participants: ManagementParticipant[];
  callerOrder: number | null;
  /** The organizer of an open match that has not started. */
  canManage: boolean;
  /** The group whose court the page already draws. */
  courtAbove?: number | undefined;
}) {
  const { t } = useTranslation();
  const { pending, setPairs } = useMatchManagement(eventId);
  // The group as it was opened, so the sheet and its error stay when the players change.
  const [editing, setEditing] = useState<PairGroup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<'saved' | 'cleared' | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const groups = pairGroups(roster ?? [], participants);
  const live = editing && groups.find((group) => group.group === editing.group);
  const current = editing && (live ?? editing);
  // A refresh can put other players under the open sheet. Say so before anything is saved; the
  // sheet then drops the choice made for the players it was opened with.
  if (editing && live?.attemptIds && live.attemptIds.join() !== editing.attemptIds?.join()) {
    setEditing(live);
    setError('matches.pairs.playersChanged');
  } else if (roster && editing && !live && error !== 'matches.pairs.playersChanged') {
    setError('matches.pairs.playersChanged');
  }

  async function run(teams: PairSplit<string> | null) {
    if (!current) return;
    setError(null);
    setSaved(null);
    const result: Awaited<ReturnType<Commands['setPairs']>> = await setPairs(current.group, teams);
    if (result === 'ok') {
      setSaved(teams ? 'saved' : 'cleared');
      setEditing(null);
    } else
      setError(
        result === 'offline'
          ? 'matches.management.offline'
          : result === 'stale_attempt' || result === 'invalid'
            ? 'matches.pairs.playersChanged'
            : MANAGEMENT_ERROR_COPY[result]
      );
  }

  const visible = groups.filter(
    (group) => (group.paired && group.group !== courtAbove) || (canManage && group.attemptIds)
  );
  if (!visible.length && !current) return null;
  return (
    <div {...stylex.props(s.section)}>
      {visible.map((group) => (
        <PairGroupView
          key={group.group}
          group={group}
          callerOrder={callerOrder}
          court={group.group !== courtAbove}
          several={groups.length > 1}
          canManage={canManage && group.attemptIds !== null}
          onEdit={(button) => {
            trigger.current = button;
            setError(null);
            setSaved(null);
            setEditing(group);
          }}
        />
      ))}
      <output aria-live="polite" {...stylex.props(s.feedback)}>
        {saved ? t(`matches.pairs.${saved}`) : null}
      </output>
      {current && (
        <SetPairsDialog
          key={current.group}
          group={current}
          pending={pending}
          error={error}
          returnFocus={trigger}
          onClose={() => setEditing(null)}
          onSave={(teams) => void run(teams)}
          onClear={() => void run(null)}
        />
      )}
    </div>
  );
}

function PairGroupView({
  group,
  callerOrder,
  several,
  canManage,
  court,
  onEdit
}: {
  group: PairGroup;
  callerOrder: number | null;
  several: boolean;
  canManage: boolean;
  court: boolean;
  onEdit: (button: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const titleId = useId();
  const bodyId = useId();
  const own = group.players.some((player) => player.accepted_order === callerOrder);
  const pairs = courtPairs(
    group.players.map((player) => ({
      display_name: player.display_name,
      level: player.display_level,
      is_self: player.accepted_order === callerOrder,
      pair: player.planned_team ?? null
    }))
  );
  const number = group.group;
  return (
    <>
      {court && pairs && (
        <section aria-labelledby={headingId} {...stylex.props(s.court)}>
          <PairedCourt
            pairs={pairs}
            head={
              <div {...stylex.props(s.courtHead)}>
                <h2 id={headingId} {...stylex.props(s.courtTitle)}>
                  {t('home.nextMatch.group', { number })}
                </h2>
                <span {...stylex.props(s.courtPlaces)}>
                  {t(own ? 'home.nextMatch.fullGroup' : 'matches.pairs.full')}
                </span>
              </div>
            }
          />
        </section>
      )}
      {canManage && group.needsNewPairs && (
        <Notice tone="warning">{t('matches.pairs.outdated')}</Notice>
      )}
      {canManage && (
        <Card render={<section aria-labelledby={titleId} />}>
          <div {...stylex.props(s.cardText)}>
            <h2 id={titleId} {...stylex.props(s.cardTitle)}>
              {several ? t('matches.pairs.titleGroup', { number }) : t('matches.pairs.title')}
            </h2>
            <p id={bodyId} {...stylex.props(s.cardBody)}>
              {group.paired
                ? t('matches.pairs.changeNote')
                : t(group.needsNewPairs ? 'matches.pairs.outdatedBody' : 'matches.pairs.none', {
                    number
                  })}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            aria-describedby={`${titleId} ${bodyId}`}
            xstyle={s.cardAction}
            onClick={(event) => onEdit(event.currentTarget)}
          >
            {t(group.paired ? 'matches.pairs.change' : 'matches.pairs.set')}
          </Button>
        </Card>
      )}
    </>
  );
}
