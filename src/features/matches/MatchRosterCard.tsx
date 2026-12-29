import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { ProvisionalBadge } from '../../components/ui/ProvisionalBadge/ProvisionalBadge';
import { playerInitials } from '../../lib/player-initials';
import type { ManagementParticipant } from './match-management-model';
import type { MatchRosterEntry } from './match-registration-model';
import { requiresMatchReconfirmation } from './match-reconfirmation-model';
import { MatchParticipantActions } from './MatchParticipantActions';
import { matchRegistrationStyles as s } from './match-registration.styles';

export function MatchRosterCard({
  eventId,
  roster,
  participants,
  callerOrder,
  waiting,
  disabled = false
}: {
  eventId: string;
  roster: MatchRosterEntry[];
  participants?: ManagementParticipant[];
  callerOrder: number | null;
  /** What the players in reserve wait for. */
  waiting: 'group' | 'queue';
  disabled?: boolean;
  started?: boolean;
}) {
  const { t } = useTranslation();
  // Safe roster owns published positions; management supplies only missing
  // accepted rows and action targets, never changes public read permissions.
  const entries = [...roster];
  let playingIndex = 0;
  let reserveIndex = 0;
  for (const player of [...(participants ?? [])].sort(
    (a, b) => a.accepted_order - b.accepted_order
  )) {
    if (requiresMatchReconfirmation(player) || player.participation === null) continue;
    if (player.participation === 'playing') playingIndex += 1;
    else reserveIndex += 1;
    if (entries.some((entry) => entry.accepted_order === player.accepted_order)) continue;
    entries.push({
      accepted_order: player.accepted_order,
      display_name: player.display_name,
      display_level: player.display_level,
      is_provisional: player.is_provisional,
      participation: player.participation,
      registration_source: 'member',
      group_number: player.participation === 'playing' ? Math.ceil(playingIndex / 4) : null,
      reserve_position: player.participation === 'playing' ? null : reserveIndex
    });
  }
  entries.sort((a, b) => a.accepted_order - b.accepted_order);
  const sections = new Map<string, MatchRosterEntry[]>();
  for (const entry of entries) {
    const key =
      entry.participation === 'playing'
        ? `group-${entry.group_number ?? 1}`
        : entry.participation === 'reserve_not_playing'
          ? 'notPlaying'
          : 'reserve';
    sections.set(key, [...(sections.get(key) ?? []), entry]);
  }
  // A filling group follows the complete ones. A caller's lone row carries its own number.
  const fillingNumber =
    sections.get('reserve')?.[0]?.group_number ??
    [...sections.keys()].filter((key) => key.startsWith('group-')).length + 1;
  const awaiting = participants?.filter(requiresMatchReconfirmation) ?? [];
  const renderRow = (entry: MatchRosterEntry, awaitingConsent = false) => {
    const own = entry.accepted_order === callerOrder;
    const name = own
      ? t('matchRegistration.roster.you')
      : (entry.display_name ?? t('matchRegistration.roster.playerFallback'));
    const participant = participants?.find(
      (player) => player.accepted_order === entry.accepted_order
    );
    const filling = entry.participation === 'reserve' && waiting === 'group';
    const placement = awaitingConsent
      ? t('matchRegistration.roster.awaitingTitle')
      : entry.participation === 'playing'
        ? t('matchRegistration.roster.playingLabel')
        : filling
          ? t('matches.pills.groupFilling')
          : entry.reserve_position === null
            ? t('matchRegistration.badges.reserve')
            : t('matchRegistration.place.reservePosition', { position: entry.reserve_position });
    const showsLevel = entry.participation === 'playing' || filling;
    return (
      <div
        key={entry.accepted_order}
        {...stylex.props(
          s.playerRow,
          !participants && s.passivePlayerRow,
          own && s.playerHighlight
        )}
      >
        <span aria-hidden="true" {...stylex.props(s.initials, own && s.ownInitials)}>
          {/* The label says "You"; the initials stay the player's own, as on the court. */}
          {playerInitials(entry.display_name ?? t('matchRegistration.roster.playerFallback'))}
        </span>
        <div {...stylex.props(s.playerIdentity)}>
          <span {...stylex.props(s.playerName)}>{name}</span>
          {entry.is_provisional && (
            <span {...stylex.props(s.provisionalSlot)}>
              <ProvisionalBadge />
            </span>
          )}
          {!participants && (
            <span {...stylex.props(s.visuallyHidden)}>
              {t(
                entry.participation === 'playing'
                  ? 'matchRegistration.badges.playing'
                  : filling
                    ? 'matches.pills.groupFilling'
                    : entry.participation === 'reserve'
                      ? 'matchRegistration.badges.reserve'
                      : 'matchRegistration.badges.reserveNotPlaying'
              )}
            </span>
          )}
          {(own || entry.registration_source === 'guest') && (
            <span {...stylex.props(s.visuallyHidden)}>
              {t(
                `matchRegistration.badges.${entry.registration_source === 'guest' ? 'guest' : entry.registration_source === 'creator' ? 'creator' : 'member'}`
              )}
            </span>
          )}
          {participants && (
            <span {...stylex.props(s.meta)}>
              {awaitingConsent
                ? t('matchRegistration.roster.awaitingStatus')
                : t(
                    entry.display_level === null
                      ? 'matchRegistration.roster.playerDetailUnrated'
                      : 'matchRegistration.roster.playerDetail',
                    {
                      level: entry.display_level,
                      placement
                    }
                  )}
            </span>
          )}
        </div>
        {participant && !own ? (
          <MatchParticipantActions
            eventId={eventId}
            attemptId={participant.attempt_id}
            targetUserId={participant.user_id}
            name={name}
            disabled={disabled}
          />
        ) : !participants ? (
          <span
            aria-label={
              showsLevel && entry.display_level !== null
                ? t('matchRegistration.roster.level', { level: entry.display_level })
                : undefined
            }
            {...stylex.props(s.meta)}
          >
            {showsLevel
              ? entry.display_level
              : entry.reserve_position === null
                ? t('matchRegistration.badges.reserve')
                : t('matchRegistration.roster.position', { position: entry.reserve_position })}
          </span>
        ) : null}
      </div>
    );
  };
  return (
    <section aria-label={t('matchRegistration.aria.roster')} {...stylex.props(s.panel)}>
      <h2
        id={participants ? 'match-participants-management-heading' : undefined}
        tabIndex={participants ? -1 : undefined}
        {...stylex.props(s.title)}
      >
        {t(
          participants ? 'matchRegistration.roster.manageTitle' : 'matchRegistration.roster.title'
        )}
      </h2>
      {[...sections.entries()].map(([key, players]) => (
        <div key={key} {...stylex.props(s.rosterSection)}>
          <h3 {...stylex.props(s.rosterTitle)}>
            {key.startsWith('group-')
              ? t('matchRegistration.roster.groupTitle', { group: Number(key.slice(6)) })
              : key === 'notPlaying'
                ? t('matchRegistration.roster.notPlayingTitle')
                : waiting === 'group'
                  ? t('matchRegistration.roster.fillingTitle', { group: fillingNumber })
                  : t('matchRegistration.roster.reserveTitle')}
          </h3>
          {players.map((entry) => renderRow(entry))}
        </div>
      ))}
      {awaiting.length > 0 && (
        <div {...stylex.props(s.rosterSection)}>
          <h3 {...stylex.props(s.rosterTitle)}>{t('matchRegistration.roster.awaitingTitle')}</h3>
          {awaiting.map((player) =>
            renderRow(
              {
                accepted_order: player.accepted_order,
                display_name: player.display_name,
                display_level: player.display_level,
                is_provisional: player.is_provisional,
                participation: 'reserve_not_playing',
                registration_source: 'member',
                group_number: null,
                reserve_position: null
              },
              true
            )
          )}
        </div>
      )}
      {waiting === 'queue' && (
        <p {...stylex.props(s.note)}>{t('matchRegistration.roster.orderNote')}</p>
      )}
      {awaiting.length > 0 && (
        <p {...stylex.props(s.note)}>{t('matchRegistration.roster.awaitingNote')}</p>
      )}
    </section>
  );
}
