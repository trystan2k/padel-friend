/** How far the finger travels before the pull counts, and before a release reads again. */
export const PULL_SLOP_PX = 8;
export const PULL_RELEASE_PX = 72;

/** Layers that scroll or drag on their own. */
const OVERLAYS =
  '[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"], input[type="range"]';

/** True when a touch that starts on `target` belongs to something else than the page. */
function isTaken(target: EventTarget | null) {
  // An open sheet or dialog covers the page, also where the finger is on its scrim.
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
  if (!(target instanceof Element)) return false;
  if (target.closest(OVERLAYS)) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (node !== document.documentElement && node !== document.body && node.scrollTop > 0)
      return true;
  }
  return false;
}

export type PullGestureOptions = {
  /** `null` puts the indicator away without reading. */
  onPull: (state: 'pull' | 'release' | null) => void;
  onRefresh: () => void;
  /** No new pull starts while the previous one is reading. */
  isBusy: () => boolean;
};

/**
 * Pull down from the very top of the page. A sideways drag, a second finger, a scrolled container
 * or an open overlay leave the gesture to the browser. Returns the removal of the listeners.
 */
export function watchPullGesture({ onPull, onRefresh, isBusy }: PullGestureOptions) {
  let origin: { x: number; y: number } | null = null;
  let state: 'pull' | 'release' | null = null;

  const show = (next: 'pull' | 'release' | null) => {
    if (next === state) return;
    state = next;
    onPull(next);
  };
  const abandon = () => {
    origin = null;
    show(null);
  };
  const start = (event: TouchEvent) => {
    const touch = event.touches[0];
    abandon();
    if (event.touches.length !== 1 || !touch) return;
    if (isBusy() || window.scrollY > 0 || isTaken(event.target)) return;
    origin = { x: touch.clientX, y: touch.clientY };
  };
  const move = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!origin || !touch) return;
    if (event.touches.length !== 1) return abandon();
    const dx = Math.abs(touch.clientX - origin.x);
    const dy = touch.clientY - origin.y;
    if (state === null) {
      if (dx < PULL_SLOP_PX && Math.abs(dy) < PULL_SLOP_PX) {
        // iOS starts its bounce on the first downward move, before the pull is decided.
        if (dy > 0 && dy > dx && event.cancelable) event.preventDefault();
        return undefined;
      }
      // The first real movement decides: upwards or sideways is not a pull.
      if (dy <= dx) return abandon();
    }
    // Keeps iOS from bouncing the page under the indicator.
    if (dy > 0 && event.cancelable) event.preventDefault();
    if (dy < PULL_SLOP_PX) return show(null);
    return show(dy >= PULL_RELEASE_PX ? 'release' : 'pull');
  };
  const end = () => {
    const released = state === 'release';
    origin = null;
    if (!released) return show(null);
    state = null;
    return onRefresh();
  };

  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', abandon);
  return () => {
    document.removeEventListener('touchstart', start);
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', end);
    document.removeEventListener('touchcancel', abandon);
  };
}
