/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import { createI18n } from '../src/i18n/config';
import { PlayerOnboarding } from '../src/features/player/PlayerOnboarding';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBR from '../src/locales/pt-BR/translation.json';

vi.mock('../src/features/player/player.functions', () => ({}));
vi.mock('../src/lib/supabase/client', () => ({ getBrowserClient: vi.fn<() => unknown>() }));

const copy = en.onboarding;

function mount(locale: 'en' | 'es' | 'pt-BR' = 'en') {
  return render(
    <I18nextProvider i18n={createI18n(locale)}>
      <PlayerOnboarding />
    </I18nextProvider>
  );
}

const value = () => document.querySelector('output')!.textContent;
const precise = () => screen.getByLabelText<HTMLInputElement>(copy.preciseLevel);
const decrease = () => screen.getByRole('button', { name: copy.levelDecrease });
const increase = () => screen.getByRole('button', { name: copy.levelIncrease });

afterEach(cleanup);

describe('player setup layout', () => {
  it.each([
    ['en', en],
    ['es', es],
    ['pt-BR', ptBR]
  ] as const)('orders the intro and the five sections in %s', (locale, catalog) => {
    mount(locale);
    const c = catalog.onboarding;
    expect(screen.getByRole('heading', { level: 1, name: c.title })).toBeTruthy();
    expect(screen.getByText(c.subtitle)).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      c.sectionYou,
      c.sectionLevel,
      c.sectionStyle,
      c.sectionAvailability,
      c.sectionAbout
    ]);
    expect(screen.getAllByText(c.optional)).toHaveLength(2);
    expect(screen.getByText(c.communityFollows)).toBeTruthy();
    expect(screen.getByText(c.availabilityHelp)).toBeTruthy();
    expect(screen.getByRole('group', { name: c.days })).toBeTruthy();
    expect(screen.getByRole('group', { name: c.times })).toBeTruthy();
    expect(screen.getByRole('radio', { name: c.handPreferNot })).toBeTruthy();
    expect(screen.getByRole('slider', { name: c.levelScale })).toBeTruthy();
    expect(screen.getByRole('button', { name: c.levelDecrease })).toBeTruthy();
    expect(screen.getByRole('button', { name: c.levelIncrease })).toBeTruthy();
  });

  it('has the same onboarding keys in every locale', () => {
    const keys = Object.keys(en.onboarding).sort();
    for (const catalog of [es, ptBR]) expect(Object.keys(catalog.onboarding).sort()).toEqual(keys);
  });

  it('keeps reliability inside the level card and never says side is optional', () => {
    const view = mount();
    const card = screen.getByTestId('onboarding-level');
    expect(within(card).getByText('10% reliable')).toBeTruthy();
    expect(within(card).getByText(copy.reliabilityHelp)).toBeTruthy();
    expect(view.container.textContent).not.toMatch(/only name/i);
  });
});

describe('level stepper', () => {
  it('moves by exact tenths and keeps slider, exact field and value in step', async () => {
    const user = userEvent.setup();
    mount();
    const slider = screen.getByRole<HTMLInputElement>('slider');
    for (let press = 0; press < 3; press += 1) await user.click(increase());
    expect(value()).toBe('3.3');
    expect(precise().value).toBe('3.3');
    expect(slider.value).toBe('3.3');
    expect(slider.getAttribute('aria-valuetext')).toBe('3.3');
    await user.click(decrease());
    expect(precise().value).toBe('3.2');
  });

  it('stops at both ends of the scale with a focusable, disabled button', async () => {
    const user = userEvent.setup();
    mount();
    fireEvent.change(precise(), { target: { value: '0.1' } });
    await user.click(decrease());
    expect(precise().value).toBe('0.0');
    expect(decrease().getAttribute('aria-disabled')).toBe('true');
    expect(decrease().hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(decrease());
    await user.click(decrease());
    expect(precise().value).toBe('0.0');

    fireEvent.change(precise(), { target: { value: '6.9' } });
    await user.click(increase());
    await user.click(increase());
    expect(precise().value).toBe('7.0');
    expect(increase().getAttribute('aria-disabled')).toBe('true');
  });

  it('steps from the clamped level after out-of-range or empty text', async () => {
    const user = userEvent.setup();
    mount();
    fireEvent.change(precise(), { target: { value: '12' } });
    await user.click(decrease());
    expect(precise().value).toBe('6.9');
    fireEvent.change(precise(), { target: { value: '' } });
    await user.click(increase());
    expect(precise().value).toBe('0.1');
  });
});

describe('name and bio fields', () => {
  it('shows a placeholder and a live character counter for the bio', async () => {
    const user = userEvent.setup();
    mount();
    const bio = screen.getByRole<HTMLTextAreaElement>('textbox', { name: copy.bio });
    expect(bio.tagName).toBe('TEXTAREA');
    expect(bio.maxLength).toBe(280);
    expect(bio.placeholder).toBe(copy.bioPlaceholder);
    expect(screen.getByText('0 / 280')).toBeTruthy();
    await user.type(bio, 'Lefty');
    const counter = screen.getByText('5 / 280');
    expect(bio.getAttribute('aria-describedby')).toContain(counter.id);
    expect(screen.getByLabelText<HTMLInputElement>(copy.name).placeholder).toBe(
      copy.namePlaceholder
    );
  });
});
