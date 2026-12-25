import type { StyleXStyles } from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button/Button';
import { Icon } from '../../components/ui/Icon/Icon';
import { takeChosenFile } from './avatar-resize';

/**
 * True on a touch device with a camera. Always false on the server and on the first client render,
 * so hydration matches. Listing devices needs no permission and still reports the camera under the
 * `camera=()` Permissions-Policy: capture itself happens in the operating system's picker.
 */
function useCanTakePhoto() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return undefined;
    let active = true;
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((devices) => {
        if (active) setAvailable(devices.some((device) => device.kind === 'videoinput'));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return available;
}

type Props = {
  label: string;
  onPhoto: (photo: File) => void;
  disabled?: boolean;
  variant?: 'secondary' | 'ghost';
  /** Layout only, or matching a neighbouring text action. */
  xstyle?: StyleXStyles;
};

/** Opens the phone's own camera through a capture file input. Renders nothing without a camera. */
export function TakePhotoButton({
  label,
  onPhoto,
  disabled = false,
  variant = 'secondary',
  xstyle
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const available = useCanTakePhoto();
  if (!available) return null;
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="user"
        hidden
        disabled={disabled}
        data-testid="camera-input"
        onChange={(event) => {
          const photo = takeChosenFile(event.target);
          if (photo) onPhoto(photo);
        }}
      />
      <Button
        variant={variant}
        size="sm"
        leadingIcon={<Icon name="camera" />}
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        xstyle={xstyle}
      >
        {label}
      </Button>
    </>
  );
}
