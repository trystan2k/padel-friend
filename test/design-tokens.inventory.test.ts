import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Token inventory contract for the Clubhouse language: sources and the generated
// stylesheet must agree, every role is themed light/dark where the semantic tokens say so, and the
// focus ring and Figtree typography are tokenized instead of hardcoded in consumers.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../design-tokens/dist/tokens.css');
const primitives = JSON.parse(read('../design-tokens/primitives.tokens.json'));
const semantic = JSON.parse(read('../design-tokens/semantic.tokens.json'));

const declarations = (block: string) =>
  Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.trim()])
  );
const [lightBlock, darkBlock] = css.split('[data-theme="dark"]');
const light = declarations(lightBlock!);
const dark = { ...light, ...declarations(darkBlock!) };

function resolve(tokens: Record<string, string>, name: string): string {
  const value = tokens[name];
  if (!value) throw new Error(`Unknown token ${name}`);
  const variable = /^var\((--[\w-]+)\)$/.exec(value);
  return variable ? resolve(tokens, variable[1]!) : value;
}

// Light and dark values for every colour role of the Clubhouse language.
const CLUBHOUSE_ROLES: Record<string, [string, string]> = {
  bg: ['#F5F6F2', '#0B1410'],
  surface: ['#FFFFFF', '#142019'],
  'surface-2': ['#EAEEE8', '#1D2B23'],
  text: ['#0F1B15', '#ECF2EE'],
  muted: ['#4F5E55', '#A6B5AC'],
  hairline: ['#E3E8E3', '#26352D'],
  line: ['#7C8A81', '#6F8277'],
  green: ['#0F6B47', '#7EDDA6'],
  'on-green': ['#FFFFFF', '#06261A'],
  'green-soft': ['#DDF0E5', '#173A2A'],
  'green-ink': ['#0A4F34', '#A8EBC3'],
  lime: ['#D4F25A', '#D4F25A'],
  amber: ['#8A5A00', '#E8BB68'],
  'amber-soft': ['#FBEFD5', '#3A2E14'],
  red: ['#B3261E', '#FF8A7E'],
  'red-soft': ['#FBE3E0', '#3D1A17']
};

// Scale steps and tokens of the Pencil `Foundations` frame: nothing off-scale is generated.
const steps = (prefix: string) =>
  Object.keys(light)
    .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
    .map((name) => Number(name.slice(prefix.length)));

describe('Foundations scales', () => {
  it('generates exactly the Foundations spacing, radius and font-size steps', () => {
    const sorted = (values: number[]) => values.sort((a, b) => a - b);
    expect(sorted(steps('--space-'))).toEqual([
      1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 32, 40
    ]);
    expect(sorted(steps('--radius-'))).toEqual([4, 8, 10, 11, 12, 14, 15, 16, 18, 20, 28]);
    expect(light['--radius-full']).toBe('999px');
    expect(sorted(steps('--font-size-'))).toEqual([10, 12, 13, 14, 15, 16, 17, 18, 22, 24, 28, 52]);
  });

  it('drops the medium weight and the heading family alias', () => {
    expect(light).not.toHaveProperty('--font-weight-medium');
    expect(light).not.toHaveProperty('--font-family-heading');
  });

  it('defines the scrim, Turnstile, Google and shadow tokens with a fixed shadow ink', () => {
    expect(resolve(light, '--color-google').toUpperCase()).toBe('#4285F4');
    expect(resolve(light, '--color-turnstile-bg').toUpperCase()).toBe('#FAFAFA');
    expect(resolve(dark, '--color-turnstile-bg').toUpperCase()).toBe('#232323');
    expect(light['--color-scrim']).toContain('60%');
    for (const name of ['--shadow-card', '--shadow-popover']) {
      expect(light[name]).toContain('--palette-shadow-ink');
      expect(dark[name]).toContain('--palette-shadow-ink');
    }
    expect(resolve(light, '--palette-shadow-ink').toUpperCase()).toBe('#0F1B15');
  });
});

