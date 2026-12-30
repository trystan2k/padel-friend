import { Menu } from '@base-ui/react/menu';
import { Dialog } from '@base-ui/react/dialog';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { MatchRemovalDialog } from './MatchRemovalDialog';
import { useMatchManagement } from './use-match-management';
import { matchManagementStyles as s } from './match-management.styles';
import { MatchManagementUnavailable } from './MatchManagementUnavailable';
import { matchRegistrationStyles as registrationStyles } from './match-registration.styles';

export function MatchParticipantActions({
  eventId,
  attemptId,
  targetUserId,
  name,
  disabled = false,
  label,
  xstyle,
  onRemove
}: {
  eventId: string;
  attemptId: string;
  targetUserId?: string;
  name?: string;
  disabled?: boolean;
  /** For the player's own place: instead of "Leave match". */
  label?: string;
  /** Layout of the player's own trigger. */
  xstyle?: StyleXStyles;
  /** Called when the organizer confirms a removal: the row can go before the command answers. */
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  const controller = useMatchManagement(eventId);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const keepOpen = useRef<HTMLButtonElement>(null);
  if (controller.unavailable)
    return <MatchManagementUnavailable reason={controller.unavailable} focus />;
  if (!targetUserId)
    return (
      <div>
        <Dialog.Root
          open={open}
          onOpenChange={(value) => {
            if (!controller.pending) setOpen(value);
          }}
          disablePointerDismissal={controller.pending}
        >
          <Dialog.Trigger
            ref={trigger}
            disabled={disabled || open || controller.pending}
            render={<Button variant="secondary" size="sm" xstyle={xstyle} />}
          >
            {label ?? t('matches.management.leave')}
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop {...stylex.props(s.backdrop)} />
            <Dialog.Popup
              initialFocus={keepOpen}
              finalFocus={() =>
                trigger.current ?? document.getElementById('match-registration-heading')
              }
              {...stylex.props(s.popup)}
            >
              <Dialog.Title {...stylex.props(s.dialogTitle)}>
                {t('matches.management.leaveTitle')}
              </Dialog.Title>
              <Dialog.Description {...stylex.props(s.copy)}>
                {t('matches.management.leaveDescription')}
              </Dialog.Description>
              <output aria-live="polite">
                {controller.feedback ? t(controller.feedback) : null}
              </output>
              <div {...stylex.props(s.dialogActions)}>
                <Button
                  variant="destructiveSolid"
                  busy={controller.pending}
                  onClick={async () => {
                    if (await controller.depart(attemptId)) setOpen(false);
                  }}
                >
                  {t('matches.management.confirm')}
                </Button>
                <Dialog.Close
                  ref={keepOpen}
                  disabled={controller.pending}
                  render={<Button variant="secondary" />}
                >
                  {t('matches.management.cancel')}
                </Dialog.Close>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
        {!open && (
          <output aria-live="polite">{controller.feedback ? t(controller.feedback) : null}</output>
        )}
      </div>
    );
  const displayName = name ?? t('matchRegistration.roster.playerFallback');
  return (
    <div>
      <Menu.Root>
        <Menu.Trigger
          ref={trigger}
          disabled={disabled || controller.pending}
          {...stylex.props(s.button, registrationStyles.overflowButton)}
          aria-label={t('matches.management.participantActions', { name: displayName })}
        >
          <span aria-hidden="true">⋯</span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner {...stylex.props(s.menuPositioner)}>
            <Menu.Popup {...stylex.props(s.menu)}>
              <Menu.Item onClick={() => setOpen(true)} {...stylex.props(s.button)}>
                {t('matches.management.remove')}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <MatchRemovalDialog
        open={open}
        onOpenChange={setOpen}
        pending={controller.pending}
        feedback={controller.feedback}
        name={displayName}
        returnFocus={trigger}
        onConfirm={(reason) => {
          onRemove?.();
          return controller.depart(attemptId, { userId: targetUserId, reason });
        }}
      />
      {!open && (
        <output aria-live="polite">{controller.feedback ? t(controller.feedback) : null}</output>
      )}
    </div>
  );
}
