/**
 * `idle` before the first outcome, `fresh` after a successful read, `stale` after a failed one,
 * `stopped` after an authentication failure.
 */
export type RefreshStatus = 'idle' | 'fresh' | 'stale' | 'stopped';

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

type Reader = { refreshNow: () => void; settle: (ok: boolean) => void; route: boolean };

/** Every started reader: what is on screen. */
const readers = new Set<Reader>();
/**
 * True once the page was left (blurred, hidden or offline). One return raises several events
 * (visibility and focus): only the first one reads.
 */
let away = true;

/** Reads everything mounted once: the return to the page, and any "try again" control. */
export function rereadMounted() {
  for (const reader of readers) reader.refreshNow();
}

/** The outcome of a route read made outside the readers, such as the one after a command. */
export function reportRouteRead(ok: boolean) {
  for (const reader of readers) if (reader.route) reader.settle(ok);
}

const leave = () => {
  away = true;
};
const comeBack = () => {
  if (!away || !isActive()) return;
  away = false;
  rereadMounted();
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

  const setStatus = (next: RefreshStatus) => {
    if (next === status) return;
    status = next;
    onStatus?.(next);
  };

  const run = async () => {
    if (!started || !isActive()) return;
    if (running) {
      trailing = true;
      return;
    }
    running = true;
    trailing = false;
    const mine = generation;
    const isCurrent = () => started && mine === generation;
    let fatal: unknown = null;
    let failed = false;
    try {
      await refresh({ isCurrent });
    } catch (error) {
      if (isFatal(error)) fatal = error;
      failed = true;
    }
    // stop() already reset the flags: a late result of a retired scope changes nothing.
    if (!isCurrent()) return;
    running = false;
    if (fatal !== null) {
      stop();
      setStatus('stopped');
      onFatal?.(fatal);
      return;
    }
    setStatus(failed ? 'stale' : 'fresh');
    if (trailing) void run();
  };

  const reader: Reader = {
    route,
    refreshNow: () => void run(),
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
    refreshNow: reader.refreshNow
  };
}
