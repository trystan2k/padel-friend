import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, button, h1, link, main, text, visit } from '../helpers';

test('04: find, join, request', async ({ actor, shot }) => {
  const player = await actor(account('s04-player'));
  await visit(player, '/community/find');
  await expect(h1(player)).toHaveText('Find a community');
  const search = player.getByRole('searchbox', { name: 'Search community' });
  const chip = (name: string) => player.getByRole('radio', { name, exact: true });
  const cards = main(player).getByRole('heading', { level: 3 });
  const card = (page: Page, name: string) =>
    page.getByRole('group', { name, exact: true });
  const invitation = player
    .getByRole('list', { name: 'Your invitations' })
    .getByRole('link', { name: 'Norte Guest Club', exact: true });

  // The invitation comes before the public communities.
  await expect(invitation).toHaveAccessibleDescription(/^Marina invited you\s+Invited$/);
  await expect(
    player.getByRole('heading', { level: 2, name: 'Public communities' })
  ).toBeVisible();
  expect((await invitation.boundingBox())!.y).toBeLessThan(
    (await cards.first().boundingBox())!.y
  );

  // A page of twenty, then the rest.
  await search.fill('Puerto Norte');
  await expect(player).toHaveURL(/[?&]q=Puerto/);
  await expect(cards).toHaveCount(20);
  await button(player, 'Load more').click();
  await expect(cards).toHaveCount(27);
  await expect(button(player, 'Load more')).toHaveCount(0);
  const names = await cards.allInnerTexts();
  expect(new Set(names).size).toBe(27);
  for (const absent of ['Norte Hidden Club', 'Norte Archived Club', 'Norte Former Club', 'Norte Guest Club'])
    expect(names).not.toContain(absent);

  // Not even by their exact name.
  for (const absent of ['Norte Hidden Club', 'Norte Archived Club', 'Norte Former Club']) {
    await search.fill(absent);
    await expect(text(player, `No “${absent}” here`)).toBeVisible();
    await expect(cards).toHaveCount(0);
  }

  // The filter and the search survive a reload.
  await search.fill('Norte');
  await expect(card(player, 'Norte Members Club')).toBeVisible();
  await chip('By request').click();
  await expect(cards).toHaveText(['Norte Members Club']);
  await chip('Join right away').click();
  await expect(card(player, 'Norte Open Club')).toBeVisible();
  await expect(card(player, 'Norte Members Club')).toHaveCount(0);
  await expect(player).toHaveURL(/q=Norte/);
  await expect(player).toHaveURL(/join=instant/);
  await player.reload();
  await expect(search).toHaveValue('Norte');
  await expect(chip('Join right away')).toBeChecked();
  await expect(card(player, 'Norte Open Club')).toBeVisible();
  await expect(card(player, 'Norte Members Club')).toHaveCount(0);
  await chip('All').click();
  await expect(card(player, 'Norte Members Club')).toBeVisible();
  await expect(invitation).toBeVisible();
  await shot(player, 'Qstxv-find');

  // Join, then ask.
  const open = card(player, 'Norte Open Club');
  const members = card(player, 'Norte Members Club');
  await expect(open).toContainText('Puerto Norte · 3 members');
  await expect(members).toContainText('Puerto Norte · 2 members');
  const before = await cards.allInnerTexts();
  await button(player, 'Join Norte Open Club').click();
  await expect(open).toContainText('Joined');
  await expect(open).toContainText('Puerto Norte · 4 members');
  await expect(cards).toHaveText(before);
  await button(player, 'Request to join Norte Members Club').click();
  await expect(members).toContainText('Requested');
  await expect(members).toContainText('Puerto Norte · 2 members');
  await expect(text(player, "You're in. You can switch back at any time.")).toBeVisible();
  await expect(cards).toHaveText(before);
  await shot(player, 'kmr4Y-joined-requested');

  await link(player, 'Go to Norte Open Club').click();
  await expect(player).toHaveURL(/\/community\/[0-9a-f-]{36}$/);
  await expect(h1(player)).toHaveAttribute('aria-label', 'Norte Open Club');
});
