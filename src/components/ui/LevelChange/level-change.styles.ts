import * as stylex from '@stylexjs/stylex';

const track = 'var(--space-6)';
const marker = 'var(--space-12)';
const current = 'var(--space-16)';

// Frame kRqAz: a Card with the two levels, a change pill and a 16px-high ruler.
export const styles = stylex.create({
  summary: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-12)'
  },
  levels: { display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', minWidth: 0 },
  label: {
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    overflowWrap: 'anywhere'
  },
  values: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 'var(--space-8)',
    fontWeight: 'var(--font-weight-extrabold)',
    lineHeight: 'var(--font-line-height-snug)'
  },
  previous: { color: 'var(--color-muted)', fontSize: 'var(--font-size-22)' },
  updated: { fontSize: 'var(--font-size-28)' },
  arrow: {
    width: 'var(--space-18)',
    height: 'var(--space-18)',
    color: 'var(--color-muted)'
  },
  ruler: { position: 'relative', height: current },
  track: {
    position: 'absolute',
    insetInline: 0,
    top: 'calc((var(--space-16) - var(--space-6)) / 2)',
    height: track,
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-surface-2)'
  },
  bar: (start: number, width: number) => ({
    position: 'absolute',
    top: 'calc((var(--space-16) - var(--space-6)) / 2)',
    height: track,
    insetInlineStart: `${start}%`,
    width: `${width}%`,
    backgroundColor: 'var(--color-green)'
  }),
  at: (percent: number) => ({
    position: 'absolute',
    top: '50%',
    insetInlineStart: `${percent}%`,
    transform: 'translate(-50%, -50%)',
    borderRadius: 'var(--radius-full)'
  }),
  previousMarker: {
    boxSizing: 'border-box',
    width: marker,
    height: marker,
    borderWidth: 'var(--border-width-lg)',
    borderStyle: 'solid',
    borderColor: 'var(--color-line)',
    backgroundColor: 'var(--color-surface)'
  },
  updatedMarker: { width: current, height: current, backgroundColor: 'var(--color-green)' },
  bounds: {
    display: 'flex',
    justifyContent: 'space-between',
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    fontWeight: 'var(--font-weight-semibold)',
    lineHeight: 'var(--font-line-height-comfortable)'
  }
});
