import * as stylex from '@stylexjs/stylex';

// 80px: wide enough for a long first name. The end stops stay centred where the frame has them,
// so their names reach into the card padding.
const stopWidth = 'calc(var(--space-40) * 2)';

// Frame LF907, gap line: the sentence above the stretch to close, then the stops on a 2px line.
export const styles = stylex.create({
  gap: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  // 60% of the card, centred on the stretch and held inside it.
  gapLabel: (middle: string) => ({
    width: '60%',
    marginInlineStart: `clamp(0%, calc(${middle} - 30%), 40%)`,
    paddingBlockStart: 'var(--space-8)',
    color: 'var(--color-lime)',
    fontSize: 'var(--font-size-14)',
    fontWeight: 'var(--font-weight-bold)',
    lineHeight: 'var(--font-line-height-comfortable)',
    textAlign: 'center'
  }),
  // Every stop shares one grid cell, so the tallest sets the height of the track.
  track: { position: 'relative', display: 'grid', gridTemplateColumns: '100%' },
  line: {
    position: 'absolute',
    insetInline: 0,
    insetBlockStart: 'calc(var(--space-16) + var(--space-1))',
    height: 'var(--space-2)',
    backgroundColor: 'var(--color-hero-muted)'
  },
  stretch: (start: string, end: string) => ({
    position: 'absolute',
    insetInlineStart: start,
    insetInlineEnd: `calc(100% - ${end})`,
    insetBlockStart: 'var(--space-16)',
    height: 'var(--space-4)',
    borderRadius: 'var(--radius-full)',
    backgroundColor: 'var(--color-lime)'
  }),
  stop: (center: string) => ({
    position: 'relative',
    gridArea: '1 / 1',
    justifySelf: 'start',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 'var(--space-4)',
    width: stopWidth,
    marginInlineStart: `calc(${center} - var(--space-40))`,
    textAlign: 'center'
  }),
  stopText: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    maxWidth: '100%',
    fontSize: 'var(--font-size-13)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  stopName: {
    maxWidth: '100%',
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2,
    overflow: 'hidden',
    // Two lines of whole words; a word too long for the stop ends in an ellipsis. The hero card
    // allows a break anywhere, so the name has to refuse it. The full name is in the summary.
    overflowWrap: 'normal',
    textOverflow: 'ellipsis',
    fontWeight: 'var(--font-weight-bold)'
  },
  stopValue: {
    maxWidth: '100%',
    color: 'var(--color-hero-copy)',
    fontWeight: 'var(--font-weight-semibold)'
  }
});
