import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, community, h1, link, main, text, visit } from '../helpers';

async function sections(page: Page, finished: string) {
  await expect(page.getByRole('heading', { level: 2, name: 'Summit Autumn' })).toBeVisible();
  await expect(text(page, 'of 4 players')).toBeVisible();
  // The bar, read as a sentence.
  await expect(main(page)).toContainText(/Season from .+ to .+\. \d+ weeks left\./);

  const next = page.getByRole('list', { name: 'Up next' });
  await expect(next.getByRole('link', { name: 'Summit Winter' })).toContainText(/^Summit Winter/);
  await expect(next.getByRole('listitem').filter({ hasText: 'Summit Extra' })).toContainText(
    'Waiting: this community already has an active league.'
  );
  const done = page.getByRole('list', { name: 'Finished' });
  await expect(done.getByRole('listitem').filter({ hasText: 'Summit Spring' })).toContainText(
    `You finished ${finished}`
  );
}

test('04: Leagues tab sections', async ({ actor, shot }) => {
  const admin = await actor(account('s04-admin'));
  const base = await community(admin, 'Summit Padel');
  await visit(admin, `${base}/leagues`);
  await sections(admin, '1st');
  await expect(text(admin, '#1').first()).toBeVisible();
  await expect(text(admin, 'You lead by 1 win')).toBeVisible();
  await expect(link(admin, 'Create league')).toBeVisible();
  await shot(admin, 'Fj5bc-admin');

  const member = await actor(account('s04-member'));
  await visit(member, `${base}/leagues`);
  await sections(member, '3rd');
  await expect(text(member, '#2').first()).toBeVisible();
  await expect(text(member, '1 win behind Hugo')).toBeVisible();
  await expect(link(member, 'Create league')).toHaveCount(0);
  await shot(member, 'Fj5bc-member');
  await link(member, 'Open standings').click();
  await expect(member).toHaveURL(/\/leagues\/[0-9a-f-]{36}$/);
  await expect(h1(member)).toHaveText('1 win behind Hugo');
});
