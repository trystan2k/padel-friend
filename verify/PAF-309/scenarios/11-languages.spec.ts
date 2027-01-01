import type { Page } from '@playwright/test';
import { test } from '../../../e2e/verify-fixture';
import {
  account,
  actionBar,
  button,
  card,
  copy,
  expect,
  h1,
  main,
  matchPath,
  overflow,
  RAW_KEY,
  text,
  visit
} from '../helpers';

/** No raw key, no sideways scroll, 44px buttons, and names that start with what is drawn. */
async function sound(page: Page, where: string) {
  await expect(main(page)).not.toContainText(RAW_KEY);
  await expect(main(page)).not.toContainText(/\{\{|\bnull\b|undefined/);
  expect(await overflow(page), `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  const faults = await page
    .locator('main button, main a[data-peer], main a[class]:has(> span), [data-match-action-bar] a')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.getClientRects().length > 0)
        .flatMap((element) => {
          const { width, height } = element.getBoundingClientRect();
          const drawn = (element as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
          const name = element.getAttribute('aria-label');
          const found: string[] = [];
          if (height < 44 || width < 44)
            found.push(`${drawn || name}: ${Math.round(width)}x${Math.round(height)}`);
          if (name && drawn && !name.toLowerCase().startsWith(drawn.toLowerCase()))
            found.push(`name "${name}" does not start with "${drawn}"`);
          return found;
        })
    );
  expect.soft(faults, `${where}: buttons`).toEqual([]);
}

async function check(page: Page, shot: (p: Page, n: string) => Promise<void>, name: string) {
  await sound(page, `${name} at 390`);
  await shot(page, name);
  await page.setViewportSize({ width: 320, height: 844 });
  await sound(page, `${name} at 320`);
  await shot(page, `${name}-w320`);
  await page.setViewportSize({ width: 390, height: 844 });
}

test('11: es and pt-BR, long names, 320px', async ({ actor, shot }) => {
  const es = copy('es');
  const organizer = await actor(account('s11-es-organizer'), { locale: 'es' });
  const match = await matchPath(organizer, 'Polideportivo Universitario de la Almudena');
  await visit(organizer, `${match}/requests`);
  const requests = es.matchRegistration.requests;
  await expect(h1(organizer)).toBeVisible();
  await expect(text(organizer, requests.listOpen)).toBeVisible();
  const guest = card(organizer, 'Guillermina Fernandez de Cordoba y Villanueva');
  const above = requests.flags.above.replace('{{min}}', '3,0').replace('{{max}}', '4,0');
  await expect(guest).toContainText(requests.flags.guest);
  await expect(guest).toContainText(above);
  await expect(card(organizer, 'Bartolome Zubizarreta Carvajal Arriaga')).toContainText(above);
  await check(organizer, shot, 'requests-es');

  const pt = copy('pt-BR');
  const invitee = await actor(account('s11-pt-invitee'), { locale: 'pt-BR' });
  const invited = await matchPath(invitee, 'Complexo Desportivo Municipal das Laranjeiras');
  await visit(invitee, invited);
  const invitations = pt.matches.invitations;
  await expect(
    text(invitee, invitations.invitedBy.replace('{{name}}', 'Joaquina'))
  ).toBeVisible();
  await expect(
    invitee.locator('span').filter({ hasText: new RegExp(`^${invitations.pill.invited}$`) })
  ).toBeVisible();
  await expect(actionBar(invitee)).toContainText(invitations.holdNoneFinal);
  await expect(button(invitee, invitations.accept)).toBeVisible();
  await expect(button(invitee, invitations.declineShort)).toBeVisible();
  await check(invitee, shot, 'invitation-pt');
});
