import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('community surface styles', () => {
  it('insets the overview content like the 24px head above it', () => {
    const source = readFileSync('src/features/community/community-surface.styles.ts', 'utf8');
    const content = /content: \{([\s\S]*?)\n {2}\}/.exec(source)?.[1];
    for (const edge of ['left', 'right'])
      expect(content).toContain(`'max(var(--space-24), env(safe-area-inset-${edge}))'`);
    expect(content).toContain("paddingBlockStart: 'var(--space-24)'");
  });
});
