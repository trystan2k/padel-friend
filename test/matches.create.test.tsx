/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../src/i18n/config';
import type { Locale } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import pt from '../src/locales/pt-BR/translation.json';
import es from '../src/locales/es/translation.json';

const mocks = vi.hoisted(() => ({
  options: vi.fn<(...args: any[]) => Promise<any>>(),
  leagues: vi.fn<(...args: any[]) => Promise<any>>(),
  search: vi.fn<(...args: any[]) => Promise<any>>(),
  publish:
    vi.fn<
      (request: {
        data: { event_id: string; input: Record<string, unknown>; invitee_ids: string[] };
      }) => Promise<{ event_id: string }>
    >(),
  upload: vi.fn<(...args: any[]) => Promise<string>>(),
  copy: vi.fn<(...args: any[]) => Promise<string>>(),
  remove: vi.fn<(...args: any[]) => Promise<void>>(),
  sign: vi.fn<(...args: any[]) => Promise<string>>(),
  navigate: vi.fn<(...args: any[]) => Promise<void>>(),
  browserClient: vi.fn<(...args: any[]) => any>()
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  useNavigate: () => mocks.navigate
}));
vi.mock('../src/features/matches/matches.functions', () => ({
  getMatchCreationOptions: mocks.options,
  getMatchLeagueOptions: mocks.leagues,
  searchMatchInvitees: mocks.search,
  publishMatchEvent: mocks.publish
}));
vi.mock('../src/features/matches/match-photo.functions', () => ({
  copySavedVenueMatchPhotoFn: mocks.copy,
  finalizeMatchPhotoUploadFn: mocks.upload,
  removeUnpublishedMatchPhotoFn: mocks.remove,
  signUnattachedMatchPhotoFn: mocks.sign
}));
vi.mock('../src/lib/supabase/client', () => ({
  getBrowserClient: mocks.browserClient
}));
import { CreateMatchPage } from '../src/features/matches/CreateMatchPage';
import { makeMatchCreationOptions } from './helpers/match-fixtures';
import { makeMatchInvitee } from './helpers/match-fixtures';

// The component pre-validates magic bytes before the browser uploads, so fixture
// files must start with a real PNG signature.
const pngFixture = () =>
  new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13])], 'x.png', {
    type: 'image/png'
  });
const uploadedKeys: string[] = [];

