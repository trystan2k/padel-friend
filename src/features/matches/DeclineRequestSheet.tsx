import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';

type DeclineRequestSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The requester; null when they have no name. */
  name: string | null;
  /** The registration cutoff, already formatted in the match's zone. Null hides the notice. */
  cutoff: string | null;
  busy: boolean;
  /** What went wrong; the request is kept. */
  error: string | null;
  /** False once the request can no longer be declined. */
  canDecline: boolean;
  onDecline: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
  fallbackFocus?: RefObject<HTMLElement | null>;
};

/** Frame wB4gm: the second, deliberate tap of a decline. */
export function DeclineRequestSheet({
  open,
  onOpenChange,
  name,
  cutoff,
  busy,
  error,
  canDecline,
  onDecline,
  returnFocus,
  fallbackFocus
}: DeclineRequestSheetProps) {
  const { t } = useTranslation();
  const first = name?.trim().split(/\s+/)[0];
  const copy = (key: string, options?: Record<string, string>) =>
    t(`matchRegistration.decline.${key}${first ? '' : 'Unnamed'}`, {
      ...options,
      ...(first && { name: first })
    });
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={copy('title')}
      description={copy('description')}
      busy={busy}
      {...(returnFocus && { returnFocus })}
      {...(fallbackFocus && { fallbackFocus })}
      actions={
        <>
          <Button busy={busy} disabled={!canDecline} focusableWhenDisabled onClick={onDecline}>
            {t('matchRegistration.decline.confirm')}
          </Button>
          <Button
            variant="secondary"
            busy={busy}
            focusableWhenDisabled
            onClick={() => onOpenChange(false)}
          >
            {t('matchRegistration.decline.keep')}
          </Button>
        </>
      }
    >
      {cutoff && <Notice tone="neutral">{copy('again', { cutoff })}</Notice>}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
    </BottomSheet>
  );
}
