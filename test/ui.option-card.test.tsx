// @vitest-environment jsdom
import { RadioGroup } from '@base-ui/react/radio-group';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomSheet } from '../src/components/ui/BottomSheet/BottomSheet';
import { OptionCard } from '../src/components/ui/OptionCard/OptionCard';

afterEach(cleanup);

const renderGroup = (onValueChange: (value: string) => void, disabled = false) =>
  render(
    <RadioGroup aria-label="Who can join?" onValueChange={onValueChange}>
      <OptionCard value="public" title="Public" meta="Anyone can join" />
      <OptionCard value="private" title="Private" disabled={disabled} />
    </RadioGroup>
  );

const radio = (name: string) => screen.getByRole('radio', { name });
const checked = (name: string) => radio(name).getAttribute('aria-checked');

describe('OptionCard', () => {
  it('chooses between versions inside a bottom sheet', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn<(value: string) => void>();
    render(
      <BottomSheet
        open
        onOpenChange={() => {}}
        title="Two versions"
        actions={<button type="button">Close</button>}
      >
        <RadioGroup aria-label="Version" onValueChange={onValueChange}>
          <OptionCard value="2" title="Current table" />
          <OptionCard value="1" title="First final table" />
        </RadioGroup>
      </BottomSheet>
    );
    await user.click(radio('First final table'));
    expect(onValueChange).toHaveBeenCalledWith('1', expect.anything());
  });

  it('is named by its title and described by its meta', () => {
    renderGroup(() => {});
    const meta = document.getElementById(radio('Public').getAttribute('aria-describedby')!);
    expect(meta?.textContent).toBe('Anyone can join');
    expect(radio('Private').hasAttribute('aria-describedby')).toBe(false);
  });

  it('selects from anywhere on the card and with arrow keys', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn<(value: string) => void>();
    renderGroup(onValueChange);
    await user.click(screen.getByText('Anyone can join'));
    expect(checked('Public')).toBe('true');
    await user.keyboard('{ArrowDown}');
    expect(checked('Private')).toBe('true');
    expect(onValueChange.mock.calls.map(([value]) => value)).toEqual(['public', 'private']);
  });

  it('does not select a disabled option', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn<(value: string) => void>();
    renderGroup(onValueChange, true);
    await user.click(radio('Private'));
    expect(radio('Private').getAttribute('aria-disabled')).toBe('true');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('is disabled and marked for dimming when its group is disabled', () => {
    render(
      <RadioGroup aria-label="How does it end?" disabled>
        <OptionCard value="manual" title="Manual" />
      </RadioGroup>
    );
    expect(radio('Manual').getAttribute('aria-disabled')).toBe('true');
    expect(radio('Manual').hasAttribute('data-disabled')).toBe(true);
  });
});
