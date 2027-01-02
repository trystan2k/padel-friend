import { useRouter, type AnyRouter, type NavigateOptions } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { isOffline } from '../../lib/connectivity';
import { usePageAddress } from '../../lib/use-page-address';

/** What a screen makes of the data preloaded for the chosen community. */
export type SwitchVerdict =
  | 'ok'
  | 'failed'
  | 'notMember'
  /** Readable, but another address of it fits better. It must use the same data. */
  | { destination: NavigateOptions };

export type SwitchFailure = {
  /** Null stands for all communities. */
  id: string | null;
  name: string;
  /** The community that stays on screen. */
  current: string;
  reason: 'failed' | 'offline' | 'notMember';
  /** The page it belongs to. */
  page: string;
  /** The player moved on, or has another dialog open: shown on the page, not in the sheet. */
  onPage: boolean;
};

type Pending = { id: string | null; name: string; pages: string[] };

type State = {
  pending: Pending | null;
  failure: SwitchFailure | null;
  /** The community just switched to, to be announced. */
  shown: string | null;
};

const initial: State = { pending: null, failure: null, shown: null };

// One per router, so a switch outlives the head of the page that started it.
const stores = new WeakMap<object, ReturnType<typeof createStore>>();

function createStore() {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    /** The number of the latest tap: an older answer is dropped. */
    latest: 0,
    get: () => state,
    set: (next: Partial<State>) => {
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
}

function storeOf(router: object) {
  let store = stores.get(router);
  if (!store) {
    store = createStore();
    stores.set(router, store);
  }
  return store;
}

const addressOf = ({ pathname, searchStr }: { pathname: string; searchStr: string }) =>
  `${pathname}${searchStr}`;

/** A dialog that is not the switcher's own sheet. */
const otherDialogOpen = () =>
  Array.from(
    document.querySelectorAll('[role="dialog"], [role="alertdialog"]'),
    (dialog) => !dialog.matches('[data-closed], [data-ending-style]') && dialog
  ).some((dialog) => dialog && !dialog.querySelector('[data-community-switcher]'));

type SwitchRequest<Data> = {
  id: string | null;
  name: string;
  current: string;
  destination: NavigateOptions;
  /** Reads the loader data of the destination. */
  read: (data: Data) => SwitchVerdict;
};

/**
 * Loads the destination first and navigates only when its data is there, so a failure leaves the
 * address, the history and the data on screen as they were.
 */
async function runSwitch<Data>(router: AnyRouter, request: SwitchRequest<Data>) {
  const { id, name, current, destination, read } = request;
  const store = storeOf(router);
  const tap = ++store.latest;
  const from = addressOf(router.state.location);
  store.set({ pending: { id, name, pages: [from] }, failure: null, shown: null });
  // Neither an earlier visit nor an earlier failed try may answer for this one. Other pages keep
  // theirs: a switch that fails must cost the player nothing.
  const targets = new Set(
    router.matchRoutes(router.buildLocation(destination)).map((match) => match.id)
  );
  router.clearCache({ filter: (match) => targets.has(match.id) });
  const matches = await router.preloadRoute(destination);
  if (tap !== store.latest) return;
  const moved = addressOf(router.state.location) !== from;
  const last = matches?.at(-1);
  // A guard sent the preload elsewhere, such as to the login: no retry can work, so go and let the
  // router follow it.
  if (
    last &&
    last.routeId !== router.matchRoutes(router.buildLocation(destination)).at(-1)?.routeId
  ) {
    store.set({ pending: null });
    if (!moved) await router.navigate(destination);
    return;
  }
  const data = last?.loaderData;
  const verdict = data === undefined ? 'failed' : read(data);
  if (verdict === 'failed' || verdict === 'notMember') {
    const reason = verdict === 'failed' && isOffline() ? 'offline' : verdict;
    store.set({
      pending: null,
      failure: {
        id,
        name,
        current,
        reason,
        page: addressOf(router.state.location),
        onPage: moved || otherDialogOpen()
      }
    });
    return;
  }
  // The player moved on: nothing may pull them back.
  if (moved) return store.set({ pending: null });
  const next = verdict === 'ok' ? destination : verdict.destination;
  store.set({
    pending: { id, name, pages: [from, addressOf(router.buildLocation(next))] }
  });
  await router.navigate(next);
  if (tap === store.latest) store.set({ pending: null, shown: name });
}

export function useCommunitySwitch() {
  const router = useRouter();
  const store = storeOf(router);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const page = usePageAddress();
  return {
    /** The switch in flight on this page. */
    pending: state.pending?.pages.includes(page) ? state.pending : null,
    failure: state.failure?.page === page ? state.failure : null,
    shown: state.shown,
    switchTo: <Data>(request: SwitchRequest<Data>) => void runSwitch(router, request),
    /** Keeps the community on screen: a late answer is dropped. */
    cancel: () => {
      store.latest += 1;
      store.set({ pending: null, failure: null });
    },
    dismiss: () => store.set({ failure: null })
  };
}

/**
 * What failed. The sheet adds the community that stays, when one is on screen, and what to do; the
 * notice on a page says neither, as that page may show something else and has nothing to tap.
 */
export function failureText(
  t: (key: string, options: Record<string, string>) => string,
  { reason, name, current }: SwitchFailure,
  inSheet: boolean
) {
  const values = { name, current };
  return [
    t(`communitySwitcher.${reason}`, values),
    inSheet && current && t('communitySwitcher.stillIn', values),
    inSheet && reason !== 'notMember' && t(`communitySwitcher.${reason}Retry`, values)
  ]
    .filter(Boolean)
    .join(' ');
}
