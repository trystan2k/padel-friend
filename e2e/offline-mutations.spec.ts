import { expect, test } from '@playwright/test';
import { fixtures, en, fill, sql } from './matches-management-fixtures';

test.setTimeout(180_000);
test('offline join and approval show unsent state and reconnect never replays either command', async ({
  browser
}) => {
  const f = await fixtures(browser, { memberCount: 1 });
  try {
    const id = await f.event(1);
    const member = f.members[0]!;
    const page = await f.page(member);
    await f.open(page, id);
    const join = page.getByRole('button', { name: en.matchRegistration.join.button, exact: true });
    await expect(join).toBeVisible();
    await page.context().setOffline(true);
    await expect(join).toBeDisabled();
    await expect(
      page.getByText(en.matchRegistration.feedback.offline, { exact: true })
    ).toBeVisible();
    await page.context().setOffline(false);
    await expect(join).toBeEnabled();
    const state = await member.client.rpc('get_my_match_registration', { p_match_event_id: id });
    expect(state.error).toBeNull();
    expect(state.data).toMatchObject({ lifecycle: null, accepted_at: null, accepted_order: null });

    expect(
      (await f.guest.client.rpc('submit_match_registration', { p_match_event_id: id })).error
    ).toBeNull();
    const host = await f.page(f.creator);
    await f.open(host, id);
    await host
      .getByRole('link', {
        name: fill(en.matchRegistration.requests.entry.count_one, { count: '1' })
      })
      .click();
    const approve = host.getByRole('button', {
      name: fill(en.matchRegistration.queue.approveLabel, { name: f.guest.name })
    });
    await expect(approve).toBeVisible();
    await host.context().setOffline(true);
    await expect(approve).toBeDisabled();
    await expect(
      host.getByText(en.matchRegistration.requests.offline, { exact: true })
    ).toBeVisible();
    await host.context().setOffline(false);
    await expect(approve).toBeEnabled();
    const [pending] = await sql(
      `select lifecycle from public.match_event_registrations where match_event_id='` +
        id +
        `' and user_id='` +
        f.guest.id +
        `'`
    );
    expect(pending?.lifecycle).toBe('pending');
  } finally {
    await f.cleanup();
  }
});
