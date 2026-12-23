/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createElement, type ComponentProps } from 'react';
import { I18nextProvider } from 'react-i18next';
import userEvent from '@testing-library/user-event';
import { createI18n } from '../src/i18n/config';
import en from '../src/locales/en/translation.json';
import { PasswordField } from '../src/components/ui/PasswordField/PasswordField';

afterEach(cleanup);

const i18n = createI18n('en');

function renderField(props: ComponentProps<typeof PasswordField>) {
  render(createElement(I18nextProvider, { i18n }, createElement(PasswordField, props)));
}

describe('PasswordField', () => {
  it('renders a masked input associated with its label', () => {
    renderField({ label: 'Password', autoComplete: 'current-password' });

    const input = screen.getByLabelText('Password');
    expect(input.getAttribute('type')).toBe('password');
    expect(input.id).not.toBe('');
  });

  it('keeps autoComplete current-password for sign-in fields', () => {
    renderField({ label: 'Password', autoComplete: 'current-password' });

    const input = screen.getByLabelText('Password');
    expect(input.getAttribute('autocomplete')).toBe('current-password');
  });

  it('keeps autoComplete new-password for sign-up fields', () => {
    renderField({ label: 'Password', autoComplete: 'new-password' });

    const input = screen.getByLabelText('Password');
    expect(input.getAttribute('autocomplete')).toBe('new-password');
  });

  it('toggles the value visibility from a button named for its action', async () => {
    renderField({ label: 'Password', autoComplete: 'new-password' });
    const input = screen.getByLabelText('Password');

    await userEvent.click(screen.getByRole('button', { name: en.auth.showPassword }));
    expect(input.getAttribute('type')).toBe('text');
    await userEvent.click(screen.getByRole('button', { name: en.auth.hidePassword }));
    expect(input.getAttribute('type')).toBe('password');
  });

  it('disables the toggle with the input', () => {
    renderField({ label: 'Password', autoComplete: 'new-password', disabled: true });

    expect(
      screen.getByRole('button', { name: en.auth.showPassword }).hasAttribute('disabled')
    ).toBe(true);
  });

  it('inherits TextField error semantics through the wrapper', () => {
    renderField({
      label: 'Password',
      autoComplete: 'new-password',
      error: 'At least 8 characters'
    });

    const input = screen.getByLabelText('Password');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('At least 8 characters');
  });
});
