import { decodeMatchNotificationContext } from '../src/features/notifications/notification-target';
import { readFileSync } from 'node:fs';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import { decodeNotificationTarget } from '../src/features/notifications/notification-target';
import { insertLeague } from './helpers/league-fixtures';
import { createMatchManagementFixtures } from './helpers/match-management-fixtures';
import { MANAGEMENT_NOTIFICATION_COPY } from './helpers/match-management-contract';
import { localSupabaseEnv } from './helpers/local-supabase-env';
import { fixtureSql, sqlRows } from './helpers/match-registration-sql';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) =>
    createElement('a', { href: to }, children)
}));
vi.mock('../src/features/notifications/notifications.functions', () => ({
  getMyNotificationTarget: vi.fn<() => Promise<unknown>>(),
  getMyNotificationTargetV2: vi.fn<() => Promise<unknown>>(),
  getMyMatchNotificationContext: vi.fn<() => Promise<unknown>>(),
  markNotificationRead: vi.fn<() => Promise<unknown>>(),
  acceptMyNotificationInvitation: vi.fn<() => Promise<unknown>>()
}));
import { NotificationDetailPage } from '../src/features/notifications/NotificationDetailPage';

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });
const environment = localSupabaseEnv();

describe('management notification SQL / renderer parity', () => {
  let fixtures: Awaited<ReturnType<typeof createMatchManagementFixtures>>;
  beforeAll(async () => {
    // Missing infrastructure is failed proof, never a skipped parity test.
    if (!environment.env)
      throw new Error('Local Supabase required for management notification parity');
    fixtures = await createMatchManagementFixtures(environment.env);
  });
  afterAll(async () => {
    await fixtures?.cleanup();
  });

  it('every management kind resolves recipient target and context without allowlist drift', async () => {
    const recipient = await fixtures.member();
    const foreign = await fixtures.member();
    const event = await fixtures.event({ invites: [recipient], inviteOnly: true });
    const renderer = readFileSync('src/features/notifications/NotificationDetailPage.tsx', 'utf8');
    const frontendKinds = [
      ...renderer.matchAll(
        /'((?:match_registration|match_invitation|match_reconfirmation|match_event)_[a-z_]+)'/g
      )
    ].map((match) => match[1]!);
    const sqlKinds = (definition: string) =>
      [
        ...new Set(
          [...definition.matchAll(/'(match_[a-z_]+)'/g)]
            .map((match) => match[1]!)
            .filter((kind) => kind !== 'match_event' && kind !== 'match_available')
        )
      ].sort();
    const definitions =
      await sqlRows(`select proname,pg_get_functiondef(oid) as definition from pg_proc
      where oid in ('public.get_my_notification_target_v2(uuid)'::regprocedure,
      'public.get_my_match_notification_contexts(uuid[])'::regprocedure)`);
    expect(definitions).toHaveLength(2);
    // Exact set comparison catches both missing and extra kinds, not only the
    // current twelve management additions. It uses installed SQL, not migration text.
    for (const row of definitions)
      expect(sqlKinds(String(row.definition)), `SQL reader: ${String(row.proname)}`).toEqual(
        [...new Set(frontendKinds)].sort()
      );

    const ids = Object.entries(MANAGEMENT_NOTIFICATION_COPY).map(([kind, body]) => ({
      kind,
      body,
      id: crypto.randomUUID()
    }));
    await fixtureSql(`insert into public.notifications(id,recipient_user_id,event_key,kind,category,target_type,target_id,community_id)
      values ${ids.map(({ kind, id }) => `('${id}','${recipient.id}','paf6.parity:${id}','${kind}','matches','match_event','${event.id}','${fixtures.communityId}')`).join(',')};`);
    for (const { kind, body, id } of ids) {
      const targetResult = await recipient.client
        .rpc('get_my_notification_target_v2', { p_notification_id: id })
        .single();
      expect(targetResult.error, `Target: ${kind}`).toBeNull();
      // The SQL target intentionally omits kind and community identity for
      // matches, so the recipient-scoped header row supplies them for decode.
      const header = await recipient.client
        .from('notifications')
        .select('kind,created_at')
        .eq('id', id)
        .single();
      expect(header.error).toBeNull();
      expect(header.data?.kind).toBe(kind);
      const target = decodeNotificationTarget({ ...targetResult.data!, ...header.data! });
      expect(target, `Target: ${kind}`).toMatchObject({
        kind,
        target_status: 'match_available',
        match_available: true,
        match_event_id: event.id
      });
      const contexts = await recipient.client.rpc('get_my_match_notification_contexts', {
        p_notification_ids: [id]
      });
      expect(contexts.error, `Context: ${kind}`).toBeNull();
      expect(contexts.data, `Context: ${kind}`).toHaveLength(1);
      const context = contexts.data![0]!;
      expect(context).toMatchObject({
        match_event_id: event.id,
        venue: 'Invitation court',
        event_status: 'open',
        accepted_count: 1,
        reconfirmation_required_count: 0
      });
      expect(context).not.toHaveProperty('removal_reason');
      expect(context).not.toHaveProperty('target_user_id');
      for (const locale of ['en', 'pt-BR', 'es'] as const) {
        const i18n = createI18n(locale);
        const html = renderToStaticMarkup(
          createElement(
            I18nextProvider,
            { i18n },
            createElement(NotificationDetailPage, {
              notificationId: id,
              target,
              matchContext: decodeMatchNotificationContext(context)
            })
          )
        );
        // Content parity only: the body paragraph carries StyleX classes, so match any attributes.
        const bodyText = renderToStaticMarkup(
          createElement('p', null, i18n.t(`notifications.match.${body}`))
        ).slice('<p>'.length, -'</p>'.length);
        expect(html, `${locale} ${kind} body`).toMatch(
          new RegExp(`<p\\b[^>]*>${bodyText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</p>`)
        );
        expect(/<h1\b[^>]*>(.*?)<\/h1>/.exec(html)?.[1], `${locale} ${kind} heading`).toBe(
          renderToStaticMarkup(createElement('h1', null, i18n.t(`notifications.kinds.${kind}`)))
            .replace('<h1>', '')
            .replace('</h1>', '')
        );
      }
      expect(
        (await foreign.client.rpc('get_my_notification_target_v2', { p_notification_id: id })).error
          ?.code,
        `Foreign target: ${kind}`
      ).toBe('42501');
      const foreignContext = await foreign.client.rpc('get_my_match_notification_contexts', {
        p_notification_ids: [id]
      });
      expect(foreignContext.error).toBeNull();
      expect(foreignContext.data).toEqual([]);
    }

    const cancellation = await fixtures.creator.client.rpc('cancel_match_event', {
      p_match_event_id: event.id,
      p_expected_version: 1,
      p_reason: 'Court closed',
      p_request_id: crypto.randomUUID()
    });
    expect(cancellation.error).toBeNull();
    const cancelled = await recipient.client
      .from('notifications')
      .select('id')
      .eq('target_id', event.id)
      .eq('kind', 'match_event_cancelled')
      .neq('id', ids.find((row) => row.kind === 'match_event_cancelled')!.id)
      .single();
    expect(cancelled.error).toBeNull();
    const tombstone = await recipient.client
      .rpc('get_my_notification_target_v2', { p_notification_id: cancelled.data!.id })
      .single();
    expect(tombstone.error).toBeNull();
    expect(tombstone.data).toMatchObject({
      target_status: 'match_available',
      match_event_id: event.id
    });
    const context = await recipient.client.rpc('get_my_match_notification_contexts', {
      p_notification_ids: [cancelled.data!.id]
    });
    expect(context.error).toBeNull();
    expect(context.data?.[0]).toMatchObject({
      event_status: 'cancelled',
      match_event_id: event.id
    });
  });

  it('returns the event maximum, and only to signed-in and service roles', async () => {
    const recipient = await fixtures.member();
    const event = await fixtures.event({ invites: [recipient], inviteOnly: true, capacity: 11 });
    const id = crypto.randomUUID();
    await fixtureSql(`insert into public.notifications(id,recipient_user_id,event_key,kind,category,target_type,target_id,community_id)
      values ('${id}','${recipient.id}','paf410.maximum:${id}','match_registration_reserve','matches','match_event','${event.id}','${fixtures.communityId}');`);
    const context = await recipient.client.rpc('get_my_match_notification_contexts', {
      p_notification_ids: [id]
    });
    expect(context.error).toBeNull();
    expect(context.data?.[0]?.maximum_registrations).toBe(11);

    const [installed] = await sqlRows(`select p.prosecdef as definer, p.proconfig::text as config,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
        has_function_privilege('service_role', p.oid, 'execute') as service,
        exists(select 1 from aclexplode(p.proacl) a where a.grantee = 0) as everyone,
        pg_get_functiondef(p.oid) as definition
      from pg_proc p
      where p.oid = 'public.get_my_match_notification_contexts(uuid[])'::regprocedure`);
    expect(installed).toMatchObject({
      definer: true,
      config: '{"search_path=\\"\\""}',
      anon: false,
      authenticated: true,
      service: true,
      everyone: false
    });
    // The rebuilt function keeps its checks.
    for (const check of [
      'assert_actor_not_provisional',
      'can_read_match_event',
      'n.recipient_user_id=auth.uid()'
    ])
      expect(String(installed!['definition'])).toContain(check);
  });

  it('Ranked/League change creates exactly one consent request per accepted player per effective edit', async () => {
    const league = await insertLeague({
      communityId: fixtures.communityId,
      ownerId: fixtures.creator.id,
      status: 'upcoming',
      startAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 60 * 86_400_000).toISOString()
    });
    const player = await fixtures.member();
    const event = await fixtures.event({ accepted: [player] });
    const patch = { event_type: 'competitive', league_id: league };
    const request = crypto.randomUUID();
    const send = (id: string, version: number, body: Record<string, unknown> = patch) =>
      fixtures.rpc(fixtures.creator, 'edit_match_event', {
        p_match_event_id: event.id,
        p_expected_version: version,
        p_patch: body,
        p_request_id: id
      });
    expect((await send(request, 1)).error).toBeNull();
    // Replay and an unchanged re-send neither bump the generation nor notify again.
    expect((await send(request, 1)).data).toMatchObject({ replayed: true });
    expect((await send(crypto.randomUUID(), 2)).data).toMatchObject({ changed: false });
    const notices = await sqlRows(
      `select recipient_user_id::text as recipient, count(*)::int as total from public.notifications
        where target_id='${event.id}' and kind='match_reconfirmation_required' group by 1 order by 1`
    );
    expect(notices).toEqual(
      [fixtures.creator.id, player.id]
        .sort((a, b) => a.localeCompare(b))
        .map((recipient) => ({ recipient, total: 1 }))
    );
    // The consent request resolves for its recipient with the existing renderer contract.
    const inbox = await player.client
      .from('notifications')
      .select('id,event_key')
      .eq('target_id', event.id)
      .eq('kind', 'match_reconfirmation_required')
      .single();
    expect(inbox.data?.event_key).toBe(`match.reconfirmation_required:${event.id}:1`);
    const target = await player.client
      .rpc('get_my_notification_target_v2', { p_notification_id: inbox.data!.id })
      .single();
    expect(target.error).toBeNull();
    expect(target.data).toMatchObject({
      target_status: 'match_available',
      match_event_id: event.id
    });
  });
});
