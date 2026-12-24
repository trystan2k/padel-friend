import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Icon } from '../../components/ui/Icon/Icon';
import { playerInitials } from './player-initials';
import { validateAvatarFile } from './player.validators';
import { ui } from './player-ui.styles';
import { onboardingStyles as styles } from './player-onboarding.styles';

type Props = {
  name: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
  /** The display-name field, drawn beside the picker. */
  children?: ReactNode;
};

/**
 * Optional photo picker for onboarding. The whole circle is the file input. It only validates and
 * previews the choice in memory: nothing is uploaded until the profile exists (see
 * `PlayerOnboarding`).
 */
export function OnboardingAvatar({ name, file, onFileChange, disabled = false, children }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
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

  function clearInput() {
    if (inputRef.current) inputRef.current.value = '';
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    // A cancelled picker reports no file: keep the previous valid choice and show no error.
    if (!selected) return;
    try {
      validateAvatarFile({ type: selected.type, size: selected.size });
    } catch {
      clearInput();
      setInvalid(true);
      setPreview(null);
      onFileChange(null);
      return;
    }
    setInvalid(false);
    setPreview(URL.createObjectURL(selected));
    onFileChange(selected);
  }

  function remove() {
    clearInput();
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
            onChange={chooseFile}
            {...stylex.props(styles.avatarFile)}
          />
        </div>
        <div {...stylex.props(styles.identityField)}>{children}</div>
      </div>
      <p id={`${id}-help`} {...stylex.props(styles.helper)}>
        {t('onboarding.avatarHelp')}
      </p>
      {invalid && (
        <p id={`${id}-error`} role="alert" {...stylex.props(ui.error)}>
          {t('onboarding.avatarInvalid')}
        </p>
      )}
      {chosen && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={remove}
          disabled={disabled}
          xstyle={styles.remove}
        >
          {t('onboarding.avatarSkip')}
        </Button>
      )}
    </div>
  );
}
