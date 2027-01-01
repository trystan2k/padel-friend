import { test } from '../../../e2e/verify-fixture';
import {
  account,
  button,
  card,
  cardHeading,
  expect,
  h1,
  link,
  matchPath,
  text,
  visit
} from '../helpers';

const SERVER = '**/_serverFn/**';

test('05: save failed, offline, load failed', async ({ actor, shot, allowBrowserError }) => {
  // The requests this scenario drops on purpose.
  allowBrowserError(/net::ERR_(FAILED|INTERNET_DISCONNECTED)/);
  const organizer = await actor(account('s05-organizer'));
  const match = await matchPath(organizer, 'Cobalt Court');

  await visit(organizer, `${match}/requests`);
  await expect(h1(organizer)).toHaveText('2 requests for 2 places');
  await organizer.route(SERVER, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue()
  );
  const approve = button(organizer, 'Approve request from Olga Bravo');
  await approve.click();
  await expect(card(organizer, 'Olga Bravo').getByRole('alert')).toContainText(
    'Could not save. Try again.'
  );
  await expect(approve).toBeEnabled();
  await expect(h1(organizer)).toHaveText('2 requests for 2 places');
  await shot(organizer, 'oq6t1-save-failed');
  await organizer.unroute(SERVER);

  await organizer.reload();
  await expect(approve).toBeEnabled();
  await organizer.context().setOffline(true);
  await expect(text(organizer, "You're offline. Reconnect to answer.")).toBeVisible();
  for (const name of ['Olga Bravo', 'Ivan Cruz']) {
    await expect(cardHeading(organizer, name)).toBeVisible();
    await expect(button(organizer, `Approve request from ${name}`)).toBeDisabled();
    await expect(button(organizer, `Decline request from ${name}`)).toBeDisabled();
  }
  await shot(organizer, 'a3fWM-offline');
  await organizer.context().setOffline(false);
  await expect(approve).toBeEnabled();

  // The first read of the requests fails: they are read when the match is opened from a list.
  await visit(organizer, '/matches/my');
  await organizer.route(SERVER, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    if ((await response.text()).includes('answered')) return route.abort();
    return route.fulfill({ response });
  });
  await link(organizer, 'Cobalt Court').first().click();
  await link(organizer, /Place requests/).click();
  await expect(h1(organizer)).toHaveText("Requests didn't load");
  await expect(
    text(organizer, 'Nobody has lost their turn. Check your connection and try again.')
  ).toBeVisible();
  await shot(organizer, 'L7OZtx-load-failed');
  await organizer.unroute(SERVER);
  await button(organizer, 'Try again').click();
  await expect(h1(organizer)).toHaveText('2 requests for 2 places');
  await expect(cardHeading(organizer, 'Olga Bravo')).toBeVisible();
  await expect(cardHeading(organizer, 'Ivan Cruz')).toBeVisible();
});
