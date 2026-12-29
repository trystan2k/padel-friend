import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, region, visit } from '../helpers';

const NOTE =
  'Court 7 on the upper terrace, behind the clubhouse and past the swimming pool: use the side gate on Harbour Lane, ring the bell twice and ask at reception for the floodlight token';

/** The note's paragraph shows all of its text, and "Group 1" is on one line. */
async function expectWhole(page: Page, matchCard: Locator, where: string) {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const line = matchCard.locator('p').filter({ hasText: NOTE });
    await expect(line).toBeVisible();
    await expect(line).toContainText('Group 1');
    const measured = await line.evaluate((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      const outside = [...range.getClientRects()].some(
        (rect) => rect.right > box.right + 1 || rect.bottom > box.bottom + 2
      );
      const group = [...element.querySelectorAll('span')].find(
        (span) => span.textContent === 'Group 1'
      );
      return {
        ellipsis: style.textOverflow === 'ellipsis',
        clamped: style.webkitLineClamp !== 'none',
        clippedX: element.scrollWidth - element.clientWidth,
        clippedY: element.scrollHeight - element.clientHeight,
        outside,
        groupLines: group?.getClientRects().length ?? 0
      };
    });
    expect(measured, `${where} at ${width}px`).toEqual({
      ellipsis: false,
      clamped: false,
      clippedX: 0,
      clippedY: 0,
      outside: false,
      groupLines: 1
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('06: the whole court note at 360 and 390px', async ({ actor, shot }) => {
  const player = await actor(account('s06-player'));
  await visit(player, '/matches/my');
  const next = card(region(player, 'Next match'), 'Rowan Court');
  await expectWhole(player, next, 'My matches');
  await shot(player, 'my-long-note');

  await visit(player, '/dashboard');
  const home = player.locator('#home-next-match article');
  await expectWhole(player, home, 'Home');
  await shot(player, 'home-long-note');
});
