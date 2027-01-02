import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Structural probes for the shared primitives against the Clubhouse frames: Button B3Uqv, text
// input Ilxwe, text link QFH5u, card RMese. Style source is read as text, so the contract is the
// token usage rather than a rendered pixel value.
const read = (name: string) => readFileSync(`src/components/ui/${name}`, 'utf8');
const control = read('control.styles.ts');
const button = read('Button/button.styles.ts');
const field = read('TextField/text-field.styles.ts');
const link = read('TextLink/text-link.styles.ts');
const card = read('Card/card.styles.ts');
const badge = read('StatusBadge/status-badge.styles.ts');

// The one lime pair the shared primitives may hold: Status pill a1dSRh, highlight tone. Both tokens
// are the same in both themes.
const HIGHLIGHT_TONE =
  "highlight: { backgroundColor: 'var(--color-lime)', color: 'var(--color-green-deep)' },";
const readWithoutHighlight = (name: string) => read(name).replace(HIGHLIGHT_TONE, '');

const CONSUMES_CONTROL = [
  'Button/button-appearance.tsx',
  'TextField/TextField.tsx',
  'TextLink/TextLink.tsx'
];
const stylesFor = [
  'Button/button.styles.ts',
  'TextField/text-field.styles.ts',
  'TextLink/text-link.styles.ts',
  'StatusBadge/status-badge.styles.ts',
  'Card/card.styles.ts',
  'Divider/divider.styles.ts',
  'AccountPrompt/account-prompt.styles.ts',
  'control.styles.ts'
];