const idA = '11111111-1111-4111-8111-111111111111';
const idB = '22222222-2222-4222-8222-222222222222';
const options = (
  communities = [
    { id: idA, name: 'Club A', timezone: 'Europe/Madrid', currency: 'EUR' },
    { id: idB, name: 'Club B', timezone: 'America/Sao_Paulo', currency: 'BRL' }
  ],
  min: number | null = 2,
  max: number | null = 4
) =>
  makeMatchCreationOptions({
    communities,
    level_defaults: { min, max, level: 3 },
    saved_venues: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Saved court',
        photo_path: null,
        maps_url: null
      }
    ]
  });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function input(label: string | RegExp) {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLInputElement)) throw new TypeError('Expected input');
  return element;
}
function button(label: string) {
  const element = screen.getByRole('button', { name: label });
  if (!(element instanceof HTMLButtonElement)) throw new TypeError('Expected button');
  return element;
}
function select(label: string) {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLSelectElement)) throw new TypeError('Expected select');
  return element;
}
async function mount(locale: Locale = 'en', initialCommunityId?: string) {
  const view = render(
    <I18nextProvider i18n={createI18n(locale)}>
      <CreateMatchPage initialCommunityId={initialCommunityId} />
    </I18nextProvider>
  );
  await screen.findByRole('heading', {
    name:
      locale === 'en'
        ? en.matchCreate.title
        : locale === 'pt-BR'
          ? pt.matchCreate.title
          : es.matchCreate.title
  });
  await screen.findByRole('combobox', { name: /community|comunidade|comunidad/i });
  return view;
}
async function attachPhoto(
  user: ReturnType<typeof userEvent.setup>,
  locale: { matchCreate: { fields: { photo: string } } } = en
): Promise<string> {
  // The component composes the staging key client-side and uploads through the mocked
  // browser client; capture that key for the cleanup assertions below.
  const before = uploadedKeys.length;
  await user.upload(input(locale.matchCreate.fields.photo), pngFixture());
  await waitFor(() => expect(uploadedKeys.length).toBeGreaterThan(before));
  await waitFor(() => expect(mocks.upload).toHaveBeenCalled());
  await waitFor(() =>
    expect(screen.getByRole('img', { name: locale.matchCreate.fields.photo })).toBeTruthy()
  );
  const key = uploadedKeys[uploadedKeys.length - 1];
  if (key === undefined) throw new Error('Photo upload produced no object key');
  return key;
}
async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(en.matchCreate.fields.date), '2030-05-20');
  await user.type(screen.getByLabelText(en.matchCreate.fields.startTime), '18:30');
  await user.type(screen.getByLabelText(en.matchCreate.fields.venueName), 'Court Central');
  await user.type(
    screen.getByLabelText(en.matchCreate.fields.mapsUrl),
    'https://www.google.com/maps/place/Central'
  );
}
async function goReview(user: ReturnType<typeof userEvent.setup>, next = en.matchCreate.next) {
  await user.click(screen.getByRole('button', { name: next }));
  await user.click(screen.getByRole('button', { name: next }));
  await user.click(screen.getByRole('button', { name: next }));
}
beforeEach(() => {
  vi.clearAllMocks();
  uploadedKeys.length = 0;
  mocks.options.mockResolvedValue(options());
  mocks.leagues.mockResolvedValue({ starts_at: '2030-05-20T16:30:00.000000Z', leagues: [] });
  mocks.search.mockResolvedValue([]);
  mocks.publish.mockResolvedValue({ event_id: 'match-id' });
  mocks.upload.mockResolvedValue('staged/photo.png');
  mocks.copy.mockResolvedValue('staged/saved-venue.png');
  mocks.remove.mockResolvedValue(undefined);
  mocks.sign.mockResolvedValue('https://signed.test/photo');
  mocks.navigate.mockResolvedValue(undefined);
  mocks.browserClient.mockReturnValue({
    auth: {
      getClaims: async () => ({ data: { claims: { sub: '44444444-4444-4444-4444-444444444444' } } })
    },
    storage: {
      from: () => ({
        upload: async (key: string) => {
          uploadedKeys.push(key);
          return { error: null };
        }
      })
    }
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
});

describe('create match wizard', () => {
  it('makes the court booked label clickable, styled, and keyboard operable', async () => {
    const user = userEvent.setup();
    await mount();
    for (const [labelText, initial] of [[en.matchCreate.fields.courtBooked, false]] as const) {
      const control = input(labelText);
      const label = control.closest('label');
      expect(label).not.toBeNull();
      expect(label?.htmlFor || control.id || label?.contains(control)).toBeTruthy();
      expect(control.checked).toBe(initial);
      await user.click(label!);
      expect(control.checked).toBe(!initial);
      control.focus();
      await user.keyboard(' ');
      expect(control.checked).toBe(initial);
    }
  });

  it('navigates forward/back and moves focus to each new step heading', async () => {
    const user = userEvent.setup();
    await mount();
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: oneGroup }));
    expect(screen.getByLabelText(en.matchCreate.invitees.search)).toBeTruthy();
    expect(stepLabel()).toBe(stepText('en', 2, en.matchCreate.steps.players));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    expect(document.activeElement).toBe(screen.getByLabelText(en.matchCreate.fields.community));
    expect(screen.getByLabelText(en.matchCreate.fields.venueName)).toBeTruthy();
  });

  it('validates required details on publish, localizes errors, associates them, and focuses first invalid input', async () => {
    const user = userEvent.setup();
    await mount('pt-BR');
    await attachPhoto(user, pt);
    await goReview(user, pt.matchCreate.next);
    await user.click(screen.getByRole('button', { name: pt.matchCreate.publish }));
    expect((await screen.findAllByText(pt.matchCreate.errors.required)).length).toBeGreaterThan(0);
    expect(
      screen.getByLabelText(new RegExp(pt.matchCreate.fields.date)).getAttribute('aria-invalid')
    ).toBe('true');
    expect(document.activeElement).toBe(
      screen.getByLabelText(new RegExp(pt.matchCreate.fields.date))
    );
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('applies authoritative level defaults, supports edits and disabling, and preserves edits across late options', async () => {
    const user = userEvent.setup();
    const refreshed = deferred<any>();
    mocks.options
      .mockResolvedValueOnce(options())
      .mockResolvedValueOnce(options())
      .mockReturnValueOnce(refreshed.promise);
    await mount();
    await user.click(button(en.matchCreate.next));
    const min = input(en.matchCreate.fields.minLevel);
    expect(min.value).toBe('2');
    await user.clear(min);
    await user.type(min, '2.5');
    await user.click(button(en.matchCreate.previous));
    await user.selectOptions(select(en.matchCreate.fields.community), idB);
    await user.click(button(en.matchCreate.next));
    const changedMin = input(en.matchCreate.fields.minLevel);
    await user.clear(changedMin);
    await user.type(changedMin, '3.5');
    refreshed.resolve(options(undefined, 1, 5));
    await waitFor(() => expect(input(en.matchCreate.fields.maxLevel).value).toBe('5'));
    expect(input(en.matchCreate.fields.minLevel).value).toBe('3.5');
    await user.click(screen.getByRole('radio', { name: en.matchCreate.players.anyLevel }));
    expect(screen.queryByLabelText(en.matchCreate.fields.minLevel)).toBeNull();
  });

  it('loads saved venues using the initial community-scoped RPC response', async () => {
    await mount();
    await waitFor(() =>
      expect(mocks.options).toHaveBeenCalledWith({ data: { community_id: idA } })
    );
    expect(
      select(en.matchCreate.fields.savedVenue).querySelectorAll('option').length
    ).toBeGreaterThan(1);
  });

  it('starts the draft in the community handed over by a scoped entry', async () => {
    await mount('en', idB);
    await waitFor(() =>
      expect(mocks.options).toHaveBeenCalledWith({ data: { community_id: idB } })
    );
    expect(mocks.options).not.toHaveBeenCalledWith({ data: { community_id: idA } });
    expect(select(en.matchCreate.fields.community).value).toBe(idB);
    expect(screen.getByText(/America\/Sao_Paulo/)).toBeTruthy();
  });

  it('falls back to the first membership when the handed-over community is not eligible', async () => {
    await mount('en', '99999999-9999-4999-8999-999999999999');
    await waitFor(() =>
      expect(mocks.options).toHaveBeenCalledWith({ data: { community_id: idA } })
    );
    expect(select(en.matchCreate.fields.community).value).toBe(idA);
  });

  it('ignores creation-options responses from an older community selection', async () => {
    const user = userEvent.setup();
    const stale = deferred<any>();
    const current = deferred<any>();
    mocks.options
      .mockResolvedValueOnce(options())
      .mockResolvedValueOnce(options())
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(current.promise);
    await mount();
    await user.selectOptions(select(en.matchCreate.fields.community), idB);
    await user.selectOptions(select(en.matchCreate.fields.community), idA);
    await user.click(button(en.matchCreate.next));
    current.resolve({
      ...options(),
      level_defaults: { min: 5, max: 6, level: 5.5 },
      saved_venues: []
    });
    await waitFor(() => expect(input(en.matchCreate.fields.minLevel).value).toBe('5'));
    stale.resolve({
      ...options(),
      level_defaults: { min: 1, max: 2, level: 1.5 },
      saved_venues: []
    });
    await waitFor(() => expect(input(en.matchCreate.fields.minLevel).value).toBe('5'));
    expect(input(en.matchCreate.fields.maxLevel).value).toBe('6');
  });

  it('clears venue/photo/invitees and resets defaults after community change, cleaning abandoned staging photo', async () => {
    const user = userEvent.setup();
    await mount();
    await attachPhoto(user);
    await user.selectOptions(
      select(en.matchCreate.fields.savedVenue),
      '33333333-3333-4333-8333-333333333333'
    );
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    mocks.search.mockResolvedValueOnce([
      makeMatchInvitee({
        user_id: '33333333-3333-4333-8333-333333333333',
        display_name: 'Pat Player'
      })
    ]);
    await user.type(screen.getByLabelText(en.matchCreate.invitees.search), 'player');
    expect(await screen.findByText('Pat Player')).toBeTruthy();
    await user.click(screen.getByText('Pat Player'));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.selectOptions(select(en.matchCreate.fields.community), idB);
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith({ data: { object_key: uploadedKeys[0] } })
    );
    expect(select(en.matchCreate.fields.savedVenue).value).toBe('');
    expect(screen.queryByRole('img')).toBeNull();
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    expect(input(en.matchCreate.fields.minLevel).value).toBe('2');
    expect(screen.queryByText('Pat Player')).toBeNull();
  });

  it('copies an authorized saved-venue photo into the event photo path without requiring an upload', async () => {
    const user = userEvent.setup();
    const savedVenueId = '33333333-3333-4333-8333-333333333333';
    const photoOptions = {
      ...options(),
      saved_venues: [
        {
          id: savedVenueId,
          name: 'Saved court',
          photo_path: 'community-venue-photos/source.jpg',
          maps_url: 'https://www.google.com/maps/place/SavedCourt'
        }
      ]
    };
    mocks.options.mockResolvedValueOnce(photoOptions).mockResolvedValueOnce(photoOptions);
    await mount();
    await user.selectOptions(select(en.matchCreate.fields.savedVenue), savedVenueId);
    await waitFor(() => expect(mocks.copy).toHaveBeenCalledOnce());
    expect(mocks.copy.mock.calls[0]?.[0].data).toMatchObject({
      community_id: idA,
      saved_venue_id: savedVenueId
    });
    await screen.findByRole('img', { name: en.matchCreate.fields.photo });
    await fillRequired(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(mocks.publish.mock.calls[0]?.[0].data.input.photo_path).toBe('staged/saved-venue.png');
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('publishes nothing offline and reports an unconfirmed lost response, replaying the same event id', async () => {
    const user = userEvent.setup();
    await mount();
    await attachPhoto(user);
    await fillRequired(user);
    await goReview(user);
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await user.click(button(en.matchCreate.publish));
    expect((await screen.findByRole('alert')).textContent).toBe(en.matchCreate.errors.offline);
    expect(mocks.publish).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    mocks.publish.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.click(button(en.matchCreate.publish));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(en.matchCreate.errors.unconfirmed)
    );
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(2));
    expect(mocks.publish.mock.calls[1]?.[0].data.event_id).toBe(
      mocks.publish.mock.calls[0]?.[0].data.event_id
    );
  });

  it('discards stale invitee search responses after a newer query resolves', async () => {
    const user = userEvent.setup();
    const old = deferred<ReturnType<typeof makeMatchInvitee>[]>();
    const fresh = deferred<ReturnType<typeof makeMatchInvitee>[]>();
    mocks.search.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    await mount();
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    const search = screen.getByLabelText(en.matchCreate.invitees.search);
    await user.type(search, 'old');
    await waitFor(() => expect(mocks.search).toHaveBeenCalledOnce());
    await user.clear(search);
    await user.type(search, 'new');
    fresh.resolve([
      makeMatchInvitee({
        user_id: '44444444-4444-4444-8444-444444444444',
        display_name: 'New result'
      })
    ]);
    await screen.findByText('New result');
    old.resolve([
      makeMatchInvitee({
        user_id: '55555555-5555-4555-8555-555555555555',
        display_name: 'Old result'
      })
    ]);
    await waitFor(() => expect(screen.queryByText('Old result')).toBeNull());
    expect(screen.getByText('New result')).toBeTruthy();
  });

  it('discards a stale photo upload and cleans its owned staging key', async () => {
    const user = userEvent.setup();
    const upload = deferred<string>();
    mocks.upload.mockReturnValueOnce(upload.promise);
    await mount();
    await user.upload(
      input(en.matchCreate.fields.photo),
      new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13])], 'stale.png', {
        type: 'image/png'
      })
    );
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
    const stagedKey = uploadedKeys[0];
    await user.selectOptions(select(en.matchCreate.fields.community), idB);
    upload.resolve('staged/stale.png');
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith({ data: { object_key: stagedKey } })
    );
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('renders a signed staged-photo preview and localized unavailable fallback', async () => {
    const user = userEvent.setup();
    await mount();
    await attachPhoto(user);
    const preview = await screen.findByRole('img', { name: en.matchCreate.fields.photo });
    expect(preview.getAttribute('src')).toBe('https://signed.test/photo');
    await user.click(screen.getByRole('button', { name: en.matchCreate.photo.remove }));
    mocks.sign.mockRejectedValueOnce(new Error('unavailable'));
    await user.upload(input(en.matchCreate.fields.photo), pngFixture());
    expect(await screen.findByText(en.matchCreate.photo.unavailable)).toBeTruthy();
  });

  it('resolves and decodes the signed review image', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    const preview = await screen.findByRole('img', { name: en.matchCreate.fields.photo });
    expect(preview.getAttribute('src')).toBe('https://signed.test/photo');
    Object.defineProperties(preview, {
      complete: { configurable: true, value: true },
      naturalWidth: { configurable: true, value: 640 }
    });
    fireEvent.load(preview);
    expect(preview.getAttribute('data-decoded')).toBe('true');
  });

  it('requires photo, supports replacement/removal cleanup, and disables publish until upload completes', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await goReview(user);
    const publish = button(en.matchCreate.publish);
    expect(publish.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    const firstKey = await attachPhoto(user);
    const replacementKey = await attachPhoto(user);
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith({ data: { object_key: firstKey } })
    );
    await user.click(screen.getByRole('button', { name: en.matchCreate.photo.remove }));
    await waitFor(() =>
      expect(mocks.remove).toHaveBeenCalledWith({ data: { object_key: replacementKey } })
    );
  });

  it('accepts zero and decimal informational prices, and exposes only supported currencies', async () => {
    const user = userEvent.setup();
    await mount();
    const price = input(en.matchCreate.fields.price);
    await user.clear(price);
    await user.type(price, '0');
    expect(price.value).toBe('0');
    await user.clear(price);
    await user.type(price, '12.50');
    expect(price.value).toBe('12.5');
    const currency = select(en.matchCreate.fields.currency);
    expect(
      within(currency)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['BRL', 'USD', 'EUR']);
    expect(within(currency).queryByRole('option', { name: 'GBP' })).toBeNull();
  });

  it('publishes zero and decimal informational prices with supported currencies, and clears disabled level bounds', async () => {
    const user = userEvent.setup();
    await mount();
    await user.clear(input(en.matchCreate.fields.price));
    await user.type(input(en.matchCreate.fields.price), '0');
    await user.selectOptions(select(en.matchCreate.fields.currency), 'BRL');
    await fillRequired(user);
    await attachPhoto(user);
    await user.click(button(en.matchCreate.next));
    await user.click(screen.getByRole('radio', { name: en.matchCreate.players.anyLevel }));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(mocks.publish.mock.calls[0]?.[0].data.input.price).toBe('0');
    expect(mocks.publish.mock.calls[0]?.[0].data.input.currency).toBe('BRL');
    expect(mocks.publish.mock.calls[0]?.[0].data.input.min_level).toBeNull();
    cleanup();
    vi.clearAllMocks();
    mocks.options.mockResolvedValue(options());
    mocks.search.mockResolvedValue([]);
    mocks.publish.mockResolvedValue({ event_id: 'published' });
    mocks.upload.mockResolvedValue('staged/photo.png');
    mocks.remove.mockResolvedValue(undefined);
    mocks.navigate.mockResolvedValue(undefined);
    uploadedKeys.length = 0;
    mocks.browserClient.mockReturnValue({
      auth: {
        getClaims: async () => ({
          data: { claims: { sub: '44444444-4444-4444-4444-444444444444' } }
        })
      },
      storage: {
        from: () => ({
          upload: async (key: string) => {
            uploadedKeys.push(key);
            return { error: null };
          }
        })
      }
    });
    await mount();
    await user.clear(input(en.matchCreate.fields.price));
    await user.type(input(en.matchCreate.fields.price), '12.50');
    await user.selectOptions(select(en.matchCreate.fields.currency), 'USD');
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(mocks.publish.mock.calls[0]?.[0].data.input.price).toBe('12.5');
    expect(mocks.publish.mock.calls[0]?.[0].data.input.currency).toBe('USD');
  });

  it('shows default cutoff instant with timezone and rejects cutoff at or after start', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.next }));
    expect(screen.getByText(/May 20, 2030, 5:30 PM · Europe\/Madrid/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.type(screen.getByLabelText(en.matchCreate.fields.cutoff), '2030-05-20T18:30');
    await goReview(user);
    await user.click(screen.getByRole('button', { name: en.matchCreate.publish }));
    expect(await screen.findByText(en.matchCreate.errors.invalidCutoff)).toBeTruthy();
    const cutoff = input(new RegExp(en.matchCreate.fields.cutoff));
    await user.clear(cutoff);
    await user.type(cutoff, '2030-05-20T18:31');
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    expect(await screen.findByText(en.matchCreate.errors.invalidCutoff)).toBeTruthy();
  });

  it('accepts a custom community-local cutoff strictly before start and sends its authoritative instant', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await user.type(screen.getByLabelText(en.matchCreate.fields.cutoff), '2030-05-20T17:00');
    await goReview(user);
    await user.click(screen.getByRole('button', { name: en.matchCreate.publish }));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(mocks.publish.mock.calls[0]?.[0].data.input.cutoff_at).toBe('2030-05-20T15:00:00.000Z');
  });

  it('prevents duplicate submits, reuses event UUID on retry, retains form after localized failure, then navigates on success', async () => {
    const user = userEvent.setup();
    const first = deferred<any>();
    mocks.publish
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce(new Error('MATCH_PUBLISH_FAILED'))
      .mockResolvedValueOnce({ event_id: 'published' });
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    const publishButton = button(en.matchCreate.publish);
    await user.click(publishButton);
    await user.click(publishButton);
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(publishButton.disabled).toBe(true);
    first.resolve({ event_id: 'success' });
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
    mocks.navigate.mockClear();
    await user.click(publishButton);
    await screen.findByText(en.matchCreate.errors.publishFailed);
    const firstId = mocks.publish.mock.calls[0]?.[0].data.event_id;
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    await user.click(screen.getByRole('button', { name: en.matchCreate.previous }));
    expect(input(en.matchCreate.fields.venueName).value).toBe('Court Central');
    await goReview(user);
    const retryButton = screen.getByRole('button', { name: en.matchCreate.publish });
    await user.click(retryButton);
    expect(mocks.publish.mock.calls.at(-1)?.[0].data.event_id).toBe(firstId);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
  });

  it('localizes the match publication quota without displaying a database code', async () => {
    const user = userEvent.setup();
    mocks.publish.mockRejectedValueOnce(new Error('MATCH_EVENT_CREATE_RATE_LIMITED'));
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    expect(await screen.findByText(en.matchCreate.errors.rateLimited)).toBeTruthy();
    expect(screen.queryByText('MATCH_EVENT_CREATE_RATE_LIMITED')).toBeNull();
  });

  it('says why when the server refuses a range that excludes the organizer', async () => {
    const user = userEvent.setup();
    mocks.publish.mockRejectedValueOnce(new Error('MATCH_LEVEL_EXCLUDES_ORGANIZER'));
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    expect(await screen.findByText(en.matchCreate.errors.levelExcludesOrganizer)).toBeTruthy();
  });

  it('publishes corrected details after a rejection with a fresh publication identity', async () => {
    const user = userEvent.setup();
    mocks.publish
      .mockRejectedValueOnce(new Error('MATCH_PUBLISH_FAILED'))
      .mockResolvedValueOnce({ event_id: 'ok' });
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await screen.findByText(en.matchCreate.errors.publishFailed);
    const rejectedId = mocks.publish.mock.calls[0]?.[0].data.event_id;
    await user.click(button(en.matchCreate.previous));
    await user.click(button(en.matchCreate.previous));
    await user.click(button(en.matchCreate.previous));
    await user.clear(input(en.matchCreate.fields.venueName));
    await user.type(input(en.matchCreate.fields.venueName), 'Corrected court');
    await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(2));
    expect(mocks.publish.mock.calls[1]?.[0].data.event_id).not.toBe(rejectedId);
    expect(mocks.publish.mock.calls[1]?.[0].data.input.venue_name).toBe('Corrected court');
  });

  it('keeps a replacement photo bound after failed publication', async () => {
    const user = userEvent.setup();
    mocks.publish
      .mockRejectedValueOnce(new Error('MATCH_PUBLISH_FAILED'))
      .mockResolvedValueOnce({ event_id: 'ok' });
    await mount();
    await fillRequired(user);
    const originalPhoto = await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await screen.findByText(en.matchCreate.errors.publishFailed);
    await user.click(button(en.matchCreate.previous));
    await user.click(button(en.matchCreate.previous));
    await user.click(button(en.matchCreate.previous));
    const replacementPhoto = await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(2));
    expect(mocks.publish.mock.calls[1]?.[0].data.input.photo_path).toBe(replacementPhoto);
    expect(mocks.remove).toHaveBeenCalledWith({ data: { object_key: originalPhoto } });
    expect(mocks.remove).not.toHaveBeenCalledWith({ data: { object_key: replacementPhoto } });
  });

  it('binds a saved-venue photo to the refreshed event identity after a failed publication', async () => {
    const user = userEvent.setup();
    const savedVenueId = '33333333-3333-4333-8333-333333333333';
    const photoOptions = {
      ...options(),
      saved_venues: [
        {
          id: savedVenueId,
          name: 'Saved court',
          photo_path: 'community-venue-photos/source.jpg',
          maps_url: 'https://www.google.com/maps/place/SavedCourt'
        }
      ]
    };
    mocks.options.mockResolvedValueOnce(photoOptions).mockResolvedValueOnce(photoOptions);
    mocks.publish
      .mockRejectedValueOnce(new Error('MATCH_PUBLISH_FAILED'))
      .mockResolvedValueOnce({ event_id: 'ok' });
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await screen.findByText(en.matchCreate.errors.publishFailed);
    const rejectedEventId = mocks.publish.mock.calls[0]?.[0].data.event_id;

    await user.click(button(en.matchCreate.previous));
    await user.click(button(en.matchCreate.previous));
    await user.click(button(en.matchCreate.previous));
    await user.selectOptions(select(en.matchCreate.fields.savedVenue), savedVenueId);
    await waitFor(() => expect(mocks.copy).toHaveBeenCalledOnce());
    const copiedEventId = mocks.copy.mock.calls[0]?.[0].data.event_id;
    expect(copiedEventId).not.toBe(rejectedEventId);
    await screen.findByRole('img', { name: en.matchCreate.fields.photo });

    await goReview(user);
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(2));
    expect(mocks.publish.mock.calls[1]?.[0].data.event_id).toBe(copiedEventId);
    expect(mocks.publish.mock.calls[1]?.[0].data.input.photo_path).toBe('staged/saved-venue.png');
  });

  it('renders localized community discovery empty state and avoids unsupported controls or raw enum identifiers', async () => {
    mocks.options.mockResolvedValueOnce(options([], null, null));
    render(
      <I18nextProvider i18n={createI18n('es')}>
        <CreateMatchPage />
      </I18nextProvider>
    );
    expect(await screen.findByText(es.matchCreate.noCommunities)).toBeTruthy();
    expect(screen.getByRole('heading', { name: es.matchCreate.title })).toBeTruthy();
    expect(screen.queryByText('Create match')).toBeNull();
    expect(
      screen.getByRole('link', { name: es.matchCreate.discoverCommunities }).getAttribute('href')
    ).toBe('/onboarding/community');
    expect(
      screen.queryByText(
        /ranked|league|filter|pay now|book now|register|PREDEFINED_TEAMS|POST_MATCH_TEAMS/i
      )
    ).toBeNull();
  });

  it('distinguishes options failure from an empty membership state', async () => {
    mocks.options.mockRejectedValueOnce(new Error('offline'));
    render(
      <I18nextProvider i18n={createI18n('en')}>
        <CreateMatchPage />
      </I18nextProvider>
    );
    expect(await screen.findByText(en.matchCreate.errors.optionsUnavailable)).toBeTruthy();
    expect(screen.queryByText(en.matchCreate.noCommunities)).toBeNull();
  });

  it('retries a failed scoped options request without clearing current form selections', async () => {
    const user = userEvent.setup();
    const failedRequest = deferred<any>();
    mocks.options
      .mockResolvedValueOnce(options())
      .mockResolvedValueOnce(options())
      .mockReturnValueOnce(failedRequest.promise)
      .mockResolvedValueOnce(options(undefined, 1, 5));
    await mount();

    await user.selectOptions(select(en.matchCreate.fields.community), idB);
    await waitFor(() => expect(mocks.options).toHaveBeenCalledTimes(3));
    await user.type(input(en.matchCreate.fields.venueName), 'Current court');
    await user.type(input(en.matchCreate.fields.price), '12.50');
    failedRequest.reject(new Error('offline'));

    expect(await screen.findByText(en.matchCreate.errors.optionsUnavailable)).toBeTruthy();
    await user.click(button(en.matches.retry));
    await waitFor(() => expect(mocks.options).toHaveBeenCalledTimes(4));
    await waitFor(() =>
      expect(screen.queryByText(en.matchCreate.errors.optionsUnavailable)).toBeNull()
    );
    expect(mocks.options.mock.calls[3]?.[0]).toEqual({ data: { community_id: idB } });
    expect(input(en.matchCreate.fields.venueName).value).toBe('Current court');
    expect(input(en.matchCreate.fields.price).value).toBe('12.5');
  });
});

