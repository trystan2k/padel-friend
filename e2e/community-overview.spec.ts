import { expect, test, type Page } from '@playwright/test';
import { waitForHydratedPage } from './auth-helpers';
import { copies, day, fill, leagueFixtures, sql } from './leagues-fixtures';

const club = 'Northside Padel Club';
const en = copies.en;
const minTarget = 44;
const screenshotOptions = { animations: 'disabled', maxDiffPixelRatio: 0.01 } as const;

async function probe(page: Page, selectors: string[]) {
  const failures = await page.evaluate(
    ({ selectors: ordered, minTarget: minimum }) => {
      const elements = ordered.map((selector) => document.querySelector(selector));
      if (elements.some((element) => element === null)) return ['Missing required region'];
      const issues: string[] = [];
      for (let i = 1; i < elements.length; i++) {
        if (
          elements[i]!.getBoundingClientRect().top <
          elements[i - 1]!.getBoundingClientRect().bottom - 0.5
        )
          issues.push(ordered[i]! + ' overlaps or precedes the previous region');
      }
      const links = document.querySelectorAll(
        '[data-community-view] nav a, [data-community-view] h1 button'
      );
      for (const link of links) {
        const bounds = link.getBoundingClientRect();
        if (bounds.height < minimum || bounds.width < minimum)
          issues.push('Small target: ' + link.textContent);
        if (bounds.left < 0 || bounds.right > document.documentElement.clientWidth + 0.5)
          issues.push('Target outside viewport: ' + link.textContent);
      }
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
        issues.push('Horizontal document overflow');
      return issues;
    },
    { selectors, minTarget }
  );
  expect(failures, failures.join('\n')).toEqual([]);
}

// Resolves a design token to the rgb() string the browser computes, so token-colour checks compare
// like with like (a probe element takes var(--token) as the property under test).
async function tokenColor(page: Page, property: 'color' | 'background-color', token: string) {
  return page.evaluate(
    ({ property: prop, token: name }) => {
      const probeNode = document.createElement('span');
      probeNode.style.setProperty(prop, 'var(' + name + ')');
      document.body.append(probeNode);
      const value = getComputedStyle(probeNode).getPropertyValue(prop);
      probeNode.remove();
      return value;
    },
    { property, token }
  );
}

// The selected segment paints ink (--color-text) on a surface pill, never the green link colour.
async function expectSelectedInk(page: Page, nav: ReturnType<Page['getByRole']>, name: string) {
  const selected = nav.getByRole('link', { name });
  await expect(selected).toHaveAttribute('aria-current', 'page');
  await expect(selected).toHaveCSS('color', await tokenColor(page, 'color', '--color-text'));
  await expect(selected).toHaveCSS(
    'background-color',
    await tokenColor(page, 'background-color', '--color-surface')
  );
}

