import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import * as stylex from '@stylexjs/stylex';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { onRouteRead, rereadMounted, type RefreshStatus } from '../lib/authoritative-refresh';
import { isOffline } from '../lib/connectivity';
import { accessibilityStyles } from './accessibility.styles';
import { refreshStatusStyles as s } from './refresh-status.styles';
import { Button } from './ui/Button/Button';
import { Notice } from './ui/Notice/Notice';
import { PullIndicator, type PullState } from './ui/PullIndicator/PullIndicator';

/** What the pull gesture shows; `done` and `held` (nothing was read) are only announced. */
export type PullPhase = PullState | 'done' | 'held' | null;

type RefreshStatusApi = {
  report: (id: string, failed: boolean) => void;
  setPull: (phase: PullPhase) => void;
  /** A header offers its place; returns the release. */
  claim: (id: string) => () => void;
  /** A page shows its own error with a retry; returns the release. */
  ownRetry: (id: string) => () => void;
  retry: () => Promise<void>;
  /** "Not refreshed" is about the page that was on screen. */
  clearHeld: () => void;
  /** Where the header's slot is, for a page notice drawn by somebody else. */
  setNoticeSlot: (slot: NoticeSlot | null) => void;
};

/** An element below the header, or at the top of a page without one. */
type NoticeSlot = { element: HTMLElement; placement: Placement };

const RefreshApi = createContext<RefreshStatusApi | null>(null);
type View = {
  failed: boolean;
  pull: PullPhase;
  slot: string | null;
  /** "Try again" is reading. */
  retrying: boolean;
  /** "Try again" read nothing: the page keeps what is typed or loaded on it. */
  held: boolean;
  noticeSlot: NoticeSlot | null;
};

const RefreshView = createContext<View>({
  failed: false,
  pull: null,
  slot: null,
  retrying: false,
  held: false,
  noticeSlot: null
});

/** Where the notice sits: under a header, or at the top of a page without one. */
type Placement = 'header' | 'flush' | 'wide' | 'top';

/** The pull indicator, the stale notice with its retry or "not refreshed". Drawn once, never announced. */
function RefreshBanner({
  placement = 'header',
  pullOnly = false
}: {
  placement?: Placement;
  pullOnly?: boolean;
}) {
  const { t } = useTranslation();
  const { failed, pull, retrying, held } = useContext(RefreshView);
  const retry = useContext(RefreshApi)?.retry;
  if (pull !== null && pull !== 'done' && pull !== 'held') {
    const indicator = <PullIndicator state={pull} label={t(`accessibility.pull.${pull}`)} />;
    return placement === 'top' ? <div {...stylex.props(s.topPill)}>{indicator}</div> : indicator;
  }
  // A pull that read nothing says so where it was made (frame e6fnr); there is nothing to retry.
  const pulledHeld = pull === 'held';
  if ((!failed && !pulledHeld) || pullOnly) return null;
  const gutter = stylex.props(
    s.gutter,
    placement === 'flush' && s.flush,
    placement === 'wide' && s.wide,
    placement === 'top' && s.top
  );
  if (!failed) {
    return (
      <div {...gutter}>
        <Notice tone="neutral">{t('accessibility.held')}</Notice>
      </div>
    );
  }
  return (
    <div {...gutter}>
      <Notice
        tone="warning"
        actionAtEnd
        action={
          <Button
            variant="secondary"
            size="sm"
            busy={retrying}
            focusableWhenDisabled
            onClick={(event) => {
              const button = event.currentTarget;
              void retry?.().then(() => {
                // A successful retry removes the button under the focus.
                requestAnimationFrame(() => {
                  if (!button.isConnected && document.activeElement === document.body)
                    document.getElementById('main-content')?.focus({ preventScroll: true });
                });
              });
            }}
          >
            {t('accessibility.retry')}
          </Button>
        }
      >
        {t(held || pulledHeld ? 'accessibility.held' : 'accessibility.stale')}
      </Notice>
    </div>
  );
}

/**
 * Where a page's header puts the refresh state, right below itself. Only the first mounted header
 * draws it; a page without one gets it at the top. `flush`: the column around it already has the
 * page's side padding.
 */
export function RefreshStatusSlot({ placement }: { placement?: Exclude<Placement, 'top'> }) {
  const api = useContext(RefreshApi);
  const { slot } = useContext(RefreshView);
  const id = useId();
  const claim = api?.claim;
  useEffect(() => claim?.(id), [claim, id]);
  return slot === id ? (
    <>
      <RefreshBanner {...(placement && { placement })} />
      <NoticeTarget placement={placement ?? 'header'} />
    </>
  ) : null;
}

/** An empty place that takes no room until a notice is put in it. */
function NoticeTarget({ placement }: { placement: Placement }) {
  const setNoticeSlot = useContext(RefreshApi)?.setNoticeSlot;
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return undefined;
      setNoticeSlot?.({ element, placement });
      return () => setNoticeSlot?.(null);
    },
    [setNoticeSlot, placement]
  );
  return <div ref={ref} {...stylex.props(s.noticeTarget)} />;
}

