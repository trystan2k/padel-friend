import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses the existing border-width token for the account-switch warning', () => {
  const styles = readFileSync('src/components/ui/control.styles.ts', 'utf8');
  expect(styles).toContain("borderWidth: 'var(--border-width-md)'");
  const tokens = JSON.parse(readFileSync('design-tokens/primitives.tokens.json', 'utf8'));
  expect(tokens['border-width'].sm).toBeDefined();
});
