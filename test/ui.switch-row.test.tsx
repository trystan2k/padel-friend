// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwitchRow } from '../src/components/ui/SwitchRow/SwitchRow';

afterEach(cleanup);

function renderRow(props: Partial<Parameters<typeof SwitchRow>[0]> = {}) {
  const onChange = vi.fn<(checked: boolean) => void>();
  const view = render(
    <SwitchRow
      title="Results"
      meta="Scores and level"
      icon="bell-ring"
      checked={false}
      onCheckedChange={onChange}
      {...props}
    />
  );
  return { onChange, view, control: screen.getByRole('switch', { name: 'Results' }) };
}

describe('SwitchRow', () => {
  it('names the switch by the title and describes it with the meta', () => {
    const { control } = renderRow();
    const described = control.getAttribute('aria-describedby')!;
    expect(document.getElementById(described)?.textContent).toBe('Scores and level');
    expect(control.getAttribute('aria-checked')).toBe('false');
  });

  it('shows the on state', () => {
    const { control } = renderRow({ checked: true });
    expect(control.getAttribute('aria-checked')).toBe('true');
  });

  it('toggles from anywhere on the row and from the keyboard', async () => {
    const user = userEvent.setup();
    const { onChange, control } = renderRow();
    await user.click(screen.getByText('Scores and level'));
    expect(onChange).toHaveBeenLastCalledWith(true);
    control.focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('ignores input while disabled', async () => {
    const user = userEvent.setup();
    const { onChange, control } = renderRow({ disabled: true });
    await user.click(screen.getByText('Results'));
    await user.click(control);
    expect(onChange).not.toHaveBeenCalled();
    expect(control.getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps focus and ignores input while saving', async () => {
    const user = userEvent.setup();
    const { onChange, control } = renderRow({ saving: true });
    await user.tab();
    expect(document.activeElement).toBe(control);
    await user.keyboard(' ');
    await user.click(screen.getByText('Results'));
    expect(onChange).not.toHaveBeenCalled();
    expect(control.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(control);
  });
});
