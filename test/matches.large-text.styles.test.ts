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
  it('moves the court under the text by text size', () => {
    const styles = read('features/matches/match-card.styles.ts');
    expect(styles).toContain("flexBasis: '10em'");
  });
  // Browser text scaling doubles the text without changing `em`, so neither column may rely on it.
  it('never breaks a seat label inside a word or lets the clock reach the court', () => {
    const styles = read('features/matches/match-card.styles.ts');
    expect(rule(styles, 'places')).toContain("width: 'min-content'");
    expect(rule(styles, 'places')).toContain("overflowWrap: 'normal'");
    expect(rule(styles, 'text')).toContain("minWidth: 'min-content'");
  });
  it('moves a section link under the title before breaking a word of the title', () => {
    const title = rule(read('components/ui/SectionHeader/section-header.styles.ts'), 'title');
    expect(title).not.toContain('minWidth');
    expect(title).toContain("maxWidth: '100%'");
    expect(title).toContain("overflowWrap: 'break-word'");
  });
  it('wraps a group row instead of squeezing or cutting its names', () => {
    const styles = read('features/matches/group-row.styles.ts');
    expect(rule(styles, 'row')).toContain("flexWrap: 'wrap'");
    expect(rule(styles, 'text')).toContain("flex: '1 1 8em'");
    expect(styles).not.toMatch(/nowrap|ellipsis/);
  });
  it('wraps the claimed place on the court', () => {
    const styles = read('components/ui/CourtLineup/court-lineup.styles.ts');
    expect(rule(styles, 'claimName')).toContain("whiteSpace: 'normal'");
  });
  it('insets the share feedback only outside the action bar', () => {
    const styles = read('features/matches/match-detail-shell.styles.ts');
    expect(rule(styles, 'shareStatus')).not.toContain('padding');
    expect(styles).toContain('shareOutside: {');
    expect(styles).toContain("paddingBlockEnd: 'var(--space-8)'");
  });
  it('stacks Decline and Approve when a column gets too narrow for a word', () => {
    const styles = read('features/matches/match-registration.styles.ts');
    expect(rule(styles, 'actionsPair')).toContain(
      "gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 7em), 1fr))'"
    );
  });
  it('keeps a linked request heading clear of the edge it scrolls to', () => {
    const styles = read('features/matches/match-registration.styles.ts');
    expect(styles).toContain("linkedTitle: { scrollMarginBlockStart: 'var(--space-16)' }");
  });
  it('never cuts the court note on a match card or on Home', () => {
    const card = read('features/matches/match-card.styles.ts');
    expect(rule(card, 'details')).toContain('fontSize');
    expect(rule(card, 'details')).not.toMatch(/nowrap|ellipsis/);
    expect(card).not.toMatch(/\b(where|courtNote):/);
    const home = read('features/home/next-match-card.styles.ts');
    expect(rule(home, 'details')).toContain('fontSize');
    expect(rule(home, 'details')).not.toMatch(/nowrap|ellipsis/);
    expect(home).not.toContain('courtNotes:');
  });
  it('wraps tabs that do not fit and clears the real height of the bar', () => {
    const styles = read('components/ui/TabBar/tab-bar.styles.ts');
    expect(rule(styles, 'item')).toContain("minWidth: 'max-content'");
    expect(rule(styles, 'list')).toContain("flexWrap: 'wrap'");
    expect(rule(styles, 'bar')).not.toContain('overflow');
    expect(rule(styles, 'tab')).toContain("minWidth: 'calc(var(--space-40) + var(--space-4))'");
    expect(rule(styles, 'clearance')).toContain('minHeight: tabBar.height');
    expect(rule(styles, 'clearance')).not.toMatch(/\bheight:/);
    expect(read('components/ui/TabBar/tab-bar.stylex.ts')).toContain(
      "'var(--tab-bar-height, calc("
    );
    expect(styles).toContain('`calc(${tabBar.height} + var(--space-12))`');
    expect(read('features/pwa/pwa.styles.ts')).toContain(
      '`calc(${tabBar.height} + var(--space-16))`'
    );
  });
  it('lets the unread badge grow with its count', () => {
    const badge = rule(read('components/ui/IconButton/icon-button.styles.ts'), 'badge');
    expect(badge).toContain("minHeight: 'var(--space-20)'");
    expect(badge).not.toMatch(/\bheight:/);
    expect(badge).toContain("borderRadius: 'var(--radius-full)'");
    expect(badge).toContain("insetInlineEnd: 'calc(-1 * var(--space-4))'");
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
