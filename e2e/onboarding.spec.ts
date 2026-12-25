import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { submitAndWaitForAuthDestination, waitForHydratedPage } from './auth-helpers';

type LocaleCopy = {
  title: string;
  signOut: string;
  language: string;
  signInWithGoogle: string;
  auth: {
    loginBrand: string;
    welcomeTitle: string;
    welcomeSubtitle: string;
    or: string;
    accountPrompt: string;
    loginEmailLabel: string;
    loginEmailPlaceholder: string;
    loginPasswordLabel: string;
    loginPasswordPlaceholder: string;
    loginSubmit: string;
    signupSubmit: string;
    signupLink: string;
    signupPasswordLabel: string;
    signupSignIn: string;
    unauthorized: string;
    accountStep: string;
    emailAddress: string;
    emailPlaceholder: string;
  };
  onboarding: {
    title: string;
    name: string;
    hand: string;
    bio: string;
    avatarLabel: string;
    avatarInvalid: string;
    avatarSkip: string;
    avatarFailed: string;
    avatarRetry: string;
    side: string;
    level: string;
    preciseLevel: string;
    levelChoice: string;
    levelScale: string;
    beginner: string;
    advanced: string;
    scaleDescription: string;
    reliabilityHelp: string;
    sideLeft: string;
    sideLeftShort: string;
    handLeft: string;
    handRight: string;
    handPreferNot: string;
    save: string;
    saving: string;
    failed: string;
    validationName: string;
    validationSide: string;
    validationLevel: string;
  };
  communityOnboarding: { skip: string };
  profile: {
    title: string;
    edit: string;
    save: string;
    bio: string;
    avatar: string;
    avatarUploadAction: string;
    avatarAlt: string;
    avatarInvalid: string;
    globalLevel: string;
    levelScale: string;
    reliability: string;
    confirmedGroups: string;
    saveFailed: string;
    signOutFailed: string;
    dominantHand: string;
    handNone: string;
    availabilityDaysLegend: string;
    changePhoto: string;
    preferredDays: string;
    preferredTimes: string;
    availabilityTimesLegend: string;
    availabilityNotProvided: string;
    availabilityDays: Record<'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN', string>;
    availabilityTimes: Record<'MORNING' | 'AFTERNOON' | 'EVENING', string>;
  };
};

const en: LocaleCopy = JSON.parse(
  readFileSync(new URL('../src/locales/en/translation.json', import.meta.url), 'utf8')
);
const es: LocaleCopy = JSON.parse(
  readFileSync(new URL('../src/locales/es/translation.json', import.meta.url), 'utf8')
);

// Local coverage: full email/password signup → onboarding gate → save → dashboard → edit →
// avatar upload → logout. Google OAuth is NOT covered here: it requires live Google credentials
// (commented out in supabase/config.toml) and must be verified manually per the plan.

const PASSWORD = 'Password123!';

// The Me identity header holds the display-name h2; the page has other h2s (e.g. the rating
// journey), so a bare level-2 heading query inside <main> is ambiguous.

function uniqueEmail(): string {
  return `e2e-onboard-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@test.local`;
}

function avatarAlt(name: string): string {
  return en.profile.avatarAlt.replace('{{name}}', name);
}

