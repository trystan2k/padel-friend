import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('result styles', () => {
  it('uses semantic tokens instead of primitive palette tokens', () => {
    const styles = readFileSync('src/features/matches/match-result.styles.ts', 'utf8');
    for (const token of ['line', 'muted']) {
      expect(styles).toContain(`var(--color-${token})`);
    }
    expect(styles).not.toContain('--palette-');
  });
});

// Spacing the frames give and jsdom cannot measure.
describe('result spacing and wrapping', () => {
  const block = (file: string, key: string) =>
    new RegExp(`\\n  ${key}: \\{[\\s\\S]*?\\n  \\}`).exec(readFileSync(file, 'utf8'))?.[0] ?? '';

  it.each([
    ['sheet content', 'src/components/ui/BottomSheet/bottom-sheet.styles.ts', 'content', '20'],
    ['disputed card', 'src/features/matches/match-result.styles.ts', 'compactLifecycle', '12']
  ])('spaces the %s by its token', (_name, file, key, space) => {
    expect(block(file, key)).toContain(`gap: 'var(--space-${space})'`);
  });

  it('moves the names under the avatars rather than breaking them', () => {
    expect(block('src/components/ui/Scoreboard/scoreboard.styles.ts', 'names')).toContain(
      "flexBasis: 'max-content'"
    );
  });
});