/** Puts a page-level notice from anywhere below the header of the page on screen. */
export function PageNotice({ children }: { children: ReactNode }) {
  const slot = useContext(RefreshView).noticeSlot;
  // Without the provider there is no header to follow.
  if (!useContext(RefreshApi)) return children;
  if (!slot) return null;
  return createPortal(
    <div
      {...stylex.props(
        s.gutter,
        slot.placement === 'flush' && s.flush,
        // Frame PHVO3: the brand header's own bottom space is the gap to the notice.
        slot.placement === 'wide' && [s.wide, s.underHeader],
        slot.placement === 'top' && s.top
      )}
    >
      {children}
    </div>,
    slot.element
  );
}

/** For an error screen with a retry of its own: the fallback notice would only repeat it. */
export function useOwnRetry(active = true) {
  const ownRetry = useContext(RefreshApi)?.ownRetry;
  const id = useId();
  useEffect(() => (active ? ownRetry?.(id) : undefined), [ownRetry, id, active]);
}

export const useClearHeld = () => useContext(RefreshApi)?.clearHeld;

/** True while the shared notice says that the page is out of date. */
export const useStaleNotice = () => useContext(RefreshView).failed;

/** One persistent live region for all mounted readers, not an announcement per read. */
export function RefreshStatusProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [failures, setFailures] = useState<ReadonlySet<string>>(() => new Set());
  const [pull, setPull] = useState<PullPhase>(null);
  const [slots, setSlots] = useState<readonly string[]>([]);
  const report = useCallback((id: string, failed: boolean) => {
    // What a pull said before must not cover this failure.
    if (failed) setPull((phase) => (phase === 'held' || phase === 'done' ? null : phase));
    setFailures((previous) => {
      if (previous.has(id) === failed) return previous;
      const next = new Set(previous);
      if (failed) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const claim = useCallback((id: string) => {
    setSlots((previous) => [...previous, id]);
    return () => setSlots((previous) => previous.filter((slot) => slot !== id));
  }, []);
  const [retries, setRetries] = useState<readonly string[]>([]);
  const ownRetry = useCallback((id: string) => {
    setRetries((previous) => [...previous, id]);
    return () => setRetries((previous) => previous.filter((owner) => owner !== id));
  }, []);
  const [retrying, setRetrying] = useState(false);
  const [held, setHeld] = useState(false);
  const clearHeld = useCallback(() => {
    setHeld(false);
    setPull((phase) => (phase === 'held' ? null : phase));
  }, []);
  // A page that was read since is no longer the one that was kept.
  useEffect(() => onRouteRead(clearHeld), [clearHeld]);
  const retry = useCallback(async () => {
    setRetrying(true);
    clearHeld();
    // Offline nothing is read, which is a failure to say again, not a held page.
    const outcome = isOffline() ? 'failed' : await rereadMounted();
    // One turn even then, so that the notice is announced again.
    await new Promise((resolve) => setTimeout(resolve, 0));
    setHeld(outcome === 'skipped');
    setRetrying(false);
  }, [clearHeld]);
  const failed = failures.size > 0;
  if (!failed && held) setHeld(false);
  const [noticeSlot, setNoticeSlot] = useState<NoticeSlot | null>(null);
  const api = useMemo(
    () => ({ report, setPull, claim, ownRetry, retry, clearHeld, setNoticeSlot }),
    [report, claim, ownRetry, retry, clearHeld]
  );
  const slot = slots[0] ?? null;
  const view = useMemo(
    () => ({ failed, pull, slot, retrying, held, noticeSlot }),
    [failed, pull, slot, retrying, held, noticeSlot]
  );
  // The pull and release hints follow the finger: only the read and its outcome are spoken.
  let announcement = failed ? t(held ? 'accessibility.held' : 'accessibility.stale') : '';
  if (pull === 'refreshing' || retrying) announcement = t('accessibility.pull.refreshing');
  else if (pull === 'held') announcement = t('accessibility.held');
  else if (pull === 'done' && !failed) announcement = t('accessibility.pull.done');
  return (
    <RefreshApi value={api}>
      <RefreshView value={view}>
        <output aria-live="polite" aria-atomic="true">
          {announcement && (
            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{announcement}</span>
          )}
        </output>
        {slot === null && (
          <>
            <RefreshBanner placement="top" pullOnly={retries.length > 0} />
            <NoticeTarget placement="top" />
          </>
        )}
        {children}
      </RefreshView>
    </RefreshApi>
  );
}

/** Instance IDs avoid collisions when multiple readers share a domain scope. */
export function useRefreshFailure(status: RefreshStatus) {
  const report = useContext(RefreshApi)?.report;
  const id = useId();
  const failed = status === 'stale';
  useEffect(() => {
    report?.(id, failed);
    return () => report?.(id, false);
  }, [report, id, failed]);
}

/** For the pull gesture: what it shows, and a stale flag of its own for a pull made offline. */
export function usePullStatus() {
  const api = useContext(RefreshApi);
  const id = useId();
  const report = api?.report;
  const setOffline = useCallback((offline: boolean) => report?.(id, offline), [report, id]);
  useEffect(() => () => setOffline(false), [setOffline]);
  return { setPull: api?.setPull, setOffline };
}