async function register(page: Page, email: string, copy: LocaleCopy = en): Promise<void> {
  await page.goto('/login');
  await waitForHydratedPage(page);
  // The ONLY route into registration is the real "Create account" LINK: /login has no
  // register toggle anymore, it is the Welcome sign-in screen.
  await page.getByRole('link', { name: copy.auth.signupLink }).click();
  await expect(page).toHaveURL(/\/onboarding\/account/);
  await waitForHydratedPage(page);
  const signupEmail = page.locator('#signup-email');
  await expect(signupEmail).toBeEnabled();
  await signupEmail.fill(email);
  if (process.env.DEBUG_AUTH_E2E === '1')
    console.log(
      'auth-e2e email after fill:',
      await page.getByLabel(copy.auth.emailAddress).evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error('expected an email input');
        return {
          tag: input.tagName,
          id: input.id,
          name: input.name,
          value: input.value,
          outerHTML: input.outerHTML
        };
      }),
      await page
        .locator('input[name="email"]')
        .evaluateAll((inputs) => inputs.map((input) => input.outerHTML))
    );
  await page.getByLabel(copy.auth.signupPasswordLabel, { exact: true }).fill(PASSWORD);
  if (process.env.DEBUG_AUTH_E2E === '1')
    console.log(
      'auth-e2e email after password:',
      await page.locator('input[name="email"]').inputValue()
    );
  if (process.env.DEBUG_AUTH_E2E === '1') {
    console.log(
      'auth-e2e pre click:',
      await page.locator('form').evaluate((element) => {
        if (!(element instanceof HTMLFormElement)) throw new Error('expected a native form');
        return {
          valid: element.checkValidity(),
          fields: Array.from(element.querySelectorAll<HTMLInputElement>('input')).map((input) => ({
            type: input.type,
            name: input.name,
            value: input.value,
            disabled: input.disabled,
            valid: input.validity.valid
          }))
        };
      })
    );
    await page.locator('form').evaluate((form) => {
      form.addEventListener('submit', () => {
        document.documentElement.dataset.signupSubmitEvent = 'true';
      });
    });
    page.on('pageerror', (error) => console.log('auth-e2e pageerror:', error.message));
    page.on('request', (request) => {
      if (request.url().includes('/auth/v1/signup'))
        console.log('auth-e2e signup request:', request.url());
    });
    page.on('response', (response) => {
      if (response.url().includes('/auth/v1/signup'))
        console.log('auth-e2e signup response:', response.status());
    });
  }
  await submitAndWaitForAuthDestination(page, /\/onboarding$/, () =>
    page.getByRole('button', { name: copy.auth.signupSubmit }).click()
  );
  if (process.env.DEBUG_AUTH_E2E === '1')
    console.log('auth-e2e post navigation:', page.url(), await page.locator('body').innerText());
  // Newcomers are blocked behind onboarding before they can see any protected content.
  await waitForHydratedPage(page);
}

async function skipCommunity(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/onboarding\/community$/);
  await waitForHydratedPage(page);
  await page.getByRole('button', { name: en.communityOnboarding.skip }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  // Home greeting heading marks the post-onboarding landing; the profile now lives on /me.
  await expect(page.locator('#home-greeting')).toBeVisible();
  await waitForHydratedPage(page);
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: en.profile.title })).toBeVisible();
  await waitForHydratedPage(page);
}

async function completeOnboarding(page: Page, name: string, level: string): Promise<void> {
  await page.getByLabel(en.onboarding.name, { exact: true }).fill(name);
  await page.getByLabel(en.onboarding.preciseLevel).fill(level);
  const radio = page
    .getByRole('group', { name: en.onboarding.side })
    .getByRole('radio', { name: en.onboarding.sideLeftShort });
  await radio.check();
  // The form is hydrated once a controlled re-render keeps the radio checked.
  await expect(radio).toBeChecked();
  await page.getByRole('button', { name: en.onboarding.save }).click();
  await skipCommunity(page);
}

