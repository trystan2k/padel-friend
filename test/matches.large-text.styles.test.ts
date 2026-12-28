import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../src/locales/en/translation.json';

// jsdom has no layout, so these pin the declarations that keep the screens readable with
// narrow columns or doubled text.
const read = (path: string) => readFileSync(`src/${path}`, 'utf8');
const rule = (source: string, name: string) =>
  new RegExp(`\\n  ${name}: \\{([\\s\\S]*?)\\n?  ?\\}`).exec(source)?.[1] ?? '';

describe('large text layouts', () => {
  it('wraps segments whose longest words do not fit', () => {
    const styles = read('components/ui/SegmentedControl/segmented-control.styles.ts');
    expect(rule(styles, 'track')).toContain("flexWrap: 'wrap'");
  });
  it('moves the score of a result under its text', () => {
    const styles = read('components/ui/ResultRow/result-row.styles.ts');
    expect(rule(styles, 'body')).toContain("containerType: 'inline-size'");
    expect(styles).toContain("'@container (max-width: 13em)': 'column'");
  });
  it('moves the court under the text by text size and lets the court note wrap', () => {
    const styles = read('features/matches/match-card.styles.ts');
    expect(styles).toContain("flexBasis: '10em'");
    expect(styles).toContain("'@container (max-width: 15em)': 'normal'");
    expect(styles).toContain('6.5em');
  });
  it('ellipsizes a long inviter name only', () => {
    expect(read('features/matches/match-card.styles.ts')).toMatch(
      /inviter: \{[^}]*textOverflow: 'ellipsis'/
    );
  });
  it('gives My matches the 24px head gap of Past', () => {
    expect(read('features/matches/MyMatches.tsx')).toContain('s.content, s.headGap');
    expect(read('features/matches/match-list.styles.ts')).toContain(
      "headGap: { paddingBlockStart: 'var(--space-24)' }"
    );
  });
});

describe('match copy', () => {
  it('spells cancelled one way on the Matches screens', () => {
    expect(JSON.stringify([en.matches, en.statistics.history])).not.toMatch(/:"[^"]*canceled/i);
  });
});
