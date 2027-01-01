import type { Page } from '@playwright/test';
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
  sheet,
  text,
  visit
} from '../helpers';

const venue = 'Saffron Arena';

/** What the reload and the second device must both show. */
async function answers(page: Page) {
  await expect(h1(page)).toHaveText('Everyone has an answer');
  await expect(cardHeading(page, 'Mariana is in')).toBeVisible();
  await expect(cardHeading(page, 'Rafa was declined')).toBeVisible();
  await expect(cardHeading(page, 'Beatriz is in')).toBeVisible();
  await expect(card(page, 'Rafa was declined')).toContainText('They have been told');
  await expect(card(page, 'Mariana is in')).toContainText('Group 1');
  await expect(page.getByRole('button', { name: /^(Approve|Decline)/ })).toHaveCount(0);
}

test('01: answer every request, see the effect first; answers stay', async ({
  actor,
  shot
}, testInfo) => {
  const organizer = await actor(account('s01-organizer'));
  const match = await matchPath(organizer, venue);

  await visit(organizer, match);
  const entry = link(organizer, /3 place requests/);
  await expect(entry).toContainText('Waiting for your answer');
  await shot(organizer, 'fRHJZ-entry-open');
  await entry.click();

  await expect(h1(organizer)).toHaveText('3 requests for 2 places');
  await expect(text(organizer, 'Whoever you approve first gets in.')).toBeVisible();
  await expect(organizer.getByRole('heading', { level: 3 })).toHaveText([
    'Mariana Costa',
    'Rafa Gomez',
    'Beatriz Romero'
  ]);
  await expect(card(organizer, 'Mariana Costa')).toContainText('Guest');
  await expect(card(organizer, 'Mariana Costa')).toContainText(
    /With Mariana, the group averages \d\.\d+/
  );
  await expect(card(organizer, 'Rafa Gomez')).toContainText('Above your 3.0–4.0');
  await expect(card(organizer, 'Beatriz Romero')).toContainText('Guest');
  await expect(card(organizer, 'Beatriz Romero')).toContainText('Provisional');
  await expect(text(organizer, '2 places left')).toBeVisible();
  await expect(text(organizer, 'Mariana?')).toBeVisible();
  await shot(organizer, 'CLn9x-queue');

  // The first answer is held, so the saving state (frame MNJjn) can be captured.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await organizer.route('**/_serverFn/**', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  await button(organizer, 'Approve request from Mariana Costa').click();
  await expect(button(organizer, 'Approve request from Mariana Costa')).toBeDisabled();
  await expect(button(organizer, 'Decline request from Mariana Costa')).toBeDisabled();
  await shot(organizer, 'MNJjn-saving');
  release();

  await expect(cardHeading(organizer, 'Mariana is in')).toBeVisible();
  await organizer.unroute('**/_serverFn/**');
  await expect(card(organizer, 'Mariana is in')).toContainText('Approved');
  await expect(card(organizer, 'Mariana is in').getByRole('button')).toHaveCount(0);
  await expect(h1(organizer)).toHaveText('2 requests for 1 place');
  await expect(text(organizer, 'Mariana is in and has been told.')).toBeVisible();
  await expect(cardHeading(organizer, 'Rafa Gomez')).toBeFocused();
  await shot(organizer, 'e5UXQ-one-approved');

  const decline = button(organizer, 'Decline request from Rafa Gomez');
  await decline.click();
  await expect(organizer.getByRole('dialog', { name: 'Decline Rafa?' })).toBeVisible();
  await shot(organizer, 'wB4gm-decline');
  await sheet(organizer).getByRole('button', { name: 'Keep request', exact: true }).click();
  await expect(sheet(organizer)).toBeHidden();
  await expect(decline).toBeFocused();
  await decline.click();
  await expect(sheet(organizer)).toBeVisible();
  await organizer.keyboard.press('Escape');
  await expect(sheet(organizer)).toBeHidden();
  await expect(decline).toBeFocused();
  await expect(cardHeading(organizer, 'Rafa Gomez')).toBeVisible();
  await decline.click();
  await sheet(organizer).getByRole('button', { name: 'Decline request', exact: true }).click();
  await expect(sheet(organizer)).toBeHidden();
  await expect(cardHeading(organizer, 'Rafa was declined')).toBeVisible();
  await expect(cardHeading(organizer, 'Beatriz Romero')).toBeFocused();

  await button(organizer, 'Approve request from Beatriz Romero').click();
  await expect(h1(organizer)).toHaveText('Everyone has an answer');
  await expect(h1(organizer)).toBeFocused();
  await expect(link(organizer, 'See the players')).toBeVisible();
  await answers(organizer);
  await shot(organizer, 'Z6Kzho-all-answered');

  await organizer.reload();
  await answers(organizer);

  // A second call for the same account reuses its video name: keep the first one apart.
  await organizer.context().close();
  const first = testInfo.outputPath('video-verify.s01-organizer-first.webm');
  await organizer.video()!.saveAs(first);
  testInfo.attachments.push({
    name: 'video-verify.s01-organizer-first',
    path: first,
    contentType: 'video/webm'
  });

  const device = await actor(account('s01-organizer'));
  await visit(device, `${match}/requests`);
  await answers(device);

  await link(device, 'Back to the match').click();
  const answered = link(device, /Place requests/);
  await expect(answered).toContainText('All answered');
  await shot(device, 'YpxUC-entry-answered');
});