test('a new signup is blocked by onboarding, rejects invalid input, then lands on the dashboard', async ({
  page
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await expect(page.getByRole('heading', { name: en.onboarding.title })).toBeVisible();

  // The gate holds while the profile is incomplete.
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/onboarding$/);
  await waitForHydratedPage(page);

  // Invalid submit: empty name, missing side.
  await page.getByRole('button', { name: en.onboarding.save }).click();
  await expect(page.getByText(en.onboarding.validationName)).toBeVisible();
  await expect(page.getByText(en.onboarding.validationSide)).toBeVisible();

  // Invalid level (not a tenth) shows the level error.
  await page.getByLabel(en.onboarding.name, { exact: true }).fill('   ');
  await page.getByLabel(en.onboarding.preciseLevel).fill('3.05');
  await page.getByRole('button', { name: en.onboarding.save }).click();
  await expect(page.getByText(en.onboarding.validationName)).toBeVisible();
  await expect(page.getByText(en.onboarding.validationLevel)).toBeVisible();

  // The hero paragraph and the reliability helper are two DISTINCT localized strings: both
  // must render on the same screen, never one shared sentence (round-2 copy split).
  expect(en.onboarding.scaleDescription).not.toBe(en.onboarding.reliabilityHelp);
  expect(es.onboarding.scaleDescription).not.toBe(es.onboarding.reliabilityHelp);
  await expect(page.getByText(en.onboarding.scaleDescription)).toBeVisible();
  await expect(page.getByText(en.onboarding.reliabilityHelp)).toBeVisible();

  // Level control fidelity (design vARtQ): numeric input bounded to 0–7 with exact 0.1 steps
  // alongside a native 0.1-step slider with BEGINNER/ADVANCED captions.
  await page.getByLabel(en.onboarding.preciseLevel).fill('3.0');
  const levelInput = page.getByLabel(en.onboarding.preciseLevel);
  await expect(levelInput).toHaveAttribute('min', '0');
  await expect(levelInput).toHaveAttribute('max', '7');
  await expect(levelInput).toHaveAttribute('step', '0.1');
  await expect(page.getByText(en.onboarding.beginner, { exact: true })).toBeVisible();
  await expect(page.getByText(en.onboarding.advanced, { exact: true })).toBeVisible();

  // The native slider offers every tenth while the numeric field preserves exact entry.
  await page.setViewportSize({ width: 390, height: 844 });
  const scale = page.getByRole('slider', { name: en.onboarding.levelScale });
  await expect(scale).toHaveAttribute('min', '0');
  await expect(scale).toHaveAttribute('max', '7');
  await expect(scale).toHaveAttribute('step', '0.1');
  await expect(scale).toHaveValue('3');
  const nameHitbox = await page.getByLabel(en.onboarding.name, { exact: true }).boundingBox();
  expect(nameHitbox?.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 320, height: 844 });
  const sliderBox = await scale.boundingBox();
  expect(sliderBox?.height).toBeGreaterThanOrEqual(44);
  const sliderTrack = scale.locator('..');
  expect(await sliderTrack.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true
  );

  await scale.focus();
  await page.keyboard.press('Home');
  await expect(page.locator('output[for~=player-level]')).toHaveText('0.0');
  await page.keyboard.press('End');
  await expect(page.locator('output[for~=player-level]')).toHaveText('7.0');
  await levelInput.fill('1.0');
  await expect(scale).toHaveValue('1');
  await expect(page.locator('output[for~=player-level]')).toHaveText('1.0');

  // The numeric input remains the exact 0.1-step control.
  await levelInput.fill('6.4');
  await expect(page.locator('output[for~=player-level]')).toHaveText('6.4');
  await page.setViewportSize({ width: 1280, height: 720 });

  // Valid save: onboarding shows design's one-decimal level; profile shows two decimals.
  await page.getByLabel(en.onboarding.name, { exact: true }).fill('Taka Onboard');
  await page.getByLabel(en.onboarding.preciseLevel).fill('3.0');
  const sideRadio = page
    .getByRole('group', { name: en.onboarding.side })
    .getByRole('radio', { name: en.onboarding.sideLeftShort });
  await sideRadio.check();
  // The form is hydrated once a controlled re-render keeps the radio checked.
  await expect(sideRadio).toBeChecked();
  await expect(page.locator('output[for~=player-level]')).toHaveText('3.0');
  await page.getByRole('button', { name: en.onboarding.save }).click();
  await skipCommunity(page);

  // The profile header action is a 48×48 icon-only button carrying its own accessible name
  // (round-2 header): no visible text label to target.
  const headerAction = page.getByRole('button', { name: en.profile.edit });
  await expect(headerAction).toHaveAccessibleName(en.profile.edit);
  const actionBox = await headerAction.boundingBox();
  expect(actionBox?.width).toBe(48);
  expect(actionBox?.height).toBe(48);

  // The level card is labelled GLOBAL LEVEL (design vARtQ/aWm9C/CKgMi): the label+metric
  // stack and the reliability badge are SIBLINGS in the level row, above the 0.0 /
  // LEVEL SCALE / 7.0 progress track (14px tall).
  await expect(page.getByText(en.profile.globalLevel, { exact: true })).toBeVisible();
  // Label/metric stack: the GLOBAL LEVEL caption with the two-decimal metric beside it.
  const levelHeader = page.getByText(en.profile.globalLevel, { exact: true }).locator('..');
  await expect(levelHeader).toContainText('3.00');
  // Enclosing level row: the reliability badge rides beside the header stack.
  const levelRow = levelHeader.locator('..');
  await expect(levelRow).toContainText(en.profile.reliability);
  await expect(levelRow).toContainText('10%');
  const levelCard = levelRow.locator('..');
  await expect(levelCard.getByText('0.00', { exact: true })).toBeVisible();
  await expect(levelCard.getByText(en.profile.levelScale)).toBeVisible();
  await expect(levelCard.getByText('7.00', { exact: true })).toBeVisible();
  const progress = page.getByRole('progressbar', { name: en.profile.levelScale });
  await expect(progress).toHaveAttribute('max', '7');
  const track = levelCard.locator('[aria-hidden="true"]');
  await expect(track).toHaveCount(1);
  expect(await track.evaluate((element) => getComputedStyle(element).height)).toBe('14px');
  const caption = levelCard.getByText(en.profile.levelScale, { exact: true }).locator('..');
  const [trackBox, captionBox] = await Promise.all([track.boundingBox(), caption.boundingBox()]);
  expect(trackBox).not.toBeNull();
  expect(captionBox).not.toBeNull();
  expect(Math.abs(captionBox!.x - trackBox!.x)).toBeLessThanOrEqual(1);
  expect(
    Math.abs(captionBox!.x + captionBox!.width - (trackBox!.x + trackBox!.width))
  ).toBeLessThanOrEqual(1);
  await expect(page.getByText(en.profile.confirmedGroups).locator('..')).toContainText('0');
  // Initials fallback before any avatar upload (identity card and avatar widget both show it).
  await expect(page.getByText('TO', { exact: true }).first()).toBeVisible();
  // The sporting dashboard never exposes the login email (AC4).
  expect(await page.locator('main').textContent()).not.toContain(email);
});

