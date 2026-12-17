import { expect, type Locator, type Page } from '@playwright/test';

// Geometry, target, contrast and motion probes shared by the result-correction and League-history
// journeys. Exact structural checks only: no Pencil raster comparison lives here.
export const frameViewport = { width: 390, height: 844 };

export type Box = {
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export async function box(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const { x, y, right, bottom, width, height } = element.getBoundingClientRect();
    return { x, y: y + window.scrollY, right, bottom: bottom + window.scrollY, width, height };
  });
}

/** Document-order stacking: each box ends before the next begins (small subpixel tolerance). */
export function assertStacked(boxes: Record<string, Box>) {
  const entries = Object.entries(boxes);
  for (let index = 1; index < entries.length; index++)
    expect
      .soft(entries[index]![1].y, `${entries[index]![0]} follows ${entries[index - 1]![0]}`)
      .toBeGreaterThanOrEqual(entries[index - 1]![1].bottom - 2);
}

/** No horizontal scroll and nothing painted outside the viewport width (long translated text). */
export async function assertNoOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth - window.innerWidth,
    // Content inside a scroll container that itself fits the viewport is reachable, not overflow.
    outside: [...document.querySelectorAll('main *')]
      .filter((element) => {
        if (element.getBoundingClientRect().right <= window.innerWidth + 1) return false;
        for (let node = element.parentElement; node; node = node.parentElement) {
          const scrolls = ['auto', 'scroll'].includes(getComputedStyle(node).overflowX);
          if (scrolls && node.getBoundingClientRect().right <= window.innerWidth + 1) return false;
        }
        return true;
      })
      .map((element) => element.tagName + ':' + (element.textContent ?? '').slice(0, 30))
  }));
  expect.soft(overflow.scroll, `${label} horizontal scroll`).toBeLessThanOrEqual(0);
  expect.soft(overflow.outside, `${label} elements beyond viewport`).toEqual([]);
}

/** Every visible interactive control inside the root meets the 44px target on both axes. */
export async function assertTargets(root: Locator, label: string) {
  const targets = await root
    .locator('a, button, summary, [role=radio], input:not([type=hidden]), textarea, select')
    .evaluateAll((nodes) =>
      nodes
        .map((node) => {
          const target = node.closest('label') ?? node;
          const rect = target.getBoundingClientRect();
          return {
            name: (node.textContent ?? '').trim().slice(0, 40),
            w: rect.width,
            h: rect.height
          };
        })
        .filter((item) => item.w > 0 && item.h > 0)
    );
  expect(targets.length, `${label} has controls`).toBeGreaterThan(0);
  for (const item of targets) {
    expect.soft(item.h, `${label} ${item.name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(item.w, `${label} ${item.name} width`).toBeGreaterThanOrEqual(44);
  }
}

/** WCAG AA text contrast of every visible text element against its effective background. */
export async function assertContrast(root: Locator, label: string) {
  const failures = await root.evaluate((container) => {
    const parse = (value: string) => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1]!
        .split(/[ ,/]+/)
        .filter(Boolean)
        .map(Number);
      return { r: parts[0]!, g: parts[1]!, b: parts[2]!, a: parts[3] ?? 1 };
    };
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
      const channel = (value: number) => {
        const unit = value / 255;
        return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const background = (element: Element) => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color && color.a > 0.99) return color;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const bad: string[] = [];
    for (const element of container.querySelectorAll('*')) {
      const own = [...element.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim()
      );
      const style = getComputedStyle(element);
      if (!own || style.visibility === 'hidden' || element.getBoundingClientRect().width === 0)
        continue;
      const color = parse(style.color);
      if (!color) continue;
      const fg = luminance(color);
      const bg = luminance(background(element));
      const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      const size = Number.parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5))
        bad.push(`${(element.textContent ?? '').trim().slice(0, 30)} ${ratio.toFixed(2)}`);
    }
    return bad;
  });
  expect.soft(failures, `${label} AA contrast`).toEqual([]);
}

/** Reduced motion: no running animation and no transition longer than a frame inside the root. */
export async function assertReducedMotion(page: Page, root: Locator, label: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const moving = await root.evaluate((container) =>
    [container, ...container.querySelectorAll('*')]
      .filter((element) => {
        const style = getComputedStyle(element);
        const seconds = (value: string) =>
          Math.max(...value.split(',').map((part) => Number.parseFloat(part) || 0));
        return (
          (style.animationName !== 'none' && seconds(style.animationDuration) > 0.01) ||
          seconds(style.transitionDuration) > 0.01
        );
      })
      .map((element) => element.tagName)
  );
  expect.soft(moving, `${label} honours reduced motion`).toEqual([]);
}

export function assertNear(actual: number, expected: number, label: string, tolerance = 0.75) {
  expect
    .soft(Math.abs(actual - expected), `${label}: ${actual} vs ${expected}`)
    .toBeLessThanOrEqual(tolerance);
}

/** Column structure of a data table: header and first body row share the same ordered columns. */
export async function assertColumnStructure(table: Locator, label: string, minColumns = 4) {
  const geometry = await table.evaluate((element) => {
    const edges = (node: Element) => {
      const { x, right } = node.getBoundingClientRect();
      return { x, right };
    };
    const firstRow = element.querySelector('tbody tr');
    return {
      table: edges(element),
      header: [...element.querySelectorAll('thead th')].map(edges),
      cells: firstRow ? [...firstRow.children].map(edges) : []
    };
  });
  expect
    .soft(geometry.header.length, `${label} has the ranking columns`)
    .toBeGreaterThanOrEqual(minColumns);
  expect
    .soft(geometry.cells.length, `${label} body row matches header columns`)
    .toBe(geometry.header.length);
  for (const [index, head] of geometry.header.entries()) {
    const cell = geometry.cells[index];
    if (!cell) continue;
    assertNear(cell.x, head.x, `${label} column ${index + 1} left edge`, 1);
    assertNear(cell.right, head.right, `${label} column ${index + 1} right edge`, 1);
    if (index)
      expect
        .soft(head.x, `${label} column ${index + 1} follows column ${index}`)
        .toBeGreaterThanOrEqual(geometry.header[index - 1]!.right - 1);
  }
}

/** Tag and normalized text of each direct child, in DOM order (renderer-independent composition). */
export async function childSummary(locator: Locator) {
  return locator.evaluate(
    (element) =>
      [...element.children].map((child) => ({
        tag: child.tagName,
        text: (child instanceof HTMLElement ? child.innerText : (child.textContent ?? ''))
          .replace(/\s+/g, ' ')
          .trim()
      })),
    undefined,
    { timeout: 5000 }
  );
}

/** Content box (inside border and padding) of an element in document coordinates. */
export async function innerBox(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const left = Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.paddingLeft);
    const right = Number.parseFloat(style.borderRightWidth) + Number.parseFloat(style.paddingRight);
    const top = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.paddingTop);
    const bottom =
      Number.parseFloat(style.borderBottomWidth) + Number.parseFloat(style.paddingBottom);
    return {
      x: rect.x + left,
      y: rect.y + top + window.scrollY,
      right: rect.right - right,
      bottom: rect.bottom - bottom + window.scrollY,
      width: rect.width - left - right,
      height: rect.height - top - bottom
    };
  });
}
