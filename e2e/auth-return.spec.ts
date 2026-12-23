import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { testMailpitUrl, testSupabaseConfig } from './test-supabase-config';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { submitAndWaitForAuthDestination, waitForHydratedPage } from './auth-helpers';

type LocaleCopy = {
  title: string;
  signOut: string;
  googleSignInError: string;
  signInWithGoogle: string;
  auth: {
    loginEmailLabel: string;
    loginPasswordLabel: string;
    loginSubmit: string;
    signupSubmit: string;
    signupLink: string;
    signupPasswordLabel: string;
    emailAddress: string;
    welcomeTitle: string;
    inviteConfirmTitle: string;
    inviteConfirm: string;
    inviteSwitchConfirm: string;
    inviteCancel: string;
  };
  onboarding: {
    name: string;
    side: string;
    preciseLevel: string;
    sideEitherShort: string;
    sideRightShort: string;
    save: string;
  };
  communityOnboarding: { skip: string };
  matches: {
    detail: {
      title: string;
      barTitle: string;
      shareUrl: string;
      visibility: { community_open: string };
    };
  };
  matchCreate: {
    title: string;
    next: string;
    readyTitle: string;
    publish: string;
    fields: { date: string; startTime: string; venueName: string; mapsUrl: string; photo: string };
    photo: { remove: string };
  };
};

const en: LocaleCopy = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);

// Local coverage: deep-link preservation for email/password flows and callback error fallbacks.
// Real Google OAuth needs live credentials (commented out in supabase/config.toml) and stays a
// manual QA step; the callback's cookie forwarding and routing are unit tested in
// test/auth.callback.test.ts with a mocked exchangeCodeForSession instead of provider mocks.

const PASSWORD = 'Password123!';
const BASE_URL = 'http://127.0.0.1:4173';

function uniqueEmail(): string {
  return `e2e-return-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@test.local`;
}

async function register(page: Page, email: string, loginUrl = '/login'): Promise<void> {
  await page.goto(loginUrl);
  await waitForHydratedPage(page);
  // Registration is reached ONLY through the real "Create account" link on the Welcome
  // screen: /login itself never renders a signup form.
  await page.getByRole('link', { name: en.auth.signupLink }).click();
  await expect(page).toHaveURL(/\/onboarding\/account/);
  await waitForHydratedPage(page);
  const signupEmail = page.locator('#signup-email');
  await expect(signupEmail).toBeEnabled();
  await signupEmail.fill(email);
  await page.getByLabel(en.auth.signupPasswordLabel, { exact: true }).fill(PASSWORD);
  // PAF-73 return-path closure: the protected gate now carries the normalized next through
  // the onboarding redirect, so the default sign-up destination is /onboarding?next=%2Fdashboard.
  await submitAndWaitForAuthDestination(page, /\/onboarding(\?.*)?$/, () =>
    page.getByRole('button', { name: en.auth.signupSubmit }).click()
  );
  await waitForHydratedPage(page);
  expect(new URL(page.url()).pathname).toBe('/onboarding');
}

async function signIn(page: Page, email: string): Promise<void> {
  await waitForHydratedPage(page);
  await page.getByLabel(en.auth.loginEmailLabel).fill(email);
  await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(PASSWORD);
  await submitAndWaitForAuthDestination(page, /\/dashboard$/, () =>
    page.getByRole('button', { name: en.auth.loginSubmit }).click()
  );
}

