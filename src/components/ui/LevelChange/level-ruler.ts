const MIN = 0;
const MAX = 7;
const STEP = 0.5;

const toCents = (level: number) => Math.round(Math.min(MAX, Math.max(MIN, level)) * 100);

/**
 * The ruler around a level change: the lower level rounded down and the higher one up to the next
 * half, at least a half wide, within 0–7. `from` and `to` are percentages of the track.
 */
export function levelRuler(before: number, after: number) {
  const [a, b] = [toCents(before), toCents(after)];
  const step = STEP * 100;
  let start = Math.floor(Math.min(a, b) / step) * step;
  let end = Math.ceil(Math.max(a, b) / step) * step;
  if (end === start) {
    if (end < MAX * 100) end += step;
    else start -= step;
  }
  const position = (value: number) => ((value - start) / (end - start)) * 100;
  return { start: start / 100, end: end / 100, from: position(a), to: position(b) };
}
