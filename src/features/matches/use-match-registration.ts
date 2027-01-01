import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { decideMatchRegistration, submitMatchRegistration } from './match-registration.functions';
import type { MatchRegistrationErrorCode, MyMatchRegistration } from './match-registration-model';
import type { MatchRegistrationDecision } from './match-registration.validators';
import { useRouteRefresh } from '../../lib/use-route-refresh';
import { refreshRoute } from '../../lib/refresh-route';
import { onRouteRead } from '../../lib/authoritative-refresh';
import { useUpdateGuard } from '../pwa/update-guard';

// PAF-5.5 mutation controller for the registration surface.
//
// It owns pending/error/offline/retry state, local double-submit protection
// (which still trusts the DB constraints: every conflict re-reads authoritative
// state), router invalidation after success or conflict, stale-feedback clearing
// when the event changes, the shared authoritative refresh and the cutoff-boundary read.
// It deliberately does not do optimistic Playing assignment, WebSocket subscriptions or
// global caching: convergence is the authorized re-read in use-authoritative-refresh.

/** Result feedback surfaced after the caller's own submit action. */
export type MatchRegistrationFeedback =
  | { kind: 'accepted' }
  | { kind: 'pending' }
  | { kind: 'error'; code: MatchRegistrationErrorCode }
  | { kind: 'offline' };

/** Result feedback surfaced after a creator decision. */
export type MatchRequestQueueFeedback =
  | { kind: 'approved'; replayed: boolean }
  | { kind: 'rejected'; replayed: boolean }
  | { kind: 'error'; code: MatchRegistrationErrorCode }
  | { kind: 'offline' };

// A conflict means the client's view is stale; refreshing authoritative counts
// is mandatory. A generic failure leaves the view untouched for an explicit retry.
const CONFLICT_CODES: ReadonlySet<MatchRegistrationErrorCode> = new Set([
  'started',
  'cancelled',
  'result_protected',
  'forbidden',
  'duplicate',
  'pending_duplicate',
  'full',
  'closed',
  'already_resolved',
  'not_found',
  'requester_ineligible',
  'invite_only'
]);

// Largest delay a browser timer accepts; anything above it overflows the 32-bit
// timer range and fires immediately, so the cutoff deadline is polled in
// segments of at most this length.
const MAX_TIMER_DELAY = 2 ** 31 - 1;

function isOnlineNow() {
  return typeof navigator === 'undefined' || navigator.onLine;
}

