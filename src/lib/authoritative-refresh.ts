/**
 * `idle` before the first outcome, `fresh` after a successful read, `stale` after a failed one,
 * `stopped` after an authentication failure.
 */
export type RefreshStatus = 'idle' | 'fresh' | 'stale' | 'stopped';

/** A refresh that read nothing on purpose: the reader's status stays as it was. */
export const SKIPPED = Symbol('refresh-skipped');

export type RefreshContext = {
  /** False once this read's scope was stopped or replaced: its result must be discarded. */
  isCurrent: () => boolean;
};

export type RefreshLoopOptions = {
  refresh: (context: RefreshContext) => Promise<unknown>;
  /** Reads the route's loaders, so any route read settles this reader's freshness too. */
  route?: boolean;
  /** A fatal failure (expired session) stops the reader for good. */
  isFatal?: (error: unknown) => boolean;
  onStatus?: (status: RefreshStatus) => void;
  onFatal?: (error: unknown) => void;
};

export type RefreshLoop = {
  start: () => void;
  stop: () => void;
  /** Runs a read now (single-flight): used when a deadline passes, never to write. */
  refreshNow: () => void;
};

/** The session-expiry signal every authenticated server function throws. */
export function isUnauthenticatedError(error: unknown) {
  return error instanceof Error && error.message === 'UNAUTHENTICATED';
}

function isActive() {
  return (
    document.visibilityState === 'visible' && (typeof navigator === 'undefined' || navigator.onLine)
  );
}

/** What a read did: `skipped` read nothing, on purpose or because the page cannot read now. */
export type RereadOutcome = 'read' | 'skipped' | 'failed';

type Reader = {
  refreshNow: () => Promise<RereadOutcome>;
  settle: (ok: boolean) => void;
  route: boolean;
};

/** Every started reader: what is on screen. */
const readers = new Set<Reader>();
/**
 * True once the page was left (blurred, hidden or offline). One return raises several events
 * (visibility and focus): only the first one reads.
 */
let away = true;

/**
 * Reads everything mounted once: the return to the page, the pull gesture and "try again". Settles
 * when those reads do, with `failed` when one failed and `skipped` when none read anything.
 */
export async function rereadMounted(): Promise<RereadOutcome> {
  const outcomes = await Promise.all([...readers].map((reader) => reader.refreshNow()));
  if (outcomes.includes('failed')) return 'failed';
  return outcomes.includes('read') ? 'read' : 'skipped';
}

let holds = 0;

/**
 * Keeps the whole route from being read again while the returned release is not called: the page
 * has typed input or extra "load more" rows that a new read would drop.
 */
export function holdPageReread() {
  holds += 1;
  return () => {
    holds -= 1;
  };
}

export const isPageRereadHeld = () => holds > 0;

const routeReadListeners = new Set<() => void>();

/** Calls `listener` after every successful read of a route; returns the removal. */
export function onRouteRead(listener: () => void) {
  routeReadListeners.add(listener);
  return () => void routeReadListeners.delete(listener);
}

/** The outcome of a route read made outside the readers, such as the one after a command. */
export function reportRouteRead(ok: boolean) {
  if (ok) for (const listener of routeReadListeners) listener();
  for (const reader of readers) if (reader.route) reader.settle(ok);
}

const leave = () => {
  away = true;
};
const comeBack = () => {
  if (!away || !isActive()) return;
  away = false;
  void rereadMounted();
};
const onVisibility = () => (document.visibilityState === 'visible' ? comeBack() : leave());

function listen(method: 'addEventListener' | 'removeEventListener') {
  window[method]('focus', comeBack);
  window[method]('online', comeBack);
  window[method]('blur', leave);
  window[method]('offline', leave);
  document[method]('visibilitychange', onVisibility);
}

/**
 * Framework-free reader behind `useAuthoritativeRefresh`. It never reads on a timer: only when the
 * page is returned to or reconnects, and on `refreshNow`. One reader is one scope: it never runs
 * two reads at once (a request arriving mid-flight becomes at most one trailing read), reads
 * nothing while hidden or offline, does not retry a failed read, and drops the result of any read
 * that outlived `stop()`.
 */
export function createRefreshLoop({
  refresh,
  route = false,
  isFatal = isUnauthenticatedError,
  onStatus,
  onFatal
}: RefreshLoopOptions): RefreshLoop {
  let generation = 0;
  let started = false;
  let running = false;
  let trailing = false;
  let status: RefreshStatus = 'idle';
  let current = Promise.resolve<RereadOutcome>('skipped');

  const setStatus = (next: RefreshStatus) => {
    if (next === status) return;
    status = next;
    onStatus?.(next);
  };

  const run = (): Promise<RereadOutcome> => {
    if (!started || !isActive()) return Promise.resolve('skipped');
    if (running) {
      trailing = true;
      return current;
    }
    current = read();
    return current;
  };

  const read = async (): Promise<RereadOutcome> => {
    running = true;
    trailing = false;
    const mine = generation;
    const isCurrent = () => started && mine === generation;
    let fatal: unknown = null;
    let failed = false;
    let skipped = false;
    try {
      skipped = (await refresh({ isCurrent })) === SKIPPED;
    } catch (error) {
      if (isFatal(error)) fatal = error;
      failed = true;
    }
    // stop() already reset the flags: a late result of a retired scope changes nothing.
    if (!isCurrent()) return 'skipped';
    running = false;
    if (fatal !== null) {
      stop();
      setStatus('stopped');
      onFatal?.(fatal);
      return 'failed';
    }
    if (!skipped) setStatus(failed ? 'stale' : 'fresh');
    if (trailing) return run();
    if (skipped) return 'skipped';
    return failed ? 'failed' : 'read';
  };

  const reader: Reader = {
    route,
    refreshNow: run,
    settle: (ok) => setStatus(ok ? 'fresh' : 'stale')
  };

  function stop() {
    if (!started) return;
    started = false;
    generation += 1;
    running = false;
    trailing = false;
    readers.delete(reader);
    if (readers.size === 0) listen('removeEventListener');
  }

  return {
    start() {
      if (started) return;
      started = true;
      if (readers.size === 0) {
        away = true;
        listen('addEventListener');
      }
      readers.add(reader);
    },
    stop,
    refreshNow: () => void run()
  };
}