test('the dashboard allows profile edits but exposes no level control, and avatar uploads reject files that are not images', async ({
  page
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await completeOnboarding(page, 'Mila Edit', '3.0');

  // No level control anywhere on the dashboard: the rating is immutable from the UI.
  await expect(page.getByLabel(en.onboarding.preciseLevel)).toHaveCount(0);

  await page.getByRole('button', { name: en.profile.edit }).click();
  // Exact label excludes the invitee-discovery consent checkbox inside dashboard main.
  await page.locator('main').getByLabel(en.onboarding.name, { exact: true }).fill('Mila Edited');
  await page.getByLabel(en.profile.bio).fill('Right side player.');
  await page.getByRole('button', { name: en.profile.save }).click();
  await expect(page.getByRole('heading', { name: 'Mila Edited', exact: true })).toBeVisible();

  // Profile edit is its own screen: the avatar widget (file input labelled "Change photo") lives there.
  await page.getByRole('button', { name: en.profile.edit }).click();

  // Invalid MIME type is rejected with the localized error before any upload.
  const fileInput = page.getByLabel(en.profile.changePhoto);
  await fileInput.setInputFiles({
    name: 'note.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('nope')
  });
  await expect(page.getByText(en.profile.avatarInvalid)).toBeVisible();

  // An undecodable file is rejected with the same localized error, whatever its size.
  await fileInput.setInputFiles({
    name: 'big.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 1)
  });
  await expect(page.getByText(en.profile.avatarInvalid)).toBeVisible();

  // Valid PNG upload swaps the initials fallback for a signed private URL.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  await fileInput.setInputFiles({ name: 'ok.png', mimeType: 'image/png', buffer: png });
  // The upload action is a distinct localized key, separate from the file input's label
  // (round-2 avatar widget): the input keeps "Profile photo", the button reads "Upload photo".
  expect(en.profile.avatarUploadAction).not.toBe(en.profile.avatar);
  await page.getByRole('button', { name: en.profile.avatarUploadAction }).click();
  // After the upload both the identity card and the upload widget render the signed avatar.
  const avatar = page.getByAltText(avatarAlt('Mila Edited')).first();
  await expect(avatar).toBeVisible();
  await expect(avatar).toHaveAttribute('src', /\/object\/sign\//);
});

/** A real, decodable PNG over 2 MiB: random pixels do not compress. */
function oversizedPng(): Buffer {
  const size = 900;
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const frame = Buffer.alloc(body.length + 8);
    frame.writeUInt32BE(data.length, 0);
    body.copy(frame, 4);
    frame.writeUInt32BE(crc32(body), body.length + 4);
    return frame;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2], 8); // 8-bit RGB
  const rows = randomBytes(size * (size * 3 + 1));
  for (let row = 0; row < size; row += 1) rows[row * (size * 3 + 1)] = 0; // no filter
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

async function fillOnboardingRequired(page: Page, name: string): Promise<void> {
  await page.getByLabel(en.onboarding.name, { exact: true }).fill(name);
  await page.getByLabel(en.onboarding.preciseLevel).fill('3.0');
  const radio = page
    .getByRole('group', { name: en.onboarding.side })
    .getByRole('radio', { name: en.onboarding.sideLeftShort });
  await radio.check();
  // The form is hydrated once a controlled re-render keeps the radio checked.
  await expect(radio).toBeChecked();
}

test('an optional onboarding photo is previewed locally and survives the profile reload', async ({
  page
}) => {
  await register(page, uniqueEmail());
  await fillOnboardingRequired(page, 'Pia Photo');

  const picker = page.getByLabel(en.onboarding.avatarLabel);
  const save = page.getByRole('button', { name: en.onboarding.save });

  // Initials fallback until a photo is chosen; the choice is previewed locally, not uploaded.
  await expect(page.getByText('PP', { exact: true })).toBeVisible();
  // Larger than the 2 MB upload limit: resized in the browser before upload.
  await picker.setInputFiles({ name: 'pia.png', mimeType: 'image/png', buffer: oversizedPng() });
  await expect(page.getByAltText(avatarAlt('Pia Photo'))).toHaveAttribute('src', /^blob:/);

  await save.click();
  await skipCommunity(page);
  const avatar = page.getByAltText(avatarAlt('Pia Photo')).first();
  await expect(avatar).toHaveAttribute('src', /\/object\/sign\//);
  await page.reload();
  await waitForHydratedPage(page);
  await expect(page.getByAltText(avatarAlt('Pia Photo')).first()).toHaveAttribute(
    'src',
    /\/object\/sign\//
  );
});

test('signing out navigates directly to login and protected routes stay gated', async ({
  page
}) => {
  const email = uniqueEmail();
  await register(page, email);
  await completeOnboarding(page, 'Rio Logout', '3.0');

  await waitForHydratedPage(page);
  // Root is now the public homepage: sign-out must full-load /login, not bounce through /.
  await page.getByRole('button', { name: en.signOut }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: en.auth.welcomeTitle })).toBeVisible();

  await page.goto('/dashboard');
  expect(new URL(page.url()).pathname).toBe('/login');
  expect(new URL(page.url()).searchParams.get('next')).toBeNull();
  // The bounced destination is the Welcome screen, not a bare sign-in form.
  await expect(page.getByRole('heading', { name: en.auth.welcomeTitle })).toBeVisible();
  await expect(page.getByLabel(en.auth.loginEmailLabel)).toBeVisible();
});
