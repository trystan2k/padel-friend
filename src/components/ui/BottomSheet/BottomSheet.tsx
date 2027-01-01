import { Drawer } from '@base-ui/react/drawer';
import * as stylex from '@stylexjs/stylex';
import type { ReactNode, RefObject } from 'react';
import { styles } from './bottom-sheet.styles';

type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One line of context under the title. */
  description?: string;
  /** Its command is running: no way of closing works. */
  busy?: boolean;
  /** Asks for a decision that cannot be undone: announced as an `alertdialog`. */
  alert?: boolean;
  /** Receives focus on open instead of the first control, such as the safe action. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Receives focus back on close. */
  returnFocus?: RefObject<HTMLElement | null>;
  /** Receives focus when `returnFocus` has left the page. */
  fallbackFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
  /** The main action, then the secondary one. */
  actions: ReactNode;
};

/**
 * Frame DTXlk: a drawer pinned to the bottom of the viewport above the scrim. Drag is an extra way
 * to close; the scrim, Escape and the secondary action always work.
 */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  busy = false,
  alert = false,
  initialFocus,
  returnFocus,
  fallbackFocus,
  children,
  actions
}: BottomSheetProps) {
  const finalFocus = () => {
    const target = returnFocus?.current;
    if (target?.isConnected) return target;
    return fallbackFocus?.current ?? true;
  };
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(value, details) => {
        // Cancelling also puts a dragged sheet back.
        if (busy) details.cancel();
        else onOpenChange(value);
      }}
      disablePointerDismissal={busy}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop {...stylex.props(styles.scrim)} />
          <Drawer.Viewport {...stylex.props(styles.viewport)}>
            <Drawer.Popup
              {...stylex.props(styles.sheet)}
              {...(alert && { role: 'alertdialog' })}
              {...(initialFocus && { initialFocus })}
              {...((returnFocus || fallbackFocus) && { finalFocus })}
              {...(busy && { 'data-base-ui-swipe-ignore': true })}
            >
              <span aria-hidden="true" {...stylex.props(styles.grabber)} />
              <div {...stylex.props(styles.head)}>
                <Drawer.Title {...stylex.props(styles.title)}>{title}</Drawer.Title>
                {description && (
                  <Drawer.Description {...stylex.props(styles.description)}>
                    {description}
                  </Drawer.Description>
                )}
              </div>
              <Drawer.Content {...stylex.props(styles.content)}>{children}</Drawer.Content>
              <div {...stylex.props(styles.actions)}>{actions}</div>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
