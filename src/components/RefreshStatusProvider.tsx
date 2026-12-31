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
import { useTranslation } from 'react-i18next';
import { rereadMounted, type RefreshStatus } from '../lib/authoritative-refresh';
import { accessibilityStyles } from './accessibility.styles';
import { refreshStatusStyles as s } from './refresh-status.styles';
import { Button } from './ui/Button/Button';
import { Notice } from './ui/Notice/Notice';
import { PullIndicator, type PullState } from './ui/PullIndicator/PullIndicator';

/** What the pull gesture shows; `done` is only announced. */
export type PullPhase = PullState | 'done' | null;

type RefreshStatusApi = {
  report: (id: string, failed: boolean) => void;
  setPull: (phase: PullPhase) => void;
  /** A header offers its place; returns the release. */
  claim: (id: string) => () => void;
};

const RefreshApi = createContext<RefreshStatusApi | null>(null);
const RefreshView = createContext<{ failed: boolean; pull: PullPhase; slot: string | null }>({
  failed: false,
  pull: null,
  slot: null
});

/** The pull indicator, or the stale notice with its retry. Drawn once, never announced. */
function RefreshBanner({ flush = false }: { flush?: boolean }) {
  const { t } = useTranslation();
  const { failed, pull } = useContext(RefreshView);
  if (pull !== null && pull !== 'done') {
    return <PullIndicator state={pull} label={t(`accessibility.pull.${pull}`)} />;
  }
  if (!failed) return null;
  return (
    <div {...stylex.props(s.gutter, flush && s.flush)}>
      <Notice
        tone="warning"
        actionAtEnd
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={(event) => {
              const button = event.currentTarget;
              void rereadMounted().then(() => {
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
        {t('accessibility.stale')}
      </Notice>
    </div>
  );
}

/**
 * Where a page's header puts the refresh state, right below itself. Only the first mounted header
 * draws it; a page without one gets it at the top. `flush`: the column around it already has the
 * page's side padding.
 */
export function RefreshStatusSlot({ flush }: { flush?: boolean }) {
  const api = useContext(RefreshApi);
  const { slot } = useContext(RefreshView);
  const id = useId();
  const claim = api?.claim;
  useEffect(() => claim?.(id), [claim, id]);
  return slot === id ? <RefreshBanner flush={flush} /> : null;
}

/** One persistent live region for all mounted readers, not an announcement per read. */
export function RefreshStatusProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [failures, setFailures] = useState<ReadonlySet<string>>(() => new Set());
  const [pull, setPull] = useState<PullPhase>(null);
  const [slots, setSlots] = useState<readonly string[]>([]);
  const report = useCallback((id: string, failed: boolean) => {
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
  const api = useMemo(() => ({ report, setPull, claim }), [report, claim]);
  const failed = failures.size > 0;
  const slot = slots[0] ?? null;
  const view = useMemo(() => ({ failed, pull, slot }), [failed, pull, slot]);
  // The pull and release hints follow the finger: only the read and its outcome are spoken.
  let announcement = failed ? t('accessibility.stale') : '';
  if (pull === 'refreshing') announcement = t('accessibility.pull.refreshing');
  else if (pull === 'done' && !failed) announcement = t('accessibility.pull.done');
  return (
    <RefreshApi value={api}>
      <RefreshView value={view}>
        <output aria-live="polite" aria-atomic="true">
          {announcement && (
            <span {...stylex.props(accessibilityStyles.visuallyHidden)}>{announcement}</span>
          )}
        </output>
        {slot === null && <RefreshBanner />}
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
