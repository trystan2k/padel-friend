import { Dialog } from '@base-ui/react/dialog';
import * as stylex from '@stylexjs/stylex';
import type { ReactNode, RefObject } from 'react';
import { styles } from './bottom-sheet.styles';

type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One line of context under the title. */
  description: string;
  /** Keeps the sheet open, such as while its command runs. */
  busy?: boolean;
  /** Receives focus back on close. */
  returnFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
  /** The main action, then the secondary one. */
  actions: ReactNode;
};

/** Frame DTXlk: a dialog pinned to the bottom of the viewport above the scrim. */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  busy = false,
  returnFocus,
  children,
  actions
}: BottomSheetProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!busy) onOpenChange(value);
      }}
      disablePointerDismissal={busy}
    >
      <Dialog.Portal>
        <Dialog.Backdrop {...stylex.props(styles.scrim)} />
        <Dialog.Viewport {...stylex.props(styles.viewport)}>
          <Dialog.Popup
            {...stylex.props(styles.sheet)}
            {...(returnFocus && { finalFocus: returnFocus })}
          >
            <span aria-hidden="true" {...stylex.props(styles.grabber)} />
            <div {...stylex.props(styles.head)}>
              <Dialog.Title {...stylex.props(styles.title)}>{title}</Dialog.Title>
              <Dialog.Description {...stylex.props(styles.description)}>
                {description}
              </Dialog.Description>
            </div>
            <div {...stylex.props(styles.content)}>{children}</div>
            <div {...stylex.props(styles.actions)}>{actions}</div>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
