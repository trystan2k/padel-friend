import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { isOffline } from '../../lib/connectivity';
import { refreshRoute } from '../../lib/refresh-route';
import type { LeagueDto, LeagueErrorCode, UpdateLeagueChanges } from './league-contracts';
import { leagueErrorCode } from './league-errors';
import type { LeagueFormInput } from './league-form';
import { activateLeague, closeLeague, updateLeague } from './league.functions';

export type LeagueFeedback =
  | { kind: 'success'; key: string }
  | { kind: 'error'; code: LeagueErrorCode }
  /** Something the page did on its own, with no command behind it. */
  | { kind: 'alert'; key: string }
  | null;

/** The League may have moved under the command: read it again before anything else is tried. */
const STALE: readonly LeagueErrorCode[] = [
  'LEAGUE_VERSION_CONFLICT',
  'LEAGUE_UNCONFIRMED',
  'LEAGUE_INVALID_STATE'
];

/** Only the fields that differ from the stored League, so a rename never touches the period. */
function changesFrom(league: LeagueDto, input: LeagueFormInput): UpdateLeagueChanges {
  const changes: UpdateLeagueChanges = {};
  if (input.name !== league.name) changes.name = input.name;
  if (input.description !== league.description) changes.description = input.description;
  if (input.minimum_matches !== league.minimum_matches_for_final_award)
    changes.minimum_matches_for_final_award = input.minimum_matches;
  if (input.end_mode !== league.end_mode) changes.end_mode = input.end_mode;
  if (input.start_date !== league.start_date) changes.start_date = input.start_date;
  if (input.end_date !== league.end_date) changes.end_date = input.end_date;
  return changes;
}

/** Edit, activate and end: the commands of one League and what they answered. */
export function useLeagueCommands(loaded: LeagueDto) {
  const router = useRouter();
  // The latest command result wins until a refreshed loader brings a version at least as new.
  const [result, setResult] = useState<LeagueDto | null>(null);
  const league = result && result.version >= loaded.version ? result : loaded;
  const [busy, setBusy] = useState(false);
  // State lags behind a double tap; the ref does not.
  const running = useRef(false);
  const [feedback, setFeedback] = useState<LeagueFeedback>(null);
  // True only while the reload that follows a command is in flight; once it settles with the
  // standings still disagreeing, the page offers a retry instead of waiting forever.
  const [reloading, setReloading] = useState(false);
  const reload = () => {
    setReloading(true);
    void refreshRoute(router)
      .catch(() => undefined)
      .finally(() => setReloading(false));
  };

  const run = async (command: () => Promise<LeagueDto>, success: string): Promise<boolean> => {
    if (running.current) return false;
    if (isOffline()) {
      setFeedback({ kind: 'error', code: 'LEAGUE_OFFLINE' });
      return false;
    }
    running.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      setResult(await command());
      setFeedback({ kind: 'success', key: success });
      reload();
      return true;
    } catch (error) {
      const code = leagueErrorCode(error);
      setFeedback({ kind: 'error', code });
      if (STALE.includes(code)) reload();
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const target = () => ({ league_id: league.id, expected_version: league.version });

  return {
    league,
    busy,
    feedback,
    reloading,
    clearFeedback: () => setFeedback(null),
    /** For work the page itself had to give up on; `key` is the copy that says why. */
    abandon: (key: string) => setFeedback({ kind: 'alert', key }),
    activate: () => run(() => activateLeague({ data: target() }), 'leagues.detail.activated'),
    end: () => run(() => closeLeague({ data: target() }), 'leagues.detail.closedDone'),
    /** Null once saved (or with nothing to save); otherwise the form shows the code. */
    save: async (input: LeagueFormInput): Promise<LeagueErrorCode | null> => {
      const changes = changesFrom(league, input);
      if (Object.keys(changes).length === 0) return null;
      if (isOffline()) return 'LEAGUE_OFFLINE';
      try {
        setResult(await updateLeague({ data: { ...target(), changes } }));
        setFeedback({ kind: 'success', key: 'leagues.detail.saved' });
        reload();
        return null;
      } catch (error) {
        const code = leagueErrorCode(error);
        if (STALE.includes(code)) reload();
        return code;
      }
    }
  };
}
