import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';

// League standings structure and design-token probes shared by the League journeys. Exact structural
// checks only: no Pencil raster comparison lives here.
type Box = {
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

/** Bounding box in document coordinates, so scroll position never matters. */
export async function docBox(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const { x, y, right, bottom, width, height } = element.getBoundingClientRect();
    return {
      x,
      y: y + window.scrollY,
      right,
      bottom: bottom + window.scrollY,
      width,
      height
    };
  });
}

/** No horizontal scroll and every visible control stays inside the viewport. */
export async function assertNoOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
    clipped: [
      ...document.querySelectorAll<HTMLElement>(
        'main a, main button, main input, main select, main textarea, main summary'
      )
    ]
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => ({
        name: element.textContent?.trim() || element.id,
        rect: element.getBoundingClientRect()
      }))
      .filter(
        ({ rect }) => rect.width > 0 && (rect.left < -1 || rect.right > window.innerWidth + 1)
      )
      .map(({ name }) => name)
  }));
  expect(metrics.scroll, `${label} horizontal overflow`).toBeLessThanOrEqual(metrics.inner);
  expect(metrics.clipped, `${label} controls outside viewport`).toEqual([]);
}

type Theme = 'light' | 'dark';

const tokenSource = readFileSync(
  new URL('../design-tokens/dist/tokens.css', import.meta.url),
  'utf8'
);

/** `--palette-<name>[-dark]` hex value from the built design tokens, as the computed `rgb(...)` string. */
function paletteRgb(name: string, theme: Theme): string {
  const key = theme === 'dark' ? `${name}-dark` : name;
  const hex = new RegExp(`--palette-${key}:\\s*#([0-9a-fA-F]{6})`).exec(tokenSource)?.[1];
  if (!hex) throw new Error(`Design token --palette-${key} not found`);
  const [red, green, blue] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  return `rgb(${red}, ${green}, ${blue})`;
}

/**
 * Style expectations for one production element. `tokens` maps a CSS property to the design-token
 * expression it must resolve to (checked against the live theme through a computed-style probe, so
 * a hardcoded value or a wrong token fails). `palette` maps a color property to a palette entry of
 * `design-tokens/dist/tokens.css` for the active theme (catches a broken theme cascade). `literals`
 * pins a few concrete values that mirror the Pencil frame's visual character.
 */
export type StyleCheck = {
  name: string;
  locator: Locator;
  tokens?: Record<string, string>;
  palette?: Record<string, string>;
  literals?: Record<string, string>;
};

/**
 * Visual (style) coverage for content the screenshot compare masks: Pencil frames carry different
 * content than production, so the masked regions are certified by exact geometry probes plus these
 * token/style assertions instead of by content pixels.
 */
export async function assertDesignSystemStyles(
  page: Page,
  theme: Theme,
  checks: StyleCheck[],
  label: string
) {
  expect(
    await page.evaluate(() => document.documentElement.dataset.theme),
    `${label} renders the ${theme} theme`
  ).toBe(theme);
  for (const check of checks) {
    const tokens = check.tokens ?? {};
    const palette = check.palette ?? {};
    const resolved = await check.locator.evaluate(
      (element, { tokenMap, props }) => {
        const probe = document.createElement('span');
        document.body.append(probe);
        const computed = getComputedStyle(element);
        const result: Record<string, { actual: string; expected: string }> = {};
        for (const [property, expression] of Object.entries(tokenMap)) {
          probe.style.setProperty(property, expression);
          result[property] = {
            actual: computed.getPropertyValue(property),
            expected: getComputedStyle(probe).getPropertyValue(property)
          };
          probe.style.removeProperty(property);
        }
        probe.remove();
        const actual: Record<string, string> = {};
        for (const property of props) actual[property] = computed.getPropertyValue(property);
        return { result, actual };
      },
      {
        tokenMap: tokens,
        props: [...Object.keys(palette), ...Object.keys(check.literals ?? {})]
      }
    );
    for (const [property, { actual, expected }] of Object.entries(resolved.result)) {
      expect.soft(expected, `${label} ${check.name} token for ${property} resolves`).not.toBe('');
      expect
        .soft(actual, `${label} ${check.name} ${property} resolves to ${tokens[property]}`)
        .toBe(expected);
    }
    for (const [property, name] of Object.entries(palette))
      expect
        .soft(
          resolved.actual[property],
          `${label} ${check.name} ${property} is palette ${name} (${theme})`
        )
        .toBe(paletteRgb(name, theme));
    for (const [property, value] of Object.entries(check.literals ?? {}))
      expect.soft(resolved.actual[property], `${label} ${check.name} ${property}`).toBe(value);
  }
}
