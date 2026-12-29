import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  copy,
  matchPath,
  overflow,
  RAW_KEY,
  region,
  visit
} from '../helpers';

// Chromium enlarges text through `text-size-adjust` only when it emulates a phone.
test.use({ isMobile: true, hasTouch: true });

const GROUPS = 'Polideportivo Universitario de la Almudena Norte';
const QUEUE = 'Complexo Desportivo Municipal das Laranjeiras';
const ENLARGE =
  'html, body, * { -webkit-text-size-adjust: 200% !important; text-size-adjust: 200% !important; }';

/** Doubles the text of the loaded page, proving that it really doubled. */
async function enlarge(page: Page) {
  const heading = page.getByRole('main').getByRole('heading').first();
  const size = () =>
    heading.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects()[0]!.height;
    });
  const before = await size();
  await page.addStyleTag({ content: ENLARGE });
  await expect.poll(size, { message: 'text did not double' }).toBeGreaterThan(before * 1.8);
}

/** Texts of the group row that are cut off or leave the row. */
const rowFaults = (page: Page) =>
  region(page, 'Also playing')
    .getByRole('link', { name: /^Group 1/ })
    .evaluate((row) => {
      const box = row.getBoundingClientRect();
      return [...row.querySelectorAll('span[id]')]
        .filter((span) => !span.id.endsWith('-seats'))
        .flatMap((span) => {
          const rect = span.getBoundingClientRect();
          const cut = span.scrollWidth > span.clientWidth + 1 && span.clientWidth > 0;
          const out = rect.left < box.left - 1 || rect.right > box.right + 1;
          // Narrower than this, words break letter by letter.
          const narrow = rect.width < 100;
          return cut || out || narrow
            ? [`${span.textContent}: ${JSON.stringify({ cut, out, width: rect.width })}`]
            : [];
        });
    });

/** Tabs through the page; returns the focused controls that the sticky bar covers. */
async function coveredByBar(page: Page) {
  const covered: string[] = [];
  const seen = new Set<string>();
  await page.evaluate(() => window.scrollTo(0, 0));
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press('Tab');
    const state = await page.evaluate(() => {
      const element = document.activeElement;
      const bar = document.querySelector('[data-match-action-bar]');
      if (!element || element === document.body || !bar) return null;
      if (bar.contains(element) || !element.closest('main')) return { key: '', fault: '' };
      const rect = element.getBoundingClientRect();
      const top = bar.getBoundingClientRect().top;
      const name = element.getAttribute('aria-label') ?? element.textContent ?? element.tagName;
      return {
        key: `${name}@${Math.round(rect.top + window.scrollY)}`,
        fault: rect.bottom > top + 1 ? `${name}: ${Math.round(rect.bottom - top)}px under` : ''
      };
    });
    if (state?.fault) covered.push(state.fault);
    if (state?.key) seen.add(state.key);
  }
  return { covered: [...new Set(covered)], focused: seen.size };
}

test('10: three languages, large text, keyboard and offline', async ({
  actor,
  shot,
  allowBrowserError
}) => {
  allowBrowserError(/net::ERR_INTERNET_DISCONNECTED/);
  const organizer = await actor(account('s10-organizer'));
  const groups = await matchPath(organizer, GROUPS);
  const queue = await matchPath(organizer, QUEUE);

  for (const [locale, name] of [
    ['es', 's10-es'],
    ['pt-BR', 's10-pt']
  ] as const) {
    const t = copy(locale);
    const page = await actor(account(name), { locale });
    for (const [label, path, expected] of [
      ['detail-groups', groups, t.matches.detail.alsoPlaying],
      ['players-groups', `${groups}/players`, t.matches.players.title],
      ['detail-queue', queue, t.matchRegistration.roster.reserveTitle],
      ['players-queue', `${queue}/players`, t.matchRegistration.roster.reserveTitle]
    ] as const) {
      await visit(page, path);
      const main = page.getByRole('main');
      await expect(main).toContainText(expected);
      await expect(main).not.toContainText(RAW_KEY);
      await expect(main).not.toContainText('{{');
      expect(await overflow(page), `${locale} ${label}: sideways overflow`).toBeLessThanOrEqual(0);
      await shot(page, `${label}-${locale}`);
    }
  }

  const en = await actor(account('s10-en'));
  await visit(en, groups);
  await enlarge(en);
  expect(await overflow(en), 'detail at 200%: sideways overflow').toBeLessThanOrEqual(0);
  expect(await rowFaults(en), 'group row at 200%').toEqual([]);
  const detail = await coveredByBar(en);
  expect(detail.focused, 'controls reached by keyboard').toBeGreaterThan(2);
  expect.soft(detail.covered, 'detail: focused controls under the sticky bar').toEqual([]);
  await region(en, 'Also playing').scrollIntoViewIfNeeded();
  await shot(en, 'large-text-detail');

  await visit(en, `${groups}/players`);
  await enlarge(en);
  expect(await overflow(en), 'Players at 200%: sideways overflow').toBeLessThanOrEqual(0);
  await expect(en.getByRole('main')).toContainText('Guillermina Etxebarria Vasconcelos');
  await shot(en, 'large-text-players');

  await visit(en, groups);
  const join = actionBar(en).getByRole('button', { name: 'Join match', exact: true });
  await expect(join).toBeEnabled();
  await en.context().setOffline(true);
  await expect(en.getByText('You are offline. Reconnect to continue.')).toBeVisible();
  await expect(join).toBeDisabled();
  await shot(en, 'offline');
  await join.click({ force: true });
  await en.context().setOffline(false);
  await visit(en, groups);
  await expect(join).toBeEnabled();
});
