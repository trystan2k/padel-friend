import { test } from '../../../e2e/verify-fixture';
import { account, button, expect, h1, link, main, matchPath, text, visit } from '../helpers';

test.describe.configure({ timeout: 240_000 });

test('07: dispute, then the admin voids it, ranked and friendly', async ({ actor, shot }) => {
  const organizer = await actor(account('s07-organizer'));
  const ranked = await matchPath(organizer, 'Gale Ranked Court');
  const friendly = await matchPath(organizer, 'Gale Friendly Court');
  const admin = await actor(account('s07-admin'));
  const player = await actor(account('s07-opp2'));
  let voided = '';

  for (const [path, kind] of [
    [ranked, 'ranked'],
    [friendly, 'friendly']
  ] as const) {
    await visit(admin, path);
    await link(admin, 'Settle dispute').first().click();
    await expect(h1(admin)).toHaveText('Settle this result');
    if (kind === 'ranked') voided = /results\/([0-9a-f-]+)\/dispute/.exec(admin.url())![1]!;
    if (kind === 'friendly') await expect(text(admin, /[Ll]evel|[Ll]eague/)).toHaveCount(0);
    await admin.getByRole('radio', { name: /Void it/ }).click();
    await button(admin, 'Void result').click();
    await expect(text(admin, 'Enter a reason.')).toBeVisible();
    await admin.getByLabel('Why void it?').fill('This match was not played');
    await shot(admin, `UIcZb-${kind}`);
    await button(admin, 'Void result').click();
    await expect.soft(text(admin, 'Result voided. It counts for nobody.')).toBeVisible();
    await expect(h1(admin)).toHaveText('Result voided');
    await shot(admin, `v3nSP-${kind}`);

    await visit(player, path);
    await expect(h1(player)).toHaveText('Result voided');
    await expect(text(player, 'It counts for nobody')).toBeVisible();
    await expect(text(player, /ignores it/)).toHaveCount(kind === 'ranked' ? 1 : 0);
    await shot(player, kind === 'ranked' ? 'kLPas' : 'W98Ao5');

    await visit(organizer, path);
    await expect(main(organizer)).toContainText('Result voided');
    await shot(organizer, `mzwW5-${kind}`);
  }

  await visit(admin, ranked);
  await expect(main(admin)).toContainText('Result voided');
  await shot(admin, 'mzwW5-admin');
  // A voided result has no link to its report; its address still answers.
  await visit(organizer, `${ranked}/groups/${voided}`);
  await expect(h1(organizer)).toHaveText('Result voided');
  await expect(text(organizer, /You won|You lost|Your level/)).toHaveCount(0);
  await shot(organizer, 'ZW4NG');
});
