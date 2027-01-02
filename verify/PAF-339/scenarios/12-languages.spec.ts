import type { Page } from '@playwright/test';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, copy, h1, main, visit, type Locale } from '../helpers';

const MANY = 'Asociación Deportiva y Cultural de Pádel de San Sebastián de los Reyes y Arganda';
const ALONE = {
  es: 'Círculo Internacional de Pádel Femenino y Masculino de Villaviciosa de Odón Este',
  'pt-BR': 'Clube Recreativo dos Amigos do Padel das Laranjeiras e de Vila Nova de Famalicão'
};
const INVITED = 'Agrupación de Jugadores de Pádel del Polideportivo Municipal de Navalcarnero Sur';
const REQUESTED = 'Peña de Pádel de los Domingos por la Mañana en el Parque Juan Carlos Primero Sur';
const RAW_KEY =
  /\b(communitySurface|communitySwitcher|communityFind|communityEntry|communityOnboarding|communityInbox|leagues|home|matches|appShell|notifications)\.[a-zA-Z_]+/;

type Shot = (page: Page, name: string) => Promise<void>;

/** No raw key, no sideways scroll and targets of at least 44px, in the dialog when one is open. */
async function sound(page: Page, where: string) {
  const dialog = page.getByRole('dialog');
  const root = (await dialog.count()) > 0 ? dialog : main(page);
  await expect(root).not.toContainText(RAW_KEY);
  await expect(root).not.toContainText(/\{\{|\bnull\b|undefined/);
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  const inside = await root.evaluate((element) => element.scrollWidth - element.clientWidth);
  const small = await root
    .locator('a[href], button, input, textarea, [role="radio"]')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const { width, height } = element.getBoundingClientRect();
        // Visually hidden native controls sit behind their drawn label.
        if (width <= 1 || height <= 1 || (width >= 43.5 && height >= 43.5)) return [];
        const label = (element as HTMLElement).innerText || element.getAttribute('aria-label');
        return [`${(label || element.tagName).trim()}: ${Math.round(width)}x${Math.round(height)}`];
      })
    );
  expect.soft(overflow, `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  expect.soft(inside, `${where}: content wider than its box`).toBeLessThanOrEqual(0);
  expect.soft(small, `${where}: targets under 44px`).toEqual([]);
}

async function check(page: Page, shot: Shot, name: string) {
  await sound(page, `${name} at 390`);
  await shot(page, name);
  await page.setViewportSize({ width: 320, height: 844 });
  await sound(page, `${name} at 320`);
  await page.screenshot({ path: test.info().outputPath(`${name}-320.png`), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
}

async function tour(page: Page, locale: 'es' | 'pt-BR', shot: Shot) {
  const t = copy(locale as Locale);
  const tag = locale === 'es' ? 'es' : 'pt';
  const fill = (value: string, values: Record<string, string>) =>
    value.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '');
  const sheet = page.getByRole('dialog', { name: t.communitySwitcher.title });
  const choose = async (from: string) => {
    await page
      .getByRole('button', { name: fill(t.communitySwitcher.trigger, { community: from }) })
      .click();
    await expect(sheet).toBeVisible();
  };

  // The sheet, with one member and with many.
  await visit(page, '/dashboard');
  await choose(MANY);
  await expect(sheet.getByRole('button', { name: MANY })).toHaveAccessibleDescription(
    fill(t.communitySwitcher.members_other, { formatted: '4' })
  );
  await expect(sheet.getByRole('button', { name: ALONE[locale] })).toHaveAccessibleDescription(
    fill(t.communitySwitcher.admin, {
      members: fill(t.communitySwitcher.members_one, { formatted: '1' })
    })
  );
  await expect(sheet.getByRole('link', { name: INVITED })).toHaveAccessibleDescription(
    new RegExp(t.communitySwitcher.invitedPill)
  );
  await expect(sheet.getByRole('link', { name: REQUESTED })).toHaveAccessibleDescription(
    new RegExp(t.communitySwitcher.requestedPill)
  );
  await check(page, shot, `sheet-${tag}`);

  // The invitation.
  await sheet.getByRole('link', { name: INVITED }).click();
  await expect(h1(page)).toHaveText(
    fill(t.communityEntry.invitedBy, { name: 'Guillermina', community: INVITED })
  );
  await expect(
    page.getByText(fill(t.communityOnboarding.memberCount_one, { formattedCount: '1' }), {
      exact: true
    })
  ).toBeVisible();
  await check(page, shot, `invitation-${tag}`);

  // The request.
  await page.goBack();
  await choose(MANY);
  await sheet.getByRole('link', { name: REQUESTED }).click();
  await expect(h1(page)).toHaveText(t.communityEntry.waitingTitle);
  await check(page, shot, `waiting-${tag}`);

  // Find.
  await visit(page, '/community/find');
  await expect(h1(page)).toHaveText(t.communityFind.title);
  await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: INVITED })).toBeVisible();
  await page.getByRole('searchbox').fill('Domingos');
  await expect(page.getByRole('heading', { level: 3, name: REQUESTED })).toBeVisible();
  await expect(page.getByText(t.communityFind.requested, { exact: true })).toBeVisible();
  await check(page, shot, `find-${tag}`);

  // The community home, as a member and as the admin of one without other members.
  await visit(page, '/community');
  await expect(h1(page)).toHaveAttribute('aria-label', MANY);
  await check(page, shot, `home-member-${tag}`);
  await choose(MANY);
  await sheet.getByRole('button', { name: ALONE[locale] }).click();
  await expect(
    page.getByRole('region', { name: t.communitySurface.run.title })
  ).toBeVisible();
  await expect(h1(page)).toHaveAttribute('aria-label', ALONE[locale]);
  await expect(
    page
      .getByRole('region', { name: t.communitySurface.about })
      .getByText(fill(t.communitySwitcher.members_one, { formatted: '1' }), { exact: true })
  ).toBeVisible();
  await check(page, shot, `home-admin-${tag}`);
}

test('12: es and pt-BR, long names, 320px', async ({ actor, shot }) => {
  await tour(await actor(account('s12-es'), { locale: 'es' }), 'es', shot);
  await tour(await actor(account('s12-pt'), { locale: 'pt-BR' }), 'pt-BR', shot);
});
