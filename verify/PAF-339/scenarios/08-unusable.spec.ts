import { waitForHydratedPage } from '../../../e2e/auth-helpers';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, choices, communityPath, h1, main, openSwitcher, sheet, text, visit } from '../helpers';

test('08: unusable invitations look alike', async ({ actor, shot }) => {
  // Only the host can tell the addresses: the outsider has no page that shows them.
  const host = await actor(account('s08-host'));
  const addresses: [string, string][] = [];
  for (const [state, name] of [
    ['expired', 'Sable Alder'],
    ['revoked', 'Sable Birch'],
    ['used', 'Sable Cedar']
  ] as const)
    addresses.push([state, `${await communityPath(host, name)}/join`]);
  addresses.push(['unknown', '/community/00000000-0000-4000-8000-000000000339/join']);

  const outsider = await actor(account('s08-outsider'));
  const screens: string[] = [];
  for (const [state, address] of addresses) {
    const response = await outsider.goto(address);
    expect(response!.status(), state).toBe(200);
    expect(await response!.text(), `${state}: page source`).not.toMatch(/Sable|Ramon/);
    await waitForHydratedPage(outsider);
    await expect(h1(outsider)).toHaveText('This invitation has expired');
    await expect(
      text(
        outsider,
        'Ask the person who invited you to send a new one. It will show up in your notifications.'
      )
    ).toBeVisible();
    expect(await outsider.content(), `${state}: page`).not.toMatch(/Sable|Ramon/);
    screens.push(await main(outsider).innerText());
    if (state === 'expired') await shot(outsider, 'OHUaT-expired');
  }
  expect(new Set(screens).size, 'all four read the same').toBe(1);

  await visit(outsider, '/dashboard');
  await openSwitcher(outsider, 'Outside Base');
  await expect(choices(outsider)).toHaveText([/Outside Base/]);
  // The sheet has read the list again by then.
  await outsider.waitForLoadState('networkidle');
  await expect(sheet(outsider)).not.toContainText(/Sable|Not in yet/);
});