async function createOnboardedUser(page: Page, email: string, name: string): Promise<void> {
  await register(page, email);
  await page.getByLabel(en.onboarding.name).fill(name);
  await page.getByLabel(en.onboarding.preciseLevel).fill('3.0');
  await page.getByRole('radio', { name: en.onboarding.sideEitherShort }).check();
  await page.getByRole('button', { name: en.onboarding.save }).click();
  await expect(page).toHaveURL(/\/onboarding\/community(\?.*)?$/);
  await waitForHydratedPage(page);
  await page.getByRole('button', { name: en.communityOnboarding.skip }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForHydratedPage(page);
  await page.goto('/me');
  await waitForHydratedPage(page);
  await page.getByRole('button', { name: en.signOut }).click();
  await expect(page.getByRole('heading', { name: en.auth.welcomeTitle })).toBeVisible();
}

async function inspectNativeCredentialForm(
  page: Page,
  pathname: string,
  submitName: string
): Promise<void> {
  await page.goto(pathname);
  await expect(page.locator('input[name="email"]')).toBeDisabled();
  await expect(page.locator('input[name="password"]')).toBeDisabled();
  await expect(page.getByRole('button', { name: submitName })).toBeDisabled();

  const formState = await page.locator('form').evaluate((element) => {
    if (!(element instanceof HTMLFormElement)) throw new Error('expected a native form');
    const controls = Array.from(element.querySelectorAll<HTMLInputElement>('input[name]'));
    for (const control of controls) {
      control.value = control.name === 'email' ? 'credential-leak@example.test' : 'secret-password';
    }
    return {
      method: element.method,
      fields: controls.map((control) => ({ name: control.name, disabled: control.disabled })),
      submittedKeys: Array.from(new FormData(element).keys())
    };
  });
  expect(formState.method).toBe('get');
  expect(formState.fields.every(({ disabled }) => disabled)).toBe(true);
  expect(formState.submittedKeys).toEqual([]);

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.locator('form').evaluate((element) => {
      if (!(element instanceof HTMLFormElement)) throw new Error('expected a native form');
      element.requestSubmit();
    })
  ]);
  const submittedUrl = new URL(page.url());
  expect(submittedUrl.pathname).toBe(pathname);
  expect(submittedUrl.searchParams.has('email')).toBe(false);
  expect(submittedUrl.searchParams.has('password')).toBe(false);
  expect(submittedUrl.href).not.toContain('credential-leak@example.test');
  expect(submittedUrl.href).not.toContain('secret-password');
}

