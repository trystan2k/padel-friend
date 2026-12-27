import { useRef, useState } from 'react';
import { saveMyNotificationPreferences } from './notifications.functions';

export type Preferences = {
  push_enabled: boolean;
  push_community: boolean;
  push_matches: boolean;
  push_results: boolean;
  push_rankings: boolean;
  push_leagues: boolean;
  push_requests: boolean;
};
export type PreferenceKey = keyof Preferences;

const KEYS = [
  'push_enabled',
  'push_community',
  'push_matches',
  'push_results',
  'push_rankings',
  'push_leagues',
  'push_requests'
] as const satisfies readonly PreferenceKey[];

const DEFAULTS: Preferences = {
  push_enabled: false,
  push_community: true,
  push_matches: true,
  push_results: true,
  push_rankings: true,
  push_leagues: true,
  push_requests: true
};

/** The editable switches of the stored row, or the defaults for a user without one. */
export function toPreferences(row: Preferences | null): Preferences {
  if (!row) return DEFAULTS;
  const preferences = { ...DEFAULTS };
  for (const key of KEYS) preferences[key] = row[key];
  return preferences;
}

let queued: Promise<unknown> = Promise.resolve();

/** Resolves once no save is in flight, also one started by a screen that has been left. */
export function preferenceSavesSettled(): Promise<unknown> {
  return queued;
}

type SaveState = {
  values: Preferences;
  saving: PreferenceKey[];
  /** Changes that could not be stored; the switches show the stored values again. */
  failed: Partial<Preferences>;
  saved: boolean;
};

// The server writes every value at once, so one request runs at a time and always sends the latest
// full set: two quick changes cannot undo each other.
export function usePreferenceSaves(initial: Preferences) {
  const [state, setState] = useState<SaveState>({
    values: initial,
    saving: [],
    failed: {},
    saved: false
  });
  const desired = useRef(initial);
  const stored = useRef(initial);
  const running = useRef(false);

  async function flush() {
    running.current = true;
    try {
      do {
        const next = desired.current;
        await saveMyNotificationPreferences({ data: next });
        stored.current = next;
      } while (KEYS.some((key) => desired.current[key] !== stored.current[key]));
      setState({ values: stored.current, saving: [], failed: {}, saved: true });
    } catch {
      const failed: Partial<Preferences> = {};
      for (const key of KEYS)
        if (desired.current[key] !== stored.current[key]) failed[key] = desired.current[key];
      desired.current = stored.current;
      setState({ values: stored.current, saving: [], failed, saved: false });
    } finally {
      running.current = false;
    }
  }

  function change(patch: Partial<Preferences>) {
    desired.current = { ...desired.current, ...patch };
    const values = desired.current;
    setState((current) => ({
      values,
      saving: KEYS.filter((key) => key in patch || current.saving.includes(key)),
      failed: {},
      saved: false
    }));
    if (!running.current) queued = Promise.all([queued, flush()]);
  }

  return { ...state, change, retry: () => change(state.failed) };
}
