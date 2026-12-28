import type { Page } from '@playwright/test';
import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, chooseCommunity, region, venues, visit } from '../helpers';

const numbered = (skip: number[] = []) =>
  Array.from({ length: 25 }, (_, index) => index + 1)
    .filter((number) => !skip.includes(number))
    .map((number) => `Cedar Court ${String(number).padStart(2, '0')}`);
const OUT = [3, 10, 22];
const TODAY = 'Cedar Today Court';
const FAR = 'Cedar Friendly Far';

const chip = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const loadMore = (page: Page) => page.getByRole('button', { name: 'Load more' });

/** The whole result, through "Load more" when there is a second page. */
async function expectList(page: Page, expected: string[]) {
  await expect(venues(page)).toHaveText(expected.slice(0, 20));
  if (expected.length > 20) {
    await loadMore(page).click();
    await expect(venues(page)).toHaveText(expected);
  }
  await expect(loadMore(page)).toHaveCount(0);
}

async function expectChecked(page: Page, checked: string[]) {
  for (const name of ['My level', 'Today', 'Competitive', 'Friendly'])
    await expect(chip(page, name)).toBeChecked({ checked: checked.includes(name) });
}

test('286/288: filters run in the database; URL, paging and empty state', async ({
  actor,
  shot
}) => {
  const member = await actor(account('s02-member'));
  await visit(member, '/matches');
  await chooseCommunity(member, 'Cedar Padel');
  await expectChecked(member, []);
  await expectList(member, [TODAY, ...numbered(), FAR]);

  await chip(member, 'My level').click();
  await expect(member).toHaveURL(/[?&]level=true/);
  await expectList(member, [TODAY, ...numbered(OUT)]);
  await shot(member, 'available-my-level');
  await chip(member, 'My level').click();

  await chip(member, 'Today').click();
  await expect(member).toHaveURL(/[?&]today=true/);
  await expectList(member, [TODAY]);
  await chip(member, 'Today').click();

  await chip(member, 'Competitive').click();
  await expect(member).toHaveURL(/[?&]type=competitive/);
  await expectList(member, numbered());
  await chip(member, 'Friendly').click();
  await expect(member).toHaveURL(/[?&]type=friendly/);
  await expectChecked(member, ['Friendly']);
  await expectList(member, [TODAY, FAR]);
  await chip(member, 'Competitive').click();
  await expectChecked(member, ['Competitive']);

  await chip(member, 'My level').click();
  await expectList(member, numbered(OUT));
  await chip(member, 'Friendly').click();
  await expectList(member, [TODAY]);
  await chip(member, 'Today').click();
  await expectChecked(member, ['My level', 'Today', 'Friendly']);
  // The list is the same as before this chip, so wait for its own read to finish.
  await expect(member).toHaveURL(/[?&]today=true/);
  await expect(member.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expectList(member, [TODAY]);

  // Reload and back keep the choice.
  await member.reload();
  await waitForHydratedPage(member);
  await expectChecked(member, ['My level', 'Today', 'Friendly']);
  await expectList(member, [TODAY]);
  await card(member, TODAY).getByRole('link', { name: TODAY }).click();
  await expect(member).toHaveURL(/\/matches\/[0-9a-f-]{36}/);
  await member.goBack();
  await expectChecked(member, ['My level', 'Today', 'Friendly']);
  await expectList(member, [TODAY]);

  // A choice with no result.
  await chip(member, 'Competitive').click();
  await expectChecked(member, ['My level', 'Today', 'Competitive']);
  await expect(
    member.getByRole('heading', { name: 'No matches fit these filters' })
  ).toBeVisible();
  await expect(venues(member)).toHaveCount(0);
  await expect(member.getByRole('main')).toContainText(
    'Nothing at your level, 3.5. Clear the filters to see every day, or set up your own match.'
  );
  // Suggestions stay inside the level: 01 and 02, not the out-of-range 03.
  const suggestions = region(member, 'Next at your level').getByRole('link');
  await expect(suggestions).toHaveCount(2);
  await expect(suggestions.nth(0)).toContainText('Cedar Court 01');
  await expect(suggestions.nth(1)).toContainText('Cedar Court 02');
  await shot(member, 'empty-filtered');

  await member.getByRole('button', { name: 'Clear filters' }).click();
  await expectChecked(member, []);
  await expect(venues(member)).toHaveText([TODAY, ...numbered()].slice(0, 20));
  await expect(member.getByRole('heading', { level: 2, name: /^Today, / })).toBeFocused();
  await expect(member).toHaveURL(/\/matches\?community=[0-9a-f-]{36}$/);
});