test.describe('Community overview and ranking', () => {
  test.describe.configure({ mode: 'serial' });
  let f: Awaited<ReturnType<typeof leagueFixtures>>;
  const path = () => `/community/${f.community}`;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    f = await leagueFixtures(browser, {
      communityName: club,
      creatorName: 'Club Admin',
      memberNames: ['Thiago Ribeiro'],
      memberCount: 1
    });
    await f.createLeague(f.creator, { name: 'Club league', start: day(0) });
    await f.publish(f.creator, { date: day(2), venue: 'Padel Indoor' });
  });

  test.afterAll(async () => {
    test.setTimeout(120_000);
    await f?.cleanup();
  });

  test(
    'overview follows Ex7RD, uses real counts and leads to the places',
    { tag: '@visual' },
    async () => {
      test.setTimeout(90_000);
      const page = await f.page(f.members[0]!);
      await page.clock.setFixedTime(new Date());
      const communityNav = page
        .getByRole('navigation', { name: en.appShell.navigation })
        .getByRole('link', { name: en.appShell.nav.community });
      await expect(communityNav).toHaveAttribute('href', '/community');
      await communityNav.click();
      const sections = page.getByRole('navigation', { name: en.communitySurface.navigation });
      await expect(sections.getByRole('link')).toHaveText([
        en.communitySurface.overview,
        en.home.ranking.title,
        en.communitySurface.leagues
      ]);
      await expect(
        sections.getByRole('link', { name: en.communitySurface.overview })
      ).toHaveAttribute('aria-current', 'page');
      await expect(
        sections.getByRole('link', { name: en.communitySurface.leagues })
      ).toHaveAttribute('href', path() + '/leagues');
      await expect(communityNav).toHaveAttribute('aria-current', 'page');
      const about = page.getByRole('region', { name: en.communitySurface.about });
      await expect(about.locator('dd')).toHaveText(['2', '0', '1']);
      const upcoming = page.getByRole('region', { name: en.communitySurface.upcoming });
      await expect(upcoming.getByRole('article')).toHaveCount(1);
      await expect(upcoming.getByRole('link', { name: en.home.available.all })).toHaveAttribute(
        'href',
        `/matches?community=${f.community}`
      );
      const places = page.getByRole('region', { name: en.communitySurface.place.title });
      await expect(places.getByRole('link', { name: 'Club league' })).toBeVisible();
      await expect(
        places.getByRole('link', { name: en.communitySurface.place.statistics })
      ).toHaveAttribute('href', path() + '/statistics');
      await expect(page.getByRole('region', { name: en.communitySurface.run.title })).toHaveCount(
        0
      );
      await expect(page.locator('a[href*="/admin"]')).toHaveCount(0);
      await expect(page.getByRole('region', { name: en.home.activity.title })).toBeAttached();
      await expectSelectedInk(page, sections, en.communitySurface.overview);
      await probe(page, [
        '[data-community-view] h1',
        '[data-community-view] nav',
        'section[aria-label="' + en.communitySurface.about + '"]',
        'section[aria-labelledby="community-upcoming"]',
        'section[aria-labelledby="community-places"]'
      ]);
      await expect(page).toHaveScreenshot('overview-light.png', {
        ...screenshotOptions,
        // The match is published a few days from the day of the run.
        mask: [upcoming.locator('time')]
      });
    }
  );

  test('a member opens the ranking and sees their place', { tag: '@visual' }, async () => {
    test.setTimeout(90_000);
    const ranking = en.communitySurface.ranking;
    // Fixed, distinct levels: equal ones would be listed by random ids.
    await sql(
      `update public.global_player_ratings set highest_display_level = 7, ` +
        `display_level = case when user_id = '${f.creator.id}' then 3.96 else 3.82 end where user_id in ('${f.creator.id}', '${f.members[0]!.id}')`
    );
    const page = await f.page(f.members[0]!);
    await page.goto(path());
    await waitForHydratedPage(page);
    await page.getByRole('link', { name: en.home.ranking.title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path()}/ranking$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(club);
    await expect(page.getByText(fill(ranking.ofMembers_other, { count: 2 }))).toBeVisible();
    await expect(
      page.getByText(fill(ranking.gap.toCatch, { gap: '0.14', name: 'Club' }))
    ).toBeVisible();
    const rows = page.getByRole('list', { name: ranking.members }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText(
      fill(en.communitySurface.selfName, { name: 'Thiago Ribeiro' })
    );
    await expect(page).toHaveScreenshot('ranking-light.png', screenshotOptions);
    await page.getByRole('radio', { name: 'Club league' }).click();
    await expect(page).toHaveURL(/\?by=league$/);
    await expect(page.getByRole('link', { name: ranking.league.standings })).toBeVisible();
  });

  test('admins run the community from the overview; members get none of it', async () => {
    test.setTimeout(90_000);
    const admin = await f.page(f.creator);
    await admin.goto(path());
    await waitForHydratedPage(admin);
    // Nobody is waiting: no row about requests.
    await expect(
      admin.getByRole('region', { name: en.communitySurface.requestsLabel })
    ).toHaveCount(0);
    const tabs = admin.getByRole('navigation', { name: en.communitySurface.navigation });
    const overviewTabs = await tabs.boundingBox();
    await tabs.getByRole('link', { name: en.home.ranking.title }).click();
    await expect(admin).toHaveURL(/\/ranking$/);
    expect((await tabs.boundingBox())!.y).toBe(overviewTabs!.y);
    await tabs.getByRole('link', { name: en.communitySurface.overview }).click();
    const run = admin.getByRole('region', { name: en.communitySurface.run.title });
    await expect(run.getByRole('link')).toHaveCount(5);
    await run.getByRole('link', { name: en.communitySurface.run.settings }).click();
    await expect(admin).toHaveURL(path() + '/admin/settings');
  });
});
