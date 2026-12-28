import { expect, test } from '../../../e2e/verify-fixture';
import { account, card, chooseCommunity, pills, venues, visit } from '../helpers';

const CARDS = [
  {
    venue: 'Lantern Today Court',
    level: 'Level 3.0–4.0',
    price: '€8.00',
    label: '3 places left',
    pills: ['Competitive']
  },
  { venue: 'Lantern Trio Court', label: '1 place left', pills: ['Friendly'] },
  { venue: 'Lantern Full Court', label: 'Reserve open', pills: ['Friendly'] },
  { venue: 'Lantern Queue Court', label: '3 places left', pills: ['Friendly'] },
  { venue: 'Lantern League Court', label: '3 places left', pills: ['Competitive', 'Ranked, Lantern League'] },
  {
    venue: 'Lantern Gated Court',
    level: 'Level 4.5–5.5',
    label: '3 places left',
    pills: ['Competitive', 'Approval']
  },
  { venue: 'Lantern Joined Court', label: '4/4 playing', pills: ["You're in", 'Friendly'] }
] as const;

test('285/288: available cards, day groups and the community switcher', async ({
  actor,
  shot
}) => {
  const member = await actor(account('s01-member'));
  await visit(member, '/matches');

  // Create match lives in the tab bar.
  const create = member
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Create a match' });

  // First visit: no filter is on.
  const chips = member.getByRole('group', { name: 'Filter matches' }).getByRole('checkbox');
  await expect(chips).toHaveCount(4);
  for (const chip of await chips.all()) await expect(chip).not.toBeChecked();
  expect(new URL(member.url()).search).toBe('');
  await expect(card(member, 'Quayside Public Court')).toBeVisible();
  await expect(card(member, 'Lantern Today Court')).toBeVisible();
  await expect(create).toBeVisible();
  await shot(member, 'available-all');

  await member.getByRole('combobox', { name: 'Switch community' }).click();
  await expect(member.getByRole('option', { name: 'All communities' })).toBeVisible();
  await expect(member.getByRole('option', { name: 'Lantern Padel' })).toBeVisible();
  // Not joined, so not offered.
  await expect(member.getByRole('option', { name: 'Quayside Open Club' })).toHaveCount(0);
  await shot(member, 'switcher');
  await member.keyboard.press('Escape');

  await chooseCommunity(member, 'Lantern Padel');
  await expect(card(member, 'Quayside Public Court')).toHaveCount(0);
  await expect(venues(member)).toHaveText(CARDS.map((entry) => entry.venue));

  // Day headings in order, relative days first.
  const headings = member.getByRole('main').getByRole('heading', { level: 2 });
  await expect(headings).toHaveCount(CARDS.length);
  await expect(headings.nth(0)).toHaveText(/^Today, [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  await expect(headings.nth(1)).toHaveText(/^Tomorrow, [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  for (let index = 2; index < CARDS.length; index += 1)
    await expect(headings.nth(index)).toHaveText(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  const times = await member
    .getByRole('article')
    .locator('time')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')!));
  expect(times.map(Date.parse)).toEqual(times.map(Date.parse).sort((a, b) => a - b));

  for (const [index, entry] of CARDS.entries()) {
    const match = card(member, entry.venue);
    await expect(match.locator('time')).toHaveText(index === 0 ? /\d{1,2}:00\s[AP]M/ : /7:00\sPM/);
    await expect(match).toContainText(entry.label);
    await expect(match).toContainText('level' in entry ? entry.level : 'Any level');
    if ('price' in entry) await expect(match).toContainText(entry.price);
    else await expect(match).not.toContainText('€');
    await expect(pills(match)).toHaveText([...entry.pills]);
  }
  await expect(create).toBeVisible();
  await shot(member, 'available-community');
});