const copies = { en, 'pt-BR': pt, es } as const;
const stepText = (locale: keyof typeof copies, current: number, label: string) =>
  `${copies[locale].matchCreate.stepOf
    .replace('{{current}}', String(current))
    .replace('{{total}}', '4')} · ${label}`;
const stepLabel = () => document.querySelector('main [aria-current="step"]')?.textContent;
const oneGroup = en.matchCreate.players.formatGroups_one
  .replace('{{count}}', '1')
  .replace('{{places}}', '4');

describe('create match wizard — Clubhouse structure (wHaAb, vAxZh, b5RR4, RDV2r)', () => {
  const actionBar = () => {
    // Stepper (bars and label) sits in the content column, which the action bar follows.
    const bar =
      document.querySelector('main [data-step-state]')?.parentElement?.parentElement?.parentElement
        ?.nextElementSibling;
    if (!bar) throw new Error('Missing action bar');
    return bar;
  };

  it('renders the four-step progress with the current step, in order, and a localized step label', async () => {
    const user = userEvent.setup();
    await mount();
    const states = () =>
      Array.from(
        document.querySelectorAll('main [aria-hidden="true"] > [data-step-state]'),
        (node) => node.getAttribute('data-step-state')
      );
    expect(states()).toEqual(['current', 'todo', 'todo', 'todo']);
    expect(stepLabel()).toBe(stepText('en', 1, en.matchCreate.steps.details));
    await user.click(button(en.matchCreate.next));
    expect(states()).toEqual(['done', 'current', 'todo', 'todo']);
    expect(stepLabel()).toBe(stepText('en', 2, en.matchCreate.steps.players));
    await user.click(button(en.matchCreate.next));
    expect(states()).toEqual(['done', 'done', 'current', 'todo']);
    expect(stepLabel()).toBe(stepText('en', 3, en.matchCreate.steps.teams));
    await user.click(button(en.matchCreate.next));
    expect(states()).toEqual(['done', 'done', 'done', 'current']);
    expect(stepLabel()).toBe(stepText('en', 4, en.matchCreate.steps.review));
  });

  it.each(['pt-BR', 'es'] as const)('localizes step progress and actions in %s', async (locale) => {
    const user = userEvent.setup();
    await mount(locale);
    const copy = copies[locale].matchCreate;
    expect(stepLabel()).toBe(stepText(locale, 1, copy.steps.details));
    expect(button(copy.cancel)).toBeTruthy();
    await user.click(button(copy.next));
    expect(stepLabel()).toBe(stepText(locale, 2, copy.steps.players));
    expect(button(copy.previous)).toBeTruthy();
    expect(button(copy.previousStep)).toBeTruthy();
  });

  it('keeps the same keys for the new wizard copy in en, pt-BR and es', () => {
    for (const copy of [en, pt, es].map((locale) => locale.matchCreate)) {
      for (const key of ['cancel', 'previousStep', 'stepOf', 'readyTitle'] as const)
        expect(copy[key]).toBeTruthy();
      expect(Object.keys(copy.reviewRows).sort()).toEqual(
        ['level', 'teams', 'when', 'where', 'yes'].sort()
      );
      expect(copy.stepOf).toContain('{{current}}');
      expect(copy.stepOf).toContain('{{total}}');
    }
    expect('subtitle' in en.matchCreate).toBe(false);
  });

  it('owns a sticky action bar after the content: Cancel+Continue, Back+Continue, Back+Publish', async () => {
    const user = userEvent.setup();
    await mount();
    const order = () => Array.from(actionBar().querySelectorAll('button'), (b) => b.textContent);
    expect(actionBar().querySelectorAll('button')).toHaveLength(2);
    expect(order()).toEqual([en.matchCreate.cancel, en.matchCreate.next]);
    await user.click(button(en.matchCreate.next));
    expect(order()).toEqual([en.matchCreate.previous, en.matchCreate.next]);
    await user.click(button(en.matchCreate.next));
    expect(order()).toEqual([en.matchCreate.previous, en.matchCreate.next]);
    await user.click(button(en.matchCreate.next));
    expect(order()).toEqual([en.matchCreate.previous, en.matchCreate.publish]);
  });

  it('cancels back to the matches list from the first step and links the top bar to it', async () => {
    const user = userEvent.setup();
    await mount();
    expect(document.querySelector('main header a')?.getAttribute('href')).toBe('/matches');
    await user.click(button(en.matchCreate.cancel));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/matches' });
  });

  it('steps back from the top bar chevron and keeps the draft between steps', async () => {
    const user = userEvent.setup();
    await mount();
    await user.type(input(en.matchCreate.fields.venueName), 'Draft court');
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.previousStep));
    expect(stepLabel()).toBe(stepText('en', 2, en.matchCreate.steps.players));
    await user.click(button(en.matchCreate.previous));
    expect(input(en.matchCreate.fields.venueName).value).toBe('Draft court');
    expect(screen.getByRole('heading', { level: 1, name: en.matchCreate.title })).toBeTruthy();
  });

  it('keeps Details field order: community, schedule, time and price, currency, venue, notes, cutoff, photo', async () => {
    await mount();
    const captions = Array.from(document.querySelectorAll('main label'), (label) =>
      Array.from(label.childNodes)
        .find((node) => node.nodeType === Node.TEXT_NODE)
        ?.textContent?.trim()
    ).filter(Boolean);
    const f = en.matchCreate.fields;
    expect(captions).toEqual([
      f.community,
      f.date,
      f.startTime,
      f.price,
      f.currency,
      f.savedVenue,
      f.venueName,
      f.mapsUrl,
      f.courtNotes,
      f.duration,
      f.notes,
      f.courtBooked,
      f.paymentNote,
      f.cutoff,
      f.photo
    ]);
  });

  it('renders team mode as two segmented radios only, never predefined-team pair pickers (D6)', async () => {
    const user = userEvent.setup();
    await mount();
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    const radios = screen.getAllByRole('radio');
    const checked = () => radios.map((radio) => radio.getAttribute('aria-checked') === 'true');
    expect(radios.map((radio) => radio.textContent)).toEqual([
      en.matches.teamMode.POST_MATCH_TEAMS,
      en.matches.teamMode.PREDEFINED_TEAMS
    ]);
    expect(checked()).toEqual([true, false]);
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryByText(/pair|open spot/i)).toBeNull();
    expect(document.activeElement).toBe(radios[0]);
    await user.click(radios[1]!);
    expect(checked()).toEqual([false, true]);
  });

  it('presents the review as a definition list in frame order with a ready-to-publish heading', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await goReview(user);
    expect(screen.getByRole('heading', { level: 2, name: en.matchCreate.readyTitle })).toBeTruthy();
    const labels = Array.from(document.querySelectorAll('main dl dt'), (node) => node.textContent);
    expect(labels).toEqual([
      en.matchCreate.reviewRows.when,
      en.matchCreate.fields.cutoff,
      en.matchCreate.reviewRows.where,
      en.matchCreate.fields.type,
      en.matchCreate.fields.visibility,
      en.matchCreate.reviewRows.level,
      en.matchCreate.reviewRows.teams,
      en.matchCreate.invitees.selected
    ]);
    expect(screen.getByText('Court Central')).toBeTruthy();
    expect(screen.getByText(en.matchCreate.informationalOnly)).toBeTruthy();
    expect(button(en.matchCreate.publish).disabled).toBe(false);
  });

  it('shows search results as full-row buttons and selected invitees as an accessible list with remove chips', async () => {
    const user = userEvent.setup();
    mocks.search.mockResolvedValue([makeMatchInvitee({ display_name: 'Ana Martínez' })]);
    await mount();
    await user.click(button(en.matchCreate.next));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    await user.type(input(en.matchCreate.invitees.search), 'Ana');
    await user.click(await screen.findByRole('button', { name: 'Ana Martínez' }));
    const list = screen.getByRole('list', { name: en.matchCreate.invitees.selected });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('AM')).toBeTruthy();
    await user.click(within(list).getByRole('button', { name: en.matchCreate.invitees.remove }));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});

