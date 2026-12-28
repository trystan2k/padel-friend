import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMatchesSearch } from '../src/features/matches/matches-search';

describe('match route precedence and scope', () => {
  it('declares static paths separately from UUID detail path', () => {
    const routes = ['my', 'past'].map((name) =>
      readFileSync(`src/routes/_protected.matches.${name}.tsx`, 'utf8')
    );
    expect(routes[0]).toContain("'/_protected/matches/my'");
    expect(routes[1]).toContain("'/_protected/matches/past'");
    expect(readFileSync('src/routes/_protected.matches.$eventId.tsx', 'utf8')).toContain(
      "'/_protected/matches/$eventId'"
    );
  });
  it('does not introduce booking or payment UI', () => {
    const files = [
      'src/features/matches/MatchesPage.tsx',
      'src/features/matches/AvailableMatches.tsx',
      'src/features/matches/MatchCard.tsx',
      'src/features/matches/MatchDetailPage.tsx'
    ];
    const source = files.map((file) => readFileSync(file, 'utf8')).join('\n');
    expect(source).not.toMatch(/booking|payment action/i);
  });
  it('keeps the URL state on all three tabs', () => {
    for (const name of ['index', 'my', 'past']) {
      const source = readFileSync(`src/routes/_protected.matches.${name}.tsx`, 'utf8');
      expect(source).toContain('validateSearch: parseMatchesSearch');
      expect(source).toContain('loaderDeps: ({ search }) => search');
    }
  });
  it('reads a first visit with no filter and keeps only known values', () => {
    expect(parseMatchesSearch({})).toEqual({});
    expect(
      parseMatchesSearch({
        community: '11111111-1111-4111-8111-11111111111A',
        level: true,
        today: true,
        type: 'friendly'
      })
    ).toEqual({
      community: '11111111-1111-4111-8111-11111111111a',
      level: true,
      today: true,
      type: 'friendly'
    });
    expect(
      parseMatchesSearch({ community: 'x', level: false, today: 'yes', type: 'other', extra: 1 })
    ).toEqual({});
  });
});
