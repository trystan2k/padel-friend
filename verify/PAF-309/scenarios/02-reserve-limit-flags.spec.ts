import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  card,
  cardHeading,
  expect,
  h1,
  matchPath,
  sheet,
  text,
  visit
} from '../helpers';

test('02: full group means reserve; limit reached; flags', async ({ actor, shot }) => {
  const organizer = await actor(account('s02-organizer'));
  const reserve = await matchPath(organizer, 'Indigo Reserve Court');
  const limit = await matchPath(organizer, 'Indigo Limit Court');
  const flags = await matchPath(organizer, 'Indigo Flags Court');

  await visit(organizer, `${reserve}/requests`);
  await expect(h1(organizer)).toHaveText('The group is full');
  await expect(
    text(organizer, '1 request left. A yes now means the reserve queue.')
  ).toBeVisible();
  await expect(card(organizer, 'Carla Duque')).toContainText(
    'Carla would be first in the reserve queue'
  );
  const add = button(organizer, 'Add to reserve: Carla Duque');
  await expect(add).toHaveText('Add to reserve');
  await expect(button(organizer, 'Approve request from Carla Duque')).toHaveCount(0);
  await shot(organizer, 'qbPkf-reserve-next');
  await add.click();
  await expect(cardHeading(organizer, 'Carla is reserve 1')).toBeVisible();
  await expect(card(organizer, 'Carla is reserve 1')).toContainText('First to move up');
  await shot(organizer, 'reserve-answered');

  await visit(organizer, `${limit}/requests`);
  await expect(h1(organizer)).toHaveText('The match is full');
  await expect(
    text(organizer, 'This match has reached its 4-player limit. You can still decline.')
  ).toBeVisible();
  await expect(text(organizer, '1 request left. Nobody else can be added.')).toBeVisible();
  await expect(card(organizer, 'Marcos Leon')).toContainText(
    "Marcos can't be approved while the match is full"
  );
  await expect(organizer.getByRole('button', { name: /^(Approve|Add to reserve)/ })).toHaveCount(0);
  await shot(organizer, 'XtMcX-match-full');
  await button(organizer, 'Decline request from Marcos Leon').click();
  await sheet(organizer).getByRole('button', { name: 'Decline request', exact: true }).click();
  await expect(sheet(organizer)).toBeHidden();
  await expect(cardHeading(organizer, 'Marcos was declined')).toBeVisible();

  await visit(organizer, `${flags}/requests`);
  await expect(card(organizer, 'Sergio Pons')).toContainText('Below your 3.0–4.0');
  await expect(card(organizer, 'Lucia Ferrer')).toContainText('No level yet');
  await expect(card(organizer, 'Lucia Ferrer')).toContainText('Not set');
  await shot(organizer, 'kjW3V-flags');
});