describe('create match wizard — Base UI controls (wHaAb, vAxZh)', () => {
  const radio = (name: string) => screen.getByRole('radio', { name });
  const checked = (name: string) => radio(name).getAttribute('aria-checked') === 'true';

  it('selects the match type with a keyboard-operable segmented control, Friendly first', async () => {
    const user = userEvent.setup();
    await mount();
    const group = screen.getByRole('radiogroup', { name: en.matchCreate.fields.type });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((item) => item.textContent)
    ).toEqual([en.matches.type.friendly, en.matches.type.competitive]);
    expect(checked(en.matches.type.friendly)).toBe(true);
    radio(en.matches.type.friendly).focus();
    await user.keyboard('{ArrowRight}');
    expect(checked(en.matches.type.competitive)).toBe(true);
    expect(screen.getByRole('switch', { name: en.matches.competition.ranked })).toBeTruthy();
  });

  it('keeps suggested days and the date input in sync as one date field', async () => {
    const user = userEvent.setup();
    await mount();
    const days = within(
      screen.getByRole('radiogroup', { name: en.matchCreate.helpers.suggestedDays })
    ).getAllByRole('radio');
    expect(days).toHaveLength(3);
    expect(days.every((day) => day.getAttribute('aria-checked') === 'false')).toBe(true);
    await user.click(days[1]!);
    const date = input(en.matchCreate.fields.date);
    expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(days[1]!.getAttribute('aria-checked')).toBe('true');
    await user.clear(date);
    await user.type(date, '2030-05-20');
    expect(days.every((day) => day.getAttribute('aria-checked') === 'false')).toBe(true);
  });

  it('keeps Format presets and the maximum registrations input as one synchronized field', async () => {
    const user = userEvent.setup();
    await mount();
    await user.click(button(en.matchCreate.next));
    const maximum = input(en.matchCreate.fields.maximumRegistrations);
    const twoGroups = en.matchCreate.players.formatGroups_other
      .replace('{{count}}', '2')
      .replace('{{places}}', '8');
    expect(checked(oneGroup)).toBe(false);
    await user.click(radio(twoGroups));
    expect(maximum.value).toBe('8');
    await user.clear(maximum);
    await user.type(maximum, '10');
    expect(radio(twoGroups).getAttribute('aria-checked')).toBe('false');
    for (const label of [oneGroup, twoGroups])
      expect(radio(label).getAttribute('aria-checked')).toBe('false');
    await user.clear(maximum);
    expect(maximum.value).toBe('');
  });

  it('maps Registration to the real visibility values and publishes them with the cap', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await user.click(button(en.matchCreate.next));
    const registration = screen.getByRole('radiogroup', {
      name: en.matchCreate.players.registration
    });
    expect(
      within(registration)
        .getAllByRole('radio')
        .map((item) => item.textContent)
    ).toEqual([
      en.matchCreate.players.registrationOptions.community_open,
      en.matchCreate.players.registrationOptions.invite_only
    ]);
    await user.click(radio(en.matchCreate.players.registrationOptions.invite_only));
    expect(screen.getByText(en.matchCreate.players.registrationHelp.invite_only)).toBeTruthy();
    await user.click(
      radio(
        en.matchCreate.players.formatGroups_one.replace('{{count}}', '1').replace('{{places}}', '4')
      )
    );
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(mocks.publish.mock.calls[0]?.[0].data.input).toMatchObject({
      visibility: 'invite_only',
      maximum_registrations: 4,
      min_level: 2,
      max_level: 4
    });
  });

  it('switches level range between any, the suggested range and a custom range', async () => {
    const user = userEvent.setup();
    await mount();
    await user.click(button(en.matchCreate.next));
    expect(checked('2.0–4.0')).toBe(true);
    await user.click(radio(en.matchCreate.players.customRange));
    expect(checked(en.matchCreate.players.customRange)).toBe(true);
    expect(input(en.matchCreate.fields.minLevel).value).toBe('2');
    await user.click(radio(en.matchCreate.players.anyLevel));
    expect(screen.queryByLabelText(en.matchCreate.fields.minLevel)).toBeNull();
    await user.click(radio('2.0–4.0'));
    expect(input(en.matchCreate.fields.minLevel).value).toBe('2');
    expect(input(en.matchCreate.fields.maxLevel).value).toBe('4');
  });

  it("says the range has to include the organizer's level and blocks one that does not", async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await user.click(button(en.matchCreate.next));
    const help = en.matchCreate.players.levelRangeHelp.replace('{{level}}', '3.0');
    expect(screen.getByText(help)).toBeTruthy();
    const min = input(en.matchCreate.fields.minLevel);
    await user.clear(min);
    await user.type(min, '3.5');
    // Not while the range is still being typed, including the move to the other end.
    await user.tab();
    const max = input(en.matchCreate.fields.maxLevel);
    expect(document.activeElement).toBe(max);
    expect(screen.queryByText(en.matchCreate.errors.levelExcludesOrganizer)).toBeNull();
    await user.tab();
    // One line for the whole range, describing both ends.
    const message = screen.getByText(en.matchCreate.errors.levelExcludesOrganizer);
    for (const end of [min, max]) {
      expect(end.getAttribute('aria-invalid')).toBe('true');
      expect(end.getAttribute('aria-describedby')).toContain(message.id);
    }
    expect(max.compareDocumentPosition(message)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(stepLabel()).toBe(stepText('en', 2, en.matchCreate.steps.players)));
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('does not limit the range of an organizer without a level', async () => {
    mocks.options.mockResolvedValue(
      makeMatchCreationOptions({
        ...options(),
        level_defaults: { min: null, max: null, level: null }
      })
    );
    const user = userEvent.setup();
    await mount();
    await user.click(button(en.matchCreate.next));
    await user.click(radio(en.matchCreate.players.customRange));
    await user.type(input(en.matchCreate.fields.minLevel), '6');
    await user.type(input(en.matchCreate.fields.maxLevel), '7');
    expect(screen.queryByText(en.matchCreate.errors.levelExcludesOrganizer)).toBeNull();
    expect(screen.queryByText(/has to include your level/)).toBeNull();
  });

  it('returns a publish-time level error to the Players step and focuses its control', async () => {
    const user = userEvent.setup();
    await mount();
    await fillRequired(user);
    await attachPhoto(user);
    await user.click(button(en.matchCreate.next));
    const min = input(en.matchCreate.fields.minLevel);
    await user.clear(min);
    await user.type(min, '6');
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(stepLabel()).toBe(stepText('en', 2, en.matchCreate.steps.players)));
    expect(mocks.publish).not.toHaveBeenCalled();
    const invalidMin = input(new RegExp(`^${en.matchCreate.fields.minLevel}`));
    expect(document.activeElement).toBe(invalidMin);
    expect(invalidMin.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(en.matchCreate.errors.invalidLevelRange)).toBeTruthy();
  });

  it('goes to Details first when both steps own invalid fields', async () => {
    const user = userEvent.setup();
    await mount();
    await attachPhoto(user);
    await user.click(button(en.matchCreate.next));
    const min = input(en.matchCreate.fields.minLevel);
    await user.clear(min);
    await user.type(min, '6');
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.next));
    await user.click(button(en.matchCreate.publish));
    await waitFor(() => expect(stepLabel()).toBe(stepText('en', 1, en.matchCreate.steps.details)));
    expect(document.activeElement).toBe(input(new RegExp(`^${en.matchCreate.fields.date}`)));
  });
});
