import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sentenceCase = (copy: string) => copy === copy.charAt(0).toUpperCase() + copy.slice(1);

describe('league Clubhouse implementation', () => {
  it('builds the Leagues tab under the shared Community head', () => {
    const source = readFileSync(
      new URL('../src/features/leagues/LeagueListPage.tsx', import.meta.url),
      'utf8'
    );
    expect(source).toContain("from './league-index.styles'");
    expect(source).toContain('<CommunityHead');
    expect(source).not.toContain('<TopBar');
    expect(source).not.toContain('styles.itemLink');
  });

  it.each(['en', 'pt-BR', 'es'])('keeps frame-mapped league copy sentence-case in %s', (locale) => {
    const copy = JSON.parse(
      readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
    ).leagues;
    for (const value of [
      copy.form.title,
      copy.form.submit,
      copy.form.endModeLegend,
      copy.form.mode.manual,
      copy.form.conflict.title,
      copy.history.correctionBanner,
      copy.former.title,
      copy.detail.close,
      copy.detail.closeConfirm.confirm,
      copy.detail.closeConfirm.cancel
    ]) {
      expect(sentenceCase(value)).toBe(true);
      expect(value).not.toBe(value.toUpperCase());
    }
    expect(copy.form.conflict.body).toContain('{{name}}');
    expect(copy.form.conflict.review).toContain('{{name}}');
  });
});
