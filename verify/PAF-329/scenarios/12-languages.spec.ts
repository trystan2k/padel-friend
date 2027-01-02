import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, copy, h1, link, visit, type Locale } from '../helpers';

const NAME = 'Asociacion Deportiva de Padel Santa Engracia';
const LEAGUE = 'Torneio de Outono das Laranjeiras';
const FINISHED = 'Liga de Primavera del Polideportivo';
const RAW_KEY = /\b(communitySurface|leagues|home|player|appShell)\.[a-zA-Z_]+/;

/** No raw key, no sideways scroll, 44px targets, and no word broken over two lines. */
async function sound(page: Page, where: string) {
  const main = page.getByRole('main');
  await expect(main).not.toContainText(RAW_KEY);
  await expect(main).not.toContainText(/\{\{|\bnull\b|undefined/);
  await page.evaluate(() => document.fonts.ready);
  const found = await page.evaluate(() => {
    const root = document.querySelector('main')!;
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const small = [...root.querySelectorAll<HTMLElement>('a[href], button, [role="radio"], input, textarea')]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        // Visually hidden native controls sit behind their drawn label.
        return box.width > 1 && box.height > 1;
      })
      .map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return width < 43.5 || height < 43.5
          ? `${(element.innerText || element.getAttribute('aria-label') || element.tagName).trim()}: ${Math.round(width)}x${Math.round(height)}`
          : '';
      })
      .filter(Boolean);
    const broken: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent ?? '';
      if ((node.parentElement?.getBoundingClientRect().width ?? 0) <= 1) continue;
      for (const word of value.matchAll(/\p{L}{4,}/gu)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (tops.size > 1) broken.push(word[0]);
      }
    }
    return { overflow, small, broken };
  });
  expect.soft(found.overflow, `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  expect.soft(found.small, `${where}: targets under 44px`).toEqual([]);
  expect.soft(found.broken, `${where}: words broken over lines`).toEqual([]);
}

async function check(page: Page, shot: (p: Page, n: string) => Promise<void>, name: string) {
  await sound(page, `${name} at 390`);
  await shot(page, name);
  await page.setViewportSize({ width: 320, height: 844 });
  await sound(page, `${name} at 320`);
  await page.screenshot({ path: test.info().outputPath(`${name}-320.png`), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
}

async function tour(page: Page, locale: Locale, shot: (p: Page, n: string) => Promise<void>) {
  const t = copy(locale);
  const tag = locale === 'es' ? 'es' : 'pt';
  await visit(page, '/community');
  await expect(h1(page)).toContainText(NAME);
  const tabs = page.getByRole('navigation', { name: t.communitySurface.navigation });
  const leaguesHref = await tabs
    .getByRole('link', { name: t.communitySurface.leagues, exact: true })
    .getAttribute('href');
  const base = leaguesHref!.replace(/\/leagues$/, '');

  await visit(page, `${base}/ranking`);
  await expect(page.getByRole('list', { name: t.communitySurface.ranking.members })).toBeVisible();
  // Singular and plural match counts.
  const main = page.getByRole('main');
  const one = t.communitySurface.ranking.matches_one.replace('{{count}}', '1');
  await expect(main.getByText(new RegExp(`(^|\\s)${one}( ·|$)`)).first()).toBeVisible();
  await expect(
    main.getByText(new RegExp(t.communitySurface.ranking.matches_other.replace('{{count}}', '3'))).first()
  ).toBeVisible();
  await check(page, shot, `ranking-${tag}`);
  await visit(page, `${base}/ranking?by=league`);
  await expect(link(page, t.communitySurface.ranking.league.standings)).toBeVisible();
  await check(page, shot, `ranking-league-${tag}`);

  await visit(page, `${base}/leagues`);
  await expect(page.getByRole('heading', { level: 2, name: LEAGUE })).toBeVisible();
  const ordinal = locale === 'es' ? /Has quedado \d+\.?º|\d+\.?º/ : /\d+º/;
  await expect(main).toContainText(ordinal);
  await check(page, shot, `leagues-${tag}`);
  const active = await link(page, t.leagues.list.openStandings).getAttribute('href');
  const finished = await page.getByRole('link', { name: FINISHED, exact: true }).getAttribute('href');

  await visit(page, `${base}/leagues/create`);
  await expect(h1(page)).toHaveText(t.leagues.form.title);
  await page.getByRole('button', { name: t.leagues.form.submit, exact: true }).click();
  await expect(page.getByText(t.leagues.form.errors.nameRequired)).toBeVisible();
  await check(page, shot, `create-${tag}`);

  await visit(page, active!);
  await expect(h1(page)).toBeVisible();
  await check(page, shot, `league-${tag}`);
  await visit(page, finished!);
  await expect(h1(page)).toBeVisible();
  await check(page, shot, `final-${tag}`);
}

test('12: es and pt-BR, long names, 320px', async ({ actor, shot }) => {
  await tour(await actor(account('s12-es'), { locale: 'es' }), 'es', shot);
  await tour(await actor(account('s12-pt'), { locale: 'pt-BR' }), 'pt-BR', shot);
});