describe('control sizing and focus', () => {
  it('sets the 52px control minimum from tokens', () => {
    expect(control).toContain("minHeight: 'calc(var(--space-40) + var(--space-12))'");
  });

  it('uses the unified focus tokens and no hand-rolled green outline', () => {
    expect(control).toContain("outline: 'var(--focus-width) solid var(--color-focus)'");
    expect(control).toContain("outlineOffset: 'var(--focus-offset)'");
    for (const file of [button, field, link]) {
      expect(file).not.toContain('focus-visible');
      expect(file).not.toMatch(/outline(Offset)?:/);
    }
  });

  it.each(CONSUMES_CONTROL)('%s composes the shared focus ring', (name) => {
    expect(read(name)).toContain('controlStyles.focusRing');
  });

  it('ends a clipped placeholder or value with an ellipsis', () => {
    expect(field).toMatch(/input: \{[^}]*textOverflow: 'ellipsis'/);
  });

  it('keeps the top bar back target at 48px', () => {
    const topBar = read('TopBar/top-bar.styles.ts');
    expect(topBar).toContain("const target = 'calc(var(--space-40) + var(--space-8))'");
    expect(topBar).toMatch(/back: \{[^}]*width: target,\s*height: target/);
  });

  it('keeps links at the 44px touch-target floor', () => {
    expect(link).toContain("minHeight: 'calc(var(--space-40) + var(--space-4))'");
  });

  it.each([
    [
      'Chip/chip.styles.ts',
      /chip: \{[^}]*minHeight: 'calc\(var\(--space-40\) \+ var\(--space-4\)\)'/
    ],
    [
      'IconButton/icon-button.styles.ts',
      /const md = 'calc\(var\(--space-40\) \+ var\(--space-8\)\)';[\s\S]*md: \{ width: md, height: md \}/
    ],
    [
      'IconButton/icon-button.styles.ts',
      /const sm = 'calc\(var\(--space-40\) \+ var\(--space-4\)\)';[\s\S]*sm: \{ width: sm, height: sm \}/
    ],
    [
      'ListRow/list-row.styles.ts',
      /minHeight: 'calc\(var\(--space-40\) \+ var\(--space-20\) \+ var\(--space-8\)\)'/
    ],
    [
      'ListRow/list-row.styles.ts',
      /compact: \{[^}]*minHeight: 'calc\(var\(--space-40\) \+ var\(--space-24\)\)'/
    ],
    [
      'OptionCard/option-card.styles.ts',
      /card: \{[\s\S]*?minHeight: 'calc\(var\(--space-40\) \+ var\(--space-4\)\)'/
    ],
    [
      'CommunitySwitcher/community-switcher.styles.ts',
      /const target = 'calc\(var\(--space-40\) \+ var\(--space-4\)\)';[\s\S]*trigger: \{[\s\S]*?minHeight: target/
    ]
  ])('%s keeps a touch target of at least 44px', (name, floor) => {
    expect(read(name)).toMatch(floor);
  });
});

describe('typography', () => {
  it('uses 15px labels and links, 16px button labels and input values', () => {
    // The field shares the label style of `FieldLabel`.
    expect(read('TextField/TextField.tsx')).toContain('fieldLabelStyles.label');
    expect(read('FieldLabel/field-label.styles.ts')).toMatch(/label: \{[^}]*font-size-15/s);
    expect(link).toContain("fontSize: 'var(--font-size-15)'");
    expect(button).toContain("fontSize: 'var(--font-size-16)'");
    expect(field).toMatch(/input: \{[^}]*font-size-16/s);
  });

  it('renders chips at 13px with no CSS casing transform or tracking', () => {
    expect(badge).toContain("fontSize: 'var(--font-size-13)'");
    for (const name of stylesFor) {
      expect(read(name)).not.toMatch(/textTransform|letter-spacing/);
    }
  });
});

describe('semantic colour', () => {
  it('puts primary button text on the on-green token', () => {
    expect(button).toContain("default: 'var(--color-on-green)'");
    expect(button).not.toContain("color: 'var(--color-bg)'");
  });

  it('uses green-ink on soft-green chips', () => {
    expect(badge).toContain("color: 'var(--color-green-ink)'");
  });

  it('never places the theme text token on lime', () => {
    expect(badge).toContain(HIGHLIGHT_TONE);
    for (const name of stylesFor) {
      expect(readWithoutHighlight(name)).not.toContain('--color-lime');
    }
  });

  it('keeps the legacy hero tokens out of the shared primitives', () => {
    for (const name of stylesFor) {
      expect(readWithoutHighlight(name)).not.toMatch(/--color-(green-deep|on-hero|hero-)/);
    }
  });

  it('draws the card with the hairline border and 20px radius', () => {
    expect(card).toContain("borderColor: 'var(--color-hairline)'");
    expect(card).toContain("borderRadius: 'var(--radius-20)'");
  });
});

describe('invalid and destructive states', () => {
  it('flags invalid fields with the red token', () => {
    expect(control).toContain("fieldInvalid: { borderColor: 'var(--color-red)' }");
    expect(read('TextField/TextField.tsx')).toContain('invalid && controlStyles.fieldInvalid');
  });

  it('outlines the destructive button in red', () => {
    expect(button).toMatch(/destructive: \{[^}]*--color-red/s);
  });

  it('fills the confirming destructive button with red', () => {
    expect(button).toMatch(/destructiveSolid: \{\s*backgroundColor: 'var\(--color-red\)'/);
  });
});

describe('component geometry from the design', () => {
  it('wraps the community name to two lines instead of truncating it', () => {
    const switcher = read('CommunitySwitcher/community-switcher.styles.ts');
    expect(switcher).toContain('WebkitLineClamp: 2');
    expect(switcher).not.toMatch(/nowrap|textOverflow/);
  });

  it('draws the text field leading icon at 16px with an 8px gap', () => {
    expect(field).toMatch(
      /leadingIcon: \{[^}]*width: 'var\(--space-16\)',\s*height: 'var\(--space-16\)'/
    );
    expect(field).toContain("inputAfterIcon: { paddingInlineStart: 'var(--space-8)' }");
  });
});

describe('200% text (a 195px viewport)', () => {
  it.each([
    ['NotificationRow/notification-row.styles.ts', /titleLine: \{[^}]*flexWrap: 'wrap'/],
    ['NotificationRow/notification-row.styles.ts', /row: \{[^}]*flexWrap: 'wrap'/],
    ['SwitchRow/switch-row.styles.ts', /row: \{[^}]*flexWrap: 'wrap'/],
    ['SectionHeader/section-header.styles.ts', /row: \{[^}]*flexWrap: 'wrap'/],
    ['TopBar/top-bar.styles.ts', /minWidth: \{ default: actionSlot, \[NARROW\]: 0 \}/],
    ['Scoreboard/scoreboard.styles.ts', /tableRow: \{[^}]*\[NARROW\]: 'flex'/]
  ])('%s gives way instead of clipping', (name, rule) => {
    expect(read(name)).toMatch(rule);
  });

  // The global box model is border-box, so the 8px gap is part of the 36px.
  it('keeps the 36px pitch of the scoreboard set columns', () => {
    const scoreboard = read('Scoreboard/scoreboard.styles.ts');
    expect(scoreboard).toContain("const pitch = 'calc(var(--space-24) + var(--space-12))'");
    expect(scoreboard).not.toContain('content-box');
  });
});

describe('mark all read while offline', () => {
  // It stays focusable, so `:disabled` never matches it.
  it('looks disabled through the ARIA state', () => {
    const center = readFileSync('src/features/notifications/notification-center.styles.ts', 'utf8');
    expect(center).toMatch(/markAll: \{[^}]*'\[aria-disabled="true"\]': \{ cursor: 'not-allowed'/);
  });
});

describe('picked result group', () => {
  it('rings it clear of its content', () => {
    const styles = readFileSync('src/features/matches/match-result.styles.ts', 'utf8');
    expect(styles).toMatch(
      /groupTarget: \{[^}]*outlineOffset: \{[^}]*':focus-visible': 'var\(--space-8\)'/
    );
  });
});
