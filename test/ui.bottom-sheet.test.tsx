// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomSheet } from '../src/components/ui/BottomSheet/BottomSheet';

afterEach(cleanup);

function Harness({
  busy = false,
  removeTrigger = false,
  onClose
}: {
  busy?: boolean;
  removeTrigger?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [removed, setRemoved] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <h1 ref={fallback} tabIndex={-1}>
        Inbox
      </h1>
      {!removed && (
        <button type="button" ref={trigger} onClick={() => setOpen(true)}>
          Decline
        </button>
      )}
      <BottomSheet
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) onClose?.();
        }}
        title="Decline Ana?"
        busy={busy}
        returnFocus={trigger}
        fallbackFocus={fallback}
        actions={
          <button
            type="button"
            onClick={() => {
              if (removeTrigger) setRemoved(true);
              setOpen(false);
              onClose?.();
            }}
          >
            Cancel
          </button>
        }
      >
        <p>Ana can ask again.</p>
      </BottomSheet>
    </>
  );
}

const openSheet = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Decline' }));
  return screen.getByRole('dialog', { name: 'Decline Ana?' });
};
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe('BottomSheet', () => {
  it('can be an alert dialog that puts focus on the safe action', async () => {
    const Alert = () => {
      const safe = useRef<HTMLButtonElement>(null);
      return (
        <BottomSheet
          open
          alert
          initialFocus={safe}
          onOpenChange={() => {}}
          title="End it now?"
          actions={
            <>
              <button type="button">End league</button>
              <button type="button" ref={safe}>
                Keep it going
              </button>
            </>
          }
        >
          <p>It cannot be reopened.</p>
        </BottomSheet>
      );
    };
    render(<Alert />);
    expect(screen.getByRole('alertdialog', { name: 'End it now?' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep it going' }))
    );
  });

  it('moves focus in, needs no context line and returns focus on Escape', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const sheet = await openSheet(user);
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    expect(sheet.getAttribute('aria-describedby')).toBeNull();
    await user.keyboard('{Escape}');
    await closed();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Decline' }))
    );
  });

  it('closes from the secondary action and from the scrim', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn<() => void>();
    render(<Harness onClose={onClose} />);
    await openSheet(user);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await closed();
    await openSheet(user);
    await user.click(document.querySelector('[role="presentation"]')!);
    await closed();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('focuses the fallback when the trigger has left the page', async () => {
    const user = userEvent.setup();
    render(<Harness removeTrigger />);
    await openSheet(user);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await closed();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Inbox' }))
    );
  });

  it('stays open while its command runs', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn<() => void>();
    const { rerender } = render(<Harness onClose={onClose} />);
    await openSheet(user);
    rerender(<Harness busy onClose={onClose} />);
    await user.keyboard('{Escape}');
    await user.click(document.querySelector('[role="presentation"]')!);
    expect(screen.getByRole('dialog').hasAttribute('data-base-ui-swipe-ignore')).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });
});
