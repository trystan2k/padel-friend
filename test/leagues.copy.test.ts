import { describe, expect, it } from 'vitest';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';

describe('League copy', () => {
  // "Competitive" is a match type; only ranked Matches count for a League.
  it.each([
    ['es', es, /clasificatori/, /competitiv|puntuable/],
    ['pt-BR', ptBR, /ranquead/, /competitiv/]
  ] as const)('calls the matches that count ranked in %s', (_locale, copy, ranked, wrong) => {
    for (const text of [
      copy.leagues.page.noResultsBody,
      copy.leagues.page.notStartedBody,
      copy.leagues.standings.empty.closedBody
    ]) {
      expect(text).toMatch(ranked);
      expect(text).not.toMatch(wrong);
    }
  });

  it.each([
    ['en', en],
    ['es', es],
    ['pt-BR', ptBR]
  ] as const)('keeps no unused standings failure copy in %s', (_locale, copy) => {
    expect(copy.leagues.standings).not.toHaveProperty('unavailable');
    expect(copy.leagues.standings).not.toHaveProperty('retry');
  });
});
