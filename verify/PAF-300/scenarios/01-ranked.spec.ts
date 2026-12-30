import { test } from '../../../e2e/verify-fixture';
import {
  account,
  approve,
  button,
  enterSet,
  expect,
  h1,
  heading,
  link,
  main,
  matchPath,
  setPlayed,
  text,
  visit
} from '../helpers';

test.describe.configure({ timeout: 240_000 });

const moment = (instant: number) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid'
  }).format(instant);

test('01: ranked win from record to report, the estimate equals the change', async ({
  actor,
  shot
}) => {
  const organizer = await actor(account('s01-organizer'));
  const path = await matchPath(organizer, 'Alder Ranked Court');

  await visit(organizer, `${path}/record`);
  await expect(h1(organizer)).toHaveText('Confirm who played');
  await expect(main(organizer)).toContainText('These are the planned pairs.');
  await shot(organizer, 'mychJ');
  await button(organizer, 'Continue').click();

  await expect(h1(organizer)).toHaveText('Enter the score');
  await expect(text(organizer, 'Nothing is sent yet.')).toBeVisible();
  await enterSet(organizer, 1, 6, 3);
  await enterSet(organizer, 2, 6, 4);
  await expect(text(organizer, 'You and Ivan win 2–0.')).toBeVisible();
  await shot(organizer, 'lKv9B');
  await button(organizer, 'Review result').click();

  await expect(h1(organizer)).toHaveText('Check and send');
  await expect(main(organizer)).toContainText('Alder Padel · Autumn League');
  await expect(main(organizer)).toContainText('Alder Ranked Court');
  await setPlayed(organizer);
  await expect(text(organizer, 'Autumn League adds a win')).toBeVisible();
  await expect(text(organizer, 'Your level goes up')).toBeVisible();
  const about = text(organizer, /^About \+\d+\.\d\d$/);
  await expect(about).toBeVisible();
  const estimate = (await about.innerText()).replace('About ', '');
  await expect(text(organizer, 'They get 48 hours to check it')).toBeVisible();
  await expect(text(organizer, 'No answer counts as a yes')).toBeVisible();
  await shot(organizer, 'GPo9z');

  const before = Date.now();
  await button(organizer, 'Send result').click();
  await expect(organizer).not.toHaveURL(/\/record/);
  await expect(h1(organizer)).toHaveText('Result sent');
  await expect(text(organizer, '0 of 48 hours')).toBeVisible();
  const deadline = await text(organizer, /It confirms itself .+\./).innerText();
  const window = 48 * 3_600_000;
  expect([-60_000, 0, 60_000].map((d) => `It confirms itself ${moment(before + window + d)}.`)).toContain(
    /It confirms itself .+\./.exec(deadline)![0]
  );
  await expect(text(organizer, 'Nothing counts yet')).toBeVisible();
  await expect(text(organizer, 'No level or league changes')).toBeVisible();
  await shot(organizer, 'alZmm');

  const partner = await actor(account('s01-partner'));
  await visit(partner, path);
  await expect(button(partner, "Something's wrong")).toBeVisible();
  await expect(button(partner, 'Approve result')).toHaveCount(0);
  await shot(partner, 'partner-may-only-dispute');

  const opponent = await actor(account('s01-opp1'));
  await visit(opponent, path);
  await expect(h1(opponent)).toHaveText('Is this score right?');
  await expect(main(opponent)).toContainText('Nuria Valls sent it on');
  const meaning = opponent.getByRole('region', { name: 'What this means' });
  await expect(meaning).toContainText('It confirms itself');
  await expect(meaning.getByRole('button')).toHaveCount(0);
  await expect(meaning.getByRole('link')).toHaveCount(0);
  await expect(text(opponent, /You won/)).toHaveCount(0);
  await shot(opponent, 'sLXK7');
  await approve(opponent, path);
  await expect(h1(opponent)).toHaveText('Result confirmed');
  await expect(text(opponent, 'You approved it')).toBeVisible();
  await expect(text(opponent, 'Autumn League adds a loss')).toBeVisible();
  await expect(text(opponent, /Your level is now \d\.\d\d/)).toBeVisible();
  await shot(opponent, 'DsXAh');

  await visit(organizer, path);
  await link(organizer, 'Match report').click();
  await expect(h1(organizer)).toHaveText('You won 2–0');
  await expect(text(organizer, '12 games to 7, with Ivan.')).toBeVisible();
  await expect(text(organizer, 'Your level')).toBeVisible();
  await expect(text(organizer, estimate)).toBeVisible();
  await expect(main(organizer)).toContainText('Autumn League');
  await expect(text(organizer, 'Pablo Reyes approved it')).toBeVisible();
  const aboutResult = organizer.getByRole('region', { name: 'About this result' });
  await expect(aboutResult.getByRole('link', { name: /Pablo Reyes/ })).toHaveCount(0);
  await expect(aboutResult.getByRole('button', { name: /Pablo Reyes/ })).toHaveCount(0);
  await shot(organizer, 'BcpYH');

  await button(organizer, 'More details').click();
  for (const name of ['Players', 'Before the match', 'Confirmation', 'What happened'])
    await expect(heading(organizer, name)).toBeVisible();
  await expect(text(organizer, /Team A level/)).toBeVisible();
  await expect(text(organizer, /reliability/i).first()).toBeVisible();
  await shot(organizer, 'Dqhpx');

  // The native share sheet cannot be automated: without it the link is copied.
  await organizer.addInitScript(() =>
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  );
  await organizer.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await organizer.reload();
  await expect(h1(organizer)).toHaveText('You won 2–0');
  await button(organizer, 'Share').click();
  await expect(text(organizer, 'Link copied')).toBeVisible();
  expect(await organizer.evaluate(() => navigator.clipboard.readText())).toBe(organizer.url());
  await shot(organizer, 'lsvda');
});