test('SSR login and signup forms cannot put credentials in a native GET without JavaScript', async ({
  browser
}) => {
  const context = await browser.newContext({ baseURL: BASE_URL, javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await inspectNativeCredentialForm(page, '/login', en.auth.loginSubmit);
    await inspectNativeCredentialForm(page, '/onboarding/account', en.auth.signupSubmit);
  } finally {
    await context.close();
  }
});

test('an active account is named before an invitation can replace its session', async ({
  page
}) => {
  const email = uniqueEmail();
  await createOnboardedUser(page, email, 'Invite Keeper');
  await signIn(page, email);
  await page.goto('/auth/callback?token_hash=unverified-invite&type=invite');
  await expect(page).toHaveURL(/\/auth\/confirm-invite$/);
  await expect(page.getByRole('alert')).toContainText(email);
  await expect(page.getByRole('button', { name: en.auth.inviteSwitchConfirm })).toBeVisible();
  await waitForHydratedPage(page);
  await page.getByText(en.auth.inviteCancel, { exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('#home-greeting').filter({ hasText: 'Invite' })).toBeVisible();
});

// ---------------------------------------------------------------------------
// PAF-76: the real shared-link return journeys. A public community_open event is
// published through the UI; its canonical share URL must land an authenticated
// viewer on the exact event after password sign-in, after the OAuth callback
// path, and after a full fresh signup through both onboarding stages.
// ---------------------------------------------------------------------------

const MAILPIT_URL = testMailpitUrl();

function localSupabaseConfig() {
  return testSupabaseConfig();
}

const supabaseConfig = localSupabaseConfig();

type MatchActor = {
  id: string;
  email: string;
  displayName: string;
  client: SupabaseClient;
};

async function createMatchActor(label: string): Promise<MatchActor> {
  const bootstrap = createClient(supabaseConfig.url, supabaseConfig.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const email = `return-match-${crypto.randomUUID()}@test.local`;
  const signup = await bootstrap.auth.signUp({ email, password: PASSWORD });
  if (signup.error || !signup.data.session || !signup.data.user)
    throw new Error(`Could not create local E2E actor: ${signup.error?.message ?? 'no session'}`);
  const client = createClient(supabaseConfig.url, supabaseConfig.key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const session = await client.auth.setSession(signup.data.session);
  if (session.error) throw session.error;
  const displayName = `${label} ${crypto.randomUUID().slice(0, 8)}`;
  const onboarded = await client.rpc('onboard_player', {
    p_display_name: displayName,
    p_preferred_side: 'EITHER',
    p_initial_level: 3.2
  });
  if (onboarded.error) throw onboarded.error;
  return { id: signup.data.user.id, email, displayName, client };
}

/** A real, decodable 1x1 PNG — valid magic bytes and a real browser image. */
const VENUE_PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function futureDate(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function publishSharedMatch(page: Page, venue: string): Promise<void> {
  await page.goto('/matches/create');
  await waitForHydratedPage(page);
  await expect(page.getByRole('heading', { name: en.matchCreate.title })).toBeVisible();
  await page.getByLabel(en.matchCreate.fields.date).fill(futureDate(3));
  await page.getByLabel(en.matchCreate.fields.startTime).fill('19:30');
  await page.getByLabel(en.matchCreate.fields.venueName).fill(venue);
  await page
    .getByLabel(en.matchCreate.fields.mapsUrl)
    .fill('https://www.google.com/maps/place/?q=place_id:share-court');
  await page
    .getByLabel(en.matchCreate.fields.photo)
    .setInputFiles({ name: 'venue.png', mimeType: 'image/png', buffer: VENUE_PHOTO });
  await expect(page.getByRole('button', { name: en.matchCreate.photo.remove })).toBeVisible({
    timeout: 15_000
  });
  for (let step = 0; step < 3; step += 1)
    await page.getByRole('button', { name: en.matchCreate.next }).click();
  await expect(page.getByRole('heading', { name: en.matchCreate.readyTitle })).toBeVisible();
  await page.getByRole('button', { name: en.matchCreate.publish }).click();
  await expect(page).toHaveURL(/\/matches$/);
  await waitForHydratedPage(page);
  await expect(page.getByRole('link', { name: venue, exact: true })).toBeVisible();
}

/** Local GoTrue magic link bound to the browser's real PKCE challenge: the Google provider
 * hop is the only step replaced; the code issuance and the /auth/callback exchange are real. */
async function requestMagicLinkToken(email: string, codeChallenge: string): Promise<string> {
  const otp = await fetch(`${supabaseConfig.url}/auth/v1/otp`, {
    method: 'POST',
    headers: { apikey: supabaseConfig.key, 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      create_user: false,
      code_challenge: codeChallenge,
      code_challenge_method: 's256'
    })
  });
  expect(otp.status).toBe(200);
  const asRecord = (value: unknown): Record<string, unknown> | null => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    return Object.fromEntries(Object.entries(value));
  };
  const asString = (value: unknown): string => (typeof value === 'string' ? value : '');
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const box = asRecord(await (await fetch(`${MAILPIT_URL}/api/v1/messages`)).json());
    const messages = Array.isArray(box?.['messages']) ? box['messages'] : [];
    for (const candidate of messages) {
      const record = asRecord(candidate);
      const to = Array.isArray(record?.['To']) ? record['To'] : [];
      const addressed = to.some((recipient) => asRecord(recipient)?.['Address'] === email);
      if (!addressed) continue;
      const detail = asRecord(
        await (await fetch(`${MAILPIT_URL}/api/v1/message/${String(record!['ID'])}`)).json()
      );
      const body = `${asString(detail?.['HTML'])}\n${asString(detail?.['Text'])}`;
      const token = body.match(/token=([A-Za-z0-9_-]+)/)?.[1];
      if (token) return token;
    }
  }
  throw new Error('Local Mailpit did not deliver the magic link');
}

test.describe.serial('shared match link returns to the exact event', () => {
  const shared: {
    creator?: MatchActor;
    eventId?: string;
    venue?: string;
    context?: BrowserContext;
    page?: Page;
  } = {};

  test.beforeAll(async ({ browser }) => {
    shared.creator = await createMatchActor('Share Host');
    const created = await shared.creator.client.rpc('create_community', {
      p_name: `Share circle ${crypto.randomUUID().slice(0, 8)}`,
      p_visibility: 'public',
      p_join_policy: 'instant'
    });
    if (created.error || typeof created.data !== 'string')
      throw created.error ?? new Error('Share community fixture failed');
    shared.context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      serviceWorkers: 'block'
    });
    shared.page = await shared.context.newPage();
    await shared.page
      .context()
      .addCookies([{ name: 'locale', value: 'en', url: 'http://127.0.0.1:4173' }]);
    await shared.page.goto('/login');
    await waitForHydratedPage(shared.page);
    await shared.page.getByLabel(en.auth.loginEmailLabel).fill(shared.creator.email);
    await shared.page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(PASSWORD);
    await shared.page.getByRole('button', { name: en.auth.loginSubmit }).click();
    await expect(shared.page).toHaveURL(/\/dashboard$/);
    await waitForHydratedPage(shared.page);
    shared.venue = `Share Court ${crypto.randomUUID().slice(0, 8)}`;
    await publishSharedMatch(shared.page, shared.venue);
    const row = await shared.creator.client
      .from('match_events')
      .select('id')
      .eq('venue_name', shared.venue)
      .maybeSingle();
    if (row.error || !row.data) throw row.error ?? new Error('Shared event row is missing');
    shared.eventId = row.data.id;
  });

  test.afterAll(async () => {
    await shared.context?.close();
  });

  test('password sign-in and the OAuth callback path both land on the exact shared event', async ({
    page
  }) => {
    test.setTimeout(240_000);
    const creator = shared.creator!;
    const creatorPage = shared.page!;
    const eventId = shared.eventId!;
    const sharedPath = `/matches/${eventId}`;
    const detailHeading = en.matches.detail.barTitle;
    const venueLine = en.matches.detail.visibility.community_open;

    // The displayed share value is relative; share/copy still use the canonical absolute URL.
    // The creator signs out
    // immediately afterwards: no part of the journey depends on an idle session.
    await creatorPage.goto(sharedPath);
    await waitForHydratedPage(creatorPage);
    const shareValue = await creatorPage.getByLabel(en.matches.detail.shareUrl).inputValue();
    expect(shareValue).toBe(sharedPath);
    await creatorPage.goto('/me');
    await waitForHydratedPage(creatorPage);
    await creatorPage.getByRole('button', { name: en.signOut }).click();
    await expect(creatorPage.getByRole('heading', { name: en.auth.welcomeTitle })).toBeVisible();

    // Password path: share link -> sign out -> sign in -> exact event.
    await page.goto(sharedPath);
    expect(new URL(page.url()).pathname).toBe('/login');
    expect(new URL(page.url()).searchParams.get('next')).toBe(sharedPath);
    await waitForHydratedPage(page);
    await page.getByLabel(en.auth.loginEmailLabel).fill(creator.email);
    await page.getByLabel(en.auth.loginPasswordLabel, { exact: true }).fill(PASSWORD);
    await submitAndWaitForAuthDestination(page, new RegExp(`${eventId}$`), () =>
      page.getByRole('button', { name: en.auth.loginSubmit }).click()
    );
    expect(new URL(page.url()).pathname).toBe(sharedPath);
    await expect(page.getByRole('heading', { level: 1, name: detailHeading })).toBeVisible();
    await expect(page.getByText(venueLine, { exact: true })).toBeVisible();

    // OAuth-callback test path: the real PKCE handshake against local GoTrue, with the
    // email magic link standing in for the unconfigured Google provider hop. The browser
    // client stores the verifier cookie itself; the callback route performs the real
    // server-side exchange and re-authorization through the event loader. The password
    // path left this page authenticated, and /login redirects authenticated users, so
    // sign out through the Me page first.
    await page.goto('/me');
    await waitForHydratedPage(page);
    await page.getByRole('button', { name: en.signOut }).click();
    await expect(page.getByRole('heading', { name: en.auth.welcomeTitle })).toBeVisible();
    await page.goto(`/login?next=${encodeURIComponent(sharedPath)}`);
    await waitForHydratedPage(page);
    await page.route('**/auth/v1/authorize**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html', body: '' });
    });
    const click = page.getByRole('button', { name: en.signInWithGoogle }).click();
    await page.waitForURL(/\/auth\/v1\/authorize/);
    const authorizeUrl = page.url();
    const challenge = new URL(authorizeUrl).searchParams.get('code_challenge');
    expect(challenge).toBeTruthy();
    expect(
      (await page.context().cookies()).some((cookie) => cookie.name.endsWith('-code-verifier'))
    ).toBe(true);
    await click.catch(() => undefined);

    const token = await requestMagicLinkToken(creator.email, challenge!);
    const verify = await fetch(
      `${supabaseConfig.url}/auth/v1/verify?token=${token}&type=magiclink&redirect_to=${encodeURIComponent(
        `http://127.0.0.1:4173/auth/callback?next=${encodeURIComponent(sharedPath)}`
      )}`,
      { redirect: 'manual' }
    );
    expect(verify.status).toBe(303);
    const callbackLocation = verify.headers.get('location');
    expect(callbackLocation).toContain('/auth/callback?code=');
    expect(callbackLocation).toContain(`next=${encodeURIComponent(sharedPath)}`);
    await page.goto(callbackLocation!);
    expect(new URL(page.url()).pathname).toBe(sharedPath);
    await expect(page.getByRole('heading', { level: 1, name: detailHeading })).toBeVisible();
    await expect(page.getByText(venueLine, { exact: true })).toBeVisible();
  });

  test('a fresh signup returns through onboarding to the shared event; no next reaches the dashboard', async ({
    browser
  }) => {
    test.setTimeout(240_000);
    const sharedPath = `/matches/${shared.eventId!}`;
    const detailHeading = en.matches.detail.barTitle;
    const venueLine = en.matches.detail.visibility.community_open;
    const freshContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      serviceWorkers: 'block'
    });
    const plainContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      serviceWorkers: 'block'
    });
    try {
      const fresh = await freshContext.newPage();
      await fresh.goto(sharedPath);
      await waitForHydratedPage(fresh);
      expect(new URL(fresh.url()).pathname).toBe('/login');
      expect(new URL(fresh.url()).searchParams.get('next')).toBe(sharedPath);
      await fresh.getByRole('link', { name: en.auth.signupLink }).click();
      await waitForHydratedPage(fresh);
      const emailInput = fresh.locator('#signup-email');
      await expect(emailInput).toBeEnabled();
      await emailInput.fill(`fresh-return-${Date.now()}@test.local`);
      await fresh.getByLabel(en.auth.signupPasswordLabel, { exact: true }).fill(PASSWORD);
      await submitAndWaitForAuthDestination(fresh, /\/onboarding(\?.*)?$/, () =>
        fresh.getByRole('button', { name: en.auth.signupSubmit }).click()
      );
      await waitForHydratedPage(fresh);
      await fresh.getByLabel(en.onboarding.name).fill('Fresh Returner');
      await fresh.getByLabel(en.onboarding.preciseLevel).fill('3.0');
      await fresh.getByRole('radio', { name: en.onboarding.sideEitherShort }).check();
      await fresh.getByRole('button', { name: en.onboarding.save }).click();
      await expect(fresh).toHaveURL(/\/onboarding\/community(\?.*)?$/);
      await waitForHydratedPage(fresh);
      await fresh.getByRole('button', { name: en.communityOnboarding.skip }).click();
      // Landed on the exact authorized event (public community_open, readable nonmember).
      expect(new URL(fresh.url()).pathname).toBe(sharedPath);
      await expect(fresh.getByRole('heading', { level: 1, name: detailHeading })).toBeVisible();
      await expect(fresh.getByText(venueLine, { exact: true })).toBeVisible();

      // Without a next, the same flow still reaches the dashboard.
      const plain = await plainContext.newPage();
      await plain.goto('/onboarding/account');
      await waitForHydratedPage(plain);
      const plainEmail = plain.locator('#signup-email');
      await expect(plainEmail).toBeEnabled();
      await plainEmail.fill(`plain-return-${Date.now()}@test.local`);
      await plain.getByLabel(en.auth.signupPasswordLabel, { exact: true }).fill(PASSWORD);
      await submitAndWaitForAuthDestination(plain, /\/onboarding(\?.*)?$/, () =>
        plain.getByRole('button', { name: en.auth.signupSubmit }).click()
      );
      await waitForHydratedPage(plain);
      await plain.getByLabel(en.onboarding.name).fill('Plain Returner');
      await plain.getByLabel(en.onboarding.preciseLevel).fill('3.0');
      await plain.getByRole('radio', { name: en.onboarding.sideEitherShort }).check();
      await plain.getByRole('button', { name: en.onboarding.save }).click();
      await expect(plain).toHaveURL(/\/onboarding\/community(\?.*)?$/);
      await waitForHydratedPage(plain);
      await plain.getByRole('button', { name: en.communityOnboarding.skip }).click();
      await expect(plain).toHaveURL(/\/dashboard$/);
      await expect(plain.locator('#home-greeting').filter({ hasText: 'Plain' })).toBeVisible();
    } finally {
      await Promise.all([freshContext.close(), plainContext.close()]);
    }
  });
});
