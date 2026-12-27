import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Icon } from '../../components/ui/Icon/Icon';
import { takeChosenFile, useAvatarResize } from './avatar-resize';
import { PhotoHelp } from './PhotoHelp';
import { playerInitials } from '../../lib/player-initials';
import { TakePhotoButton } from './TakePhotoButton';
import { ui } from './player-ui.styles';
import { onboardingStyles as styles } from './player-onboarding.styles';

type Props = {
  name: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
  /** True while a chosen photo is being resized; the form must not submit meanwhile. */
  onProcessingChange?: (processing: boolean) => void;
  /** The display-name field, drawn beside the picker. */
  children?: ReactNode;
};

/**
 * Optional photo picker for onboarding. The whole circle is the file input. It only resizes and
 * previews the choice in memory: nothing is uploaded until the profile exists (see
 * `PlayerOnboarding`).
 */
export function OnboardingAvatar({
  name,
  file,
  onFileChange,
  disabled = false,
  onProcessingChange,
  children
}: Props) {
  const { t } = useTranslation();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const { processing, prepare, cancel } = useAvatarResize();
  const trimmedName = name.trim();
  const initials = playerInitials(name);
  const alt = trimmedName
    ? t('onboarding.avatarAlt', { name: trimmedName })
    : t('onboarding.avatarAltUnnamed');
  const chosen = file !== null && preview !== null;

  useEffect(() => {
    if (!preview) return undefined;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function chooseFile(selected: File | undefined) {
    // A cancelled picker reports no file: keep the previous valid choice and show no error.
    if (!selected) return;
    setInvalid(false);
    onProcessingChange?.(true);
    const result = await prepare(selected);
    if (!result) return;
    onProcessingChange?.(false);
    if (!result.file) {
      setInvalid(true);
      setPreview(null);
      onFileChange(null);
      return;
    }
    setPreview(URL.createObjectURL(result.file));
    onFileChange(result.file);
  }

  function remove() {
    cancel();
    onProcessingChange?.(false);
    setInvalid(false);
    setPreview(null);
    onFileChange(null);
    // The remove button unmounts with the photo; keep focus on the picker.
    inputRef.current?.focus();
  }

  return (
    <div data-testid="onboarding-avatar" {...stylex.props(styles.identity)}>
      <div {...stylex.props(styles.identityRow)}>
        <div {...stylex.props(styles.avatarPicker, disabled && styles.disabled)}>
          {chosen ? (
            <img src={preview} alt={alt} {...stylex.props(styles.avatarDisc)} />
          ) : (
            <span {...stylex.props(styles.avatarDisc, styles.avatarEmpty)}>
              {initials && trimmedName ? (
                <span aria-hidden="true">{initials}</span>
              ) : (
                <span {...stylex.props(styles.avatarPlaceholder)}>
                  <Icon name="user-round" />
                </span>
              )}
              <span {...stylex.props(ui.srOnly)}>{alt}</span>
            </span>
          )}
          <span aria-hidden="true" {...stylex.props(styles.cameraBadge)}>
            <span {...stylex.props(styles.cameraIcon)}>
              <Icon name="camera" />
            </span>
          </span>
          <input
            ref={inputRef}
            id={`${id}-file`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={t('onboarding.avatarLabel')}
            disabled={disabled}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : `${id}-help`}
            onChange={(event) => void chooseFile(takeChosenFile(event.target))}
            {...stylex.props(styles.avatarFile)}
          />
        </div>
        <div {...stylex.props(styles.identityField)}>{children}</div>
      </div>
      <PhotoHelp
        helpId={`${id}-help`}
        help={t('onboarding.avatarHelp')}
        status={processing ? t('onboarding.avatarProcessing') : ''}
      />
      {invalid && (
        <p id={`${id}-error`} role="alert" {...stylex.props(ui.error)}>
          {t('onboarding.avatarInvalid')}
        </p>
      )}
      {/* One row, its height reserved on touch devices: the camera is detected after mounting. */}
      <div data-testid="photo-actions" {...stylex.props(styles.photoActions)}>
        <TakePhotoButton
          label={t('onboarding.avatarTakePhoto')}
          onPhoto={(photo) => void chooseFile(photo)}
          disabled={disabled}
        />
        {chosen && (
          <Button type="button" variant="ghost" size="sm" onClick={remove} disabled={disabled}>
            {t('onboarding.avatarSkip')}
          </Button>
        )}
      </div>
    </div>
  );
}
