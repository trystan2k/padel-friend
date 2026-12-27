import { readFileSync } from 'node:fs';
import { expect, test } from '../../../e2e/verify-fixture';
import { account, home, region } from '../helpers';

const copy = (locale: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
  ).home;

for (const [locale, name, display] of [
  ['es', 's09-es', 'Maximiliano Fernandez de la Torre'],
  ['pt-BR', 's09-pt', 'Bartholomeu Albuquerque Vasconcelos']
] as const) {
  test(`272/275: Home in ${locale} with long names`, async ({ actor, shot }) => {
    const t = copy(locale);
    const player = await actor(account(name), { locale });
    await home(player);
    await expect(player.locator('html')).toHaveAttribute('lang', locale);
    await expect(player.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(player.getByRole('heading', { level: 1 })).toContainText(display);
    const card = region(player, t.nextMatch.title);
    await expect(card).toContainText(
      'Complejo Deportivo Municipal Santa Maria de la Esperanza'
    );
    await expect(card.getByRole('link', { name: t.nextMatch.open })).toBeVisible();
    await expect(card.getByRole('list', { name: t.nextMatch.players })).toBeVisible();
    await expect(region(player, t.levelTitle)).toBeVisible();
    for (const english of ['Next match', 'Open match', 'Your level', 'All matches', 'Reliability'])
      await expect(player.getByText(english, { exact: true })).toHaveCount(0);
    // No floating language or theme controls.
    await expect(player.locator('#locale')).toBeHidden();
    await expect(player.getByRole('button', { name: /theme|tema|light|dark/i })).toHaveCount(0);
    for (const width of [360, 390, 414]) {
      await player.setViewportSize({ width, height: 844 });
      const overflow = await player.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `overflow at ${width}`).toBeLessThanOrEqual(0);
    }
    await player.setViewportSize({ width: 390, height: 844 });
    await shot(player, `home-${locale}`);
  });
}
