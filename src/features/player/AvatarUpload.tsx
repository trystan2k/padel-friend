import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { takeChosenFile, useAvatarResize } from './avatar-resize';
import { uploadOwnerAvatar } from './avatar-upload';
import { PhotoHelp } from './PhotoHelp';
import { completeAvatarUpload } from './player.functions';
import { playerInitials } from '../../lib/player-initials';
import { TakePhotoButton } from './TakePhotoButton';
import { Button } from '../../components/ui/Button/Button';
import { avatarRow as a, chips } from './profile-edit.styles';

type Props = {
  name: string;
  avatarUrl: string | null;
  onUploaded: (profile: Awaited<ReturnType<typeof completeAvatarUpload>>) => void;
};

export function AvatarUpload({ name, avatarUrl, onUploaded }: Props) {
  const { t } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const initials = playerInitials(name);
  const { processing, prepare, cancel } = useAvatarResize();

  useEffect(() => {
    if (!preview) return undefined;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function chooseFile(selected: File | undefined) {
    setError('');
    setFile(null);
    setPreview(null);
    if (!selected) {
      cancel();
      return;
    }
    const result = await prepare(selected);
    if (!result) return;
    if (!result.file) {
      setError('profile.avatarInvalid');
      return;
    }
    setFile(result.file);
    setPreview(URL.createObjectURL(result.file));
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const objectKey = await uploadOwnerAvatar(file);
      const profile = await completeAvatarUpload({ data: { objectKey } });
      onUploaded(profile);
      setFile(null);
      setPreview(null);
    } catch (cause) {
      // Keep uploaded objects on failure; a later GC task will retire unused keys.
      if (cause instanceof Error && cause.message === 'UNAUTHENTICATED') {
        window.location.assign('/login?next=/dashboard');
        return;
      }
      setError('profile.avatarFailed');
    } finally {
      setUploading(false);
    }
  }

  const uploadId = useId();
  return (
    <div {...stylex.props(a.row)}>
      {preview || avatarUrl ? (
        <img
          src={preview ?? avatarUrl ?? undefined}
          alt={t('profile.avatarAlt', { name })}
          {...stylex.props(a.avatar)}
        />
      ) : (
        <span {...stylex.props(a.avatar)}>
          <span aria-hidden="true">{initials}</span>
          <span {...stylex.props(chips.srOnly)}>{t('profile.avatarAlt', { name })}</span>
        </span>
      )}
      <div {...stylex.props(a.body)}>
        <div {...stylex.props(a.actions)}>
          <label htmlFor={uploadId} {...stylex.props(a.change)}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              {...stylex.props(a.icon)}
            >
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
            {t('profile.changePhoto')}
            <input
              id={uploadId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              aria-describedby={error ? 'avatar-error' : 'avatar-help'}
              onChange={(event) => void chooseFile(takeChosenFile(event.target))}
              {...stylex.props(a.file)}
            />
          </label>
          <TakePhotoButton
            label={t('profile.takePhoto')}
            onPhoto={(photo) => void chooseFile(photo)}
            disabled={uploading}
            variant="ghost"
            xstyle={a.takePhoto}
          />
        </div>
        <PhotoHelp
          helpId="avatar-help"
          help={t('profile.avatarHelp')}
          status={processing ? t('profile.avatarProcessing') : ''}
        />
        {file && (
          <Button variant="secondary" onClick={() => void upload()} disabled={uploading}>
            {uploading ? t('profile.avatarUploading') : t('profile.avatarUploadAction')}
          </Button>
        )}
        {uploading && <output {...stylex.props(a.help)}>{t('profile.avatarUploading')}</output>}
        {error && (
          <p id="avatar-error" role="alert" {...stylex.props(a.error)}>
            {t(error)}
          </p>
        )}
      </div>
    </div>
  );
}