function useConnectivity() {
  const [online, setOnline] = useState(true);
  const onlineRef = useRef(true);
  useEffect(() => {
    const update = () => {
      const value = isOnlineNow();
      onlineRef.current = value;
      setOnline(value);
    };
    queueMicrotask(update);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return { online, onlineRef };
}

// Shared invalidation adapter. The router reference is refreshed in an effect so
// the stable callback always targets the live router without re-subscribing.
function useInvalidate() {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  return useCallback(async () => {
    try {
      await refreshRoute(routerRef.current);
    } catch {
      // The failed read flags the page stale.
    }
  }, []);
}

// Cutoff-boundary refresh: an open screen revalidates with the server exactly at the cutoff so the
// closed state is never decided by a stale client clock.
// PAF-5 review F22: a delay beyond 2^31−1 ms (~24.8 days) overflows browser timers and fires
// immediately, which would close an event that is still far in the future. The deadline is
// therefore polled in bounded segments, and the cutoff is only reported reached after the real
// deadline is checked against the clock.
// With `asOf`, "now" is the server's time of that read plus the time passed here since, so a
// device clock that is wrong closes nothing early.
function useCutoffRefresh(
  cutoffAt: string | null,
  refreshNow: () => void,
  onReached?: () => void,
  asOf?: string
) {
  useEffect(() => {
    const target = cutoffAt ? Date.parse(cutoffAt) : Number.NaN;
    if (!Number.isFinite(target)) return undefined;

    const seed = asOf ? Date.parse(asOf) : Number.NaN;
    const readAt = performance.now();
    const now = () => (Number.isFinite(seed) ? seed + (performance.now() - readAt) : Date.now());
    const initialRemaining = target - now();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const check = () => {
      const remaining = target - now();
      if (remaining <= 0) {
        onReached?.();
        if (initialRemaining > 0) refreshNow();
        return;
      }
      timer = setTimeout(check, Math.min(remaining, MAX_TIMER_DELAY));
    };

    check();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [cutoffAt, refreshNow, onReached, asOf]);
}

export function useMatchRegistration({
  eventId,
  initialRegistration,
  cutoffAt = null,
  asOf
}: {
  eventId: string;
  initialRegistration: MyMatchRegistration;
  cutoffAt?: string | null;
  /** The server's time of the latest read, which the closing time is counted from. */
  asOf?: string | undefined;
}) {
  const invalidate = useInvalidate();
  const { online, onlineRef } = useConnectivity();
  const [state, setState] = useState({
    eventId,
    source: initialRegistration,
    registration: initialRegistration
  });
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    eventId: string;
    value: MatchRegistrationFeedback;
  } | null>(null);
  const [cutoff, setCutoff] = useState({ eventId, reached: false });
  useUpdateGuard(
    pending ||
      (feedback?.eventId === eventId &&
        feedback.value.kind === 'error' &&
        feedback.value.code === 'unavailable')
  );
  const pendingRef = useRef(false);
  const lastAction = useRef<{ eventId: string; run: () => void } | null>(null);
  const mounted = useRef(true);

  // Adopt the loader's fresh registration (after invalidation) or a different
  // event, without an effect round-trip that would flash stale content.
  if (state.eventId !== eventId || state.source !== initialRegistration) {
    setState({ eventId, source: initialRegistration, registration: initialRegistration });
  }
  if (cutoff.eventId !== eventId) setCutoff({ eventId, reached: false });
  const registration = state.registration;
  const currentFeedback = feedback && feedback.eventId === eventId ? feedback.value : null;
  const cutoffReached = cutoff.reached;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Shared authoritative refresh: on return to the page or reconnect, so roster, groups,
  // invitations and Reserve promotion show without a manual reload.
  const { refreshNow } = useRouteRefresh({ scope: `registration:${eventId}` });

  const markCutoff = useCallback(
    () =>
      setCutoff((current) => (current.eventId === eventId ? { eventId, reached: true } : current)),
    [eventId]
  );
  useCutoffRefresh(cutoffAt, refreshNow, markCutoff, asOf);

  const submitAction = useCallback(async () => {
    if (pendingRef.current) return;
    if (!onlineRef.current || !isOnlineNow()) {
      setFeedback({ eventId, value: { kind: 'offline' } });
      return;
    }
    pendingRef.current = true;
    setPending(true);
    try {
      const result = await submitMatchRegistration({ data: { event_id: eventId } });
      if (!mounted.current) return;
      if (result.status === 'accepted') setFeedback({ eventId, value: { kind: 'accepted' } });
      else if (result.status === 'pending') setFeedback({ eventId, value: { kind: 'pending' } });
      else setFeedback({ eventId, value: { kind: 'error', code: result.code } });
      if (
        result.status !== 'error' ||
        result.code === 'unavailable' ||
        CONFLICT_CODES.has(result.code)
      )
        await invalidate();
    } catch {
      if (mounted.current) setFeedback({ eventId, value: { kind: 'error', code: 'unavailable' } });
      // No answer: the command may have been stored.
      await invalidate();
    } finally {
      pendingRef.current = false;
      if (mounted.current) setPending(false);
    }
  }, [eventId, invalidate, onlineRef]);

  const submit = useCallback(() => {
    lastAction.current = { eventId, run: () => void submitAction() };
    void submitAction();
  }, [eventId, submitAction]);

  const retry = useCallback(() => {
    const last = lastAction.current;
    if (last && last.eventId === eventId) last.run();
  }, [eventId]);

  const clearFeedback = useCallback(() => setFeedback(null), []);

  return {
    registration,
    pending,
    online,
    feedback: currentFeedback,
    cutoffReached,
    submit,
    retry,
    clearFeedback
  };
}

// Matches with an answer that may or may not be saved. Kept outside the component, so leaving the
// page does not lift the block; only a successful read does. Written from client events alone.
const unconfirmedAnswers = new Set<string>();
onRouteRead(() => unconfirmedAnswers.clear());

export function useMatchRequestQueue({
  eventId,
  cutoffAt = null,
  asOf
}: {
  eventId: string;
  /** Read again when registration closes. */
  cutoffAt?: string | null;
  /** The server's time of the latest read, which the closing time is counted from. */
  asOf?: string;
}) {
  const invalidate = useInvalidate();
  const { online, onlineRef } = useConnectivity();
  const [pending, setPending] = useState(false);
  const [decidingAttemptId, setDecidingAttemptId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    eventId: string;
    value: MatchRequestQueueFeedback;
  } | null>(null);
  useUpdateGuard(
    pending ||
      (feedback?.eventId === eventId &&
        feedback.value.kind === 'error' &&
        feedback.value.code === 'unavailable')
  );
  const pendingRef = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // New requests, and answers given elsewhere, show on return to the page.
  const { refreshNow } = useRouteRefresh({ scope: `requests:${eventId}` });
  // Closed from this moment even if the read fails: no request may keep looking answerable.
  const [cutoffReached, setCutoffReached] = useState(false);
  const markCutoff = useCallback(() => setCutoffReached(true), []);
  useCutoffRefresh(cutoffAt, refreshNow, markCutoff, asOf);

  // Answering waits for a read that succeeds. A failed one shows the shared notice with its retry.
  const [unconfirmed, setUnconfirmed] = useState(() => unconfirmedAnswers.has(eventId));
  useEffect(() => onRouteRead(() => setUnconfirmed(false)), []);
  useEffect(() => {
    if (unconfirmedAnswers.has(eventId)) refreshNow();
  }, [eventId, refreshNow]);
  const markUnconfirmed = useCallback(() => {
    unconfirmedAnswers.add(eventId);
    setUnconfirmed(true);
  }, [eventId]);

  const decide = useCallback(
    async (attemptId: string, decision: MatchRegistrationDecision) => {
      if (pendingRef.current || unconfirmedAnswers.has(eventId)) return null;
      if (!onlineRef.current || !isOnlineNow()) {
        setFeedback({ eventId, value: { kind: 'offline' } });
        return null;
      }
      pendingRef.current = true;
      setPending(true);
      setDecidingAttemptId(attemptId);
      try {
        const result = await decideMatchRegistration({
          data: { event_id: eventId, attempt_id: attemptId, decision }
        });
        if (!mounted.current) return null;
        if (result.status === 'approved')
          setFeedback({ eventId, value: { kind: 'approved', replayed: result.replayed } });
        else if (result.status === 'rejected')
          setFeedback({ eventId, value: { kind: 'rejected', replayed: result.replayed } });
        else setFeedback({ eventId, value: { kind: 'error', code: result.code } });
        // Before the read, which lifts it when it succeeds.
        if (result.status === 'error' && result.code === 'unavailable') markUnconfirmed();
        if (
          result.status !== 'error' ||
          result.code === 'unavailable' ||
          CONFLICT_CODES.has(result.code)
        )
          await invalidate();
        return result;
      } catch {
        if (mounted.current)
          setFeedback({ eventId, value: { kind: 'error', code: 'unavailable' } });
        markUnconfirmed();
        await invalidate();
        return { status: 'error', code: 'unavailable' } as const;
      } finally {
        pendingRef.current = false;
        if (mounted.current) {
          setPending(false);
          setDecidingAttemptId(null);
        }
      }
    },
    [eventId, invalidate, markUnconfirmed, onlineRef]
  );

  const clearFeedback = useCallback(() => setFeedback(null), []);

  return {
    pending,
    decidingAttemptId,
    online,
    unconfirmed,
    cutoffReached,
    feedback: feedback && feedback.eventId === eventId ? feedback.value : null,
    decide,
    clearFeedback
  };
}
