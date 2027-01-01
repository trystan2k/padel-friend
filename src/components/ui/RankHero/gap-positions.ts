/**
 * Where each value sits between the lowest and the highest one, from 0 to 1. Equal values have no
 * scale, so they are spread evenly in the order given.
 */
export function gapPositions(values: readonly number[]): number[] {
  const lowest = Math.min(...values);
  const range = Math.max(...values) - lowest;
  return values.map((value, index) => {
    if (range > 0) return (value - lowest) / range;
    return values.length > 1 ? index / (values.length - 1) : 0.5;
  });
}

// Frame LF907: the end stops are centred 30px inside the line, and no two centres come closer than
// the width of a stop, 52px.
const INSET = 'calc(var(--space-24) + var(--space-6))';
const MIN_DISTANCE = 'calc(var(--space-40) + var(--space-12))';

/**
 * CSS position of each stop's centre along the line. The ends stay at the ends; a stop between them
 * is held at least one stop width from both, whatever the width of the line.
 */
export function stopCenters(positions: readonly number[]): string[] {
  return positions.map((position, index) => {
    const center = `calc(${INSET} + (100% - 2 * ${INSET}) * ${Number(position.toFixed(4))})`;
    if (index === 0 || index === positions.length - 1) return center;
    return `clamp(calc(${INSET} + ${MIN_DISTANCE}), ${center}, calc(100% - ${INSET} - ${MIN_DISTANCE}))`;
  });
}
