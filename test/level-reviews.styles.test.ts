import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));

describe('level review styles', () => {
  it('uses semantic visible borders for radio tiles and evidence disclosure', () => {
    const styles = readFileSync(
      join(root, 'src/features/level-reviews/level-review-clubhouse.styles.ts'),
      'utf8'
    );
    for (const name of ['mode', 'disclosureTrigger']) {
      const block = styles.match(new RegExp(`\\n  ${name}: \\{([\\s\\S]*?)\\n  \\},`))?.[1];
      expect(block).toContain("borderWidth: 'var(--border-width-sm)'");
      expect(block).toContain("borderStyle: 'solid'");
      expect(block).toContain("borderColor: 'var(--color-line)'");
    }
  });
});
