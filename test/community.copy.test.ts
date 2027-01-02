import { describe, expect, it } from 'vitest';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';

describe('community copy', () => {
  it('uses one Spanish word for the ranking', () => {
    const blocks = [es.communitySwitcher, es.communityEntry, es.communityFind];
    expect(JSON.stringify(blocks)).not.toMatch(/ranking(?!s?\b")/iu);
  });

  it('words each pill once', () => {
    for (const copy of [es, ptBR])
      expect(copy.communitySwitcher.requestedPill).toBe(copy.communityFind.requested);
  });

  // "Você entrou" wraps in the card's pill at 320px.
  it('keeps the Portuguese joined pill to one word', () => {
    expect(ptBR.communityFind.joined).toBe('Entrou');
  });
});
