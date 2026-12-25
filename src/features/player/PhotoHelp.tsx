import * as stylex from '@stylexjs/stylex';

type Props = {
  helpId: string;
  help: string;
  /** Non-empty while a photo is being prepared. */
  status: string;
};

/**
 * The picker's help text, replaced in place by the processing status. Both share one grid cell, so
 * nothing moves, and the live region stays mounted so screen readers announce its new text.
 */
export function PhotoHelp({ helpId, help, status }: Props) {
  return (
    <div {...stylex.props(styles.stack)}>
      <p id={helpId} {...stylex.props(styles.text, status !== '' && styles.hidden)}>
        {help}
      </p>
      <output {...stylex.props(styles.text)}>{status}</output>
    </div>
  );
}

const styles = stylex.create({
  stack: { display: 'grid' },
  text: {
    gridArea: '1 / 1',
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 'var(--font-size-13)',
    lineHeight: 'var(--font-line-height-comfortable)'
  },
  hidden: { visibility: 'hidden' }
});