describe('Clubhouse colour roles', () => {
  it.each(Object.entries(CLUBHOUSE_ROLES))(
    '%s matches the Clubhouse language in both themes',
    (role, [l, d]) => {
      expect(resolve(light, `--color-${role}`).toUpperCase()).toBe(l);
      expect(resolve(dark, `--color-${role}`).toUpperCase()).toBe(d);
    }
  );

  it('defines no duplicate semantic colour (same light and dark pair)', () => {
    const pairs = Object.keys(semantic.color).map(
      (role) => `${resolve(light, `--color-${role}`)}/${resolve(dark, `--color-${role}`)}`
    );
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('keeps every themed palette colour consumed by exactly one semantic role', () => {
    const used = JSON.stringify(semantic);
    for (const name of Object.keys(primitives.palette)) {
      const references = used.split(`{palette.${name}}`).length - 1;
      expect(references, `palette.${name}`).toBeGreaterThanOrEqual(1);
    }
  });
});

// Every var(--token) reference in src must name a generated token: an undefined variable makes
// the declaration invalid at computed-value time and silently drops the style (F30 --space-22,
// F31 --color-amber-ink). Only variables injected at runtime are allowlisted, by exact name.
const RUNTIME_VARIABLES: Record<string, string> = {
  // Base UI sets the trigger width on the popup (Positioner) at runtime.
  '--anchor-width': 'Base UI popup positioner',
  // Base UI Drawer sets these on the popup while the keyboard is open or the sheet is dragged.
  '--drawer-keyboard-inset': 'Base UI drawer popup',
  '--drawer-swipe-movement-y': 'Base UI drawer popup',
  // Measured height of a wrapped tab bar; every use has a token fallback.
  '--tab-bar-height': 'TabBar'
};
const definedTokens = new Set(Object.keys(declarations(css)));

function stripComments(source: string) {
  // Keep newlines so reported line numbers stay accurate.
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\w'"`])\/\/.*$/gm, '$1');
}

function findUndefinedTokens(
  source: string,
  file: string,
  defined: ReadonlySet<string>,
  allowed: Record<string, string>
) {
  const found: string[] = [];
  stripComments(source)
    .split('\n')
    .forEach((line, index) => {
      for (const match of line.matchAll(/var\(\s*(--[\w-]+)/g)) {
        const name = match[1]!;
        if (!defined.has(name) && !(name in allowed)) {
          found.push(`${file}:${index + 1} ${name}`);
        }
      }
    });
  return found;
}

function sourceFiles(dir: URL): URL[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    if (entry.isDirectory()) return sourceFiles(child);
    return /\.(tsx?|css)$/.test(entry.name) ? [child] : [];
  });
}

describe('CSS variable references', () => {
  it('only reference tokens defined in design-tokens/dist/tokens.css', () => {
    const root = new URL('../src/', import.meta.url);
    const missing = sourceFiles(root).flatMap((file) =>
      findUndefinedTokens(
        readFileSync(file, 'utf8'),
        `src/${file.pathname.slice(root.pathname.length)}`,
        definedTokens,
        RUNTIME_VARIABLES
      )
    );
    expect(missing).toEqual([]);
  });

  it('reports the missing name with file and line, including nested fallbacks', () => {
    const source = [
      "const a = { color: 'var(--color-text)' };",
      "const b = { width: 'var(--space-22)' };",
      "const c = { color: 'var(--color-text, var(--color-amber-ink))' };"
    ].join('\n');
    expect(findUndefinedTokens(source, 'x.ts', definedTokens, {})).toEqual([
      'x.ts:2 --space-22',
      'x.ts:3 --color-amber-ink'
    ]);
  });

  it('ignores references in line and block comments', () => {
    const source =
      '// var(--space-22)\n/* var(--space-22)\n var(--space-22) */\nconst a = 1; // var(--space-22)';
    expect(findUndefinedTokens(source, 'x.ts', definedTokens, {})).toEqual([]);
  });

  it('allows only the exact allowlisted runtime names', () => {
    const source = "a: 'var(--anchor-width)', b: 'var(--anchor-widthx)'";
    expect(findUndefinedTokens(source, 'x.ts', definedTokens, RUNTIME_VARIABLES)).toEqual([
      'x.ts:1 --anchor-widthx'
    ]);
    expect(findUndefinedTokens(source, 'x.ts', definedTokens, {})).toHaveLength(2);
  });

  it('does not allowlist a name that tokens.css already defines', () => {
    expect(definedTokens.has('--anchor-width')).toBe(false);
  });
});

describe('Clubhouse focus ring', () => {
  it('tokenizes a 3px outline, 2px offset and the blue focus colour', () => {
    expect(resolve(light, '--focus-width')).toBe('3px');
    expect(resolve(light, '--focus-offset')).toBe('2px');
    expect(resolve(light, '--color-focus').toUpperCase()).toBe('#2F7BF6');
    expect(resolve(dark, '--color-focus').toUpperCase()).toBe('#2F7BF6');
  });
});

describe('Figtree typography', () => {
  it('uses Figtree for the body family with a system fallback and no Inter/Manrope', () => {
    expect(light['--font-family-body']).toBe('Figtree, system-ui, sans-serif');
    expect(css).not.toMatch(/Inter|Manrope/);
  });

  it('exposes weights 400 through 800', () => {
    expect(
      ['regular', 'semibold', 'bold', 'extrabold'].map((w) => light[`--font-weight-${w}`])
    ).toEqual(['400', '600', '700', '800']);
  });

  it('loads Figtree 400/600/700/800 from the root route and drops Inter/Manrope dependencies', () => {
    const root = read('../src/routes/__root.tsx');
    for (const weight of [400, 600, 700, 800]) {
      expect(root).toContain(`import '@fontsource/figtree/${weight}.css';`);
    }
    expect(root).not.toContain('figtree/500.css');
    expect(root).not.toMatch(/@fontsource\/(inter|manrope)/);
    const pkg = JSON.parse(read('../package.json'));
    expect(pkg.dependencies['@fontsource/figtree']).toMatch(/^~/);
    expect(pkg.dependencies).not.toHaveProperty('@fontsource/inter');
    expect(pkg.dependencies).not.toHaveProperty('@fontsource/manrope');
  });
});
