import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sentenceCase = (copy: string) => copy === copy.charAt(0).toUpperCase() + copy.slice(1);

describe('result status copy', () => {
  it.each(['en', 'pt-BR', 'es'])('keeps result status copy sentence-case in %s', (locale) => {
    const copy = JSON.parse(
      readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
    ).matches.results;
    for (const value of [
      copy.pending,
      copy.autoConfirmIn,
      copy.confirmation.manual,
      copy.confirmation.auto
    ])
      expect(sentenceCase(value)).toBe(true);
    for (const value of [copy.pending, copy.autoConfirmIn])
      expect(value).not.toBe(value.toUpperCase());
  });
});
