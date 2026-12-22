// @vitest-environment jsdom
import { RadioGroup } from '@base-ui/react/radio-group';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckboxChip } from '../src/components/ui/Chip/CheckboxChip';
import { Chip } from '../src/components/ui/Chip/Chip';
import { RadioChip } from '../src/components/ui/Chip/RadioChip';

afterEach(cleanup);

describe('Chip', () => {
  it('is a non-submitting button that carries the caller state and draws no check mark', async () => {
    const onClick = vi.fn<() => void>();
    render(
      <Chip selected aria-pressed onClick={onClick}>
        Active
      </Chip>
    );
    const chip = screen.getByRole('button', { name: 'Active', pressed: true });
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.textContent).toBe('Active');
    await userEvent.click(chip);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('RadioChip', () => {
  it('moves through the group with arrow keys from an empty value', async () => {
    const user = userEvent.setup();
    function Days() {
      const [value, setValue] = useState<unknown>(null);
      return (
        <RadioGroup aria-label="Days" value={value} onValueChange={setValue}>
          <RadioChip value="today">Today</RadioChip>
          <RadioChip value="tomorrow">Tomorrow</RadioChip>
        </RadioGroup>
      );
    }
    render(<Days />);
    const checked = () =>
      screen.getAllByRole('radio').map((radio) => radio.getAttribute('aria-checked'));
    expect(checked()).toEqual(['false', 'false']);
    await user.click(screen.getByRole('radio', { name: 'Today' }));
    await user.keyboard('{ArrowRight}');
    expect(checked()).toEqual(['false', 'true']);
  });
});

describe('CheckboxChip', () => {
  it('toggles, submits its name and value, and ignores clicks when disabled', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn<(checked: boolean) => void>();
    const view = (checked: boolean, disabled = false) => (
      <form>
        <CheckboxChip
          name="day"
          value="MON"
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
        >
          Monday
        </CheckboxChip>
      </form>
    );
    const { container, rerender } = render(view(false));
    await user.click(screen.getByRole('checkbox', { name: 'Monday', checked: false }));
    expect(onCheckedChange.mock.calls[0]?.[0]).toBe(true);
    rerender(view(true));
    expect(screen.getByRole('checkbox', { name: 'Monday', checked: true })).toBeTruthy();
    expect(new FormData(container.querySelector('form')!).get('day')).toBe('MON');
    rerender(view(true, true));
    await user.click(screen.getByRole('checkbox', { name: 'Monday' }));
    expect(onCheckedChange).toHaveBeenCalledOnce();
  });
});
