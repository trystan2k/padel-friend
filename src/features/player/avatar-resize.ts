import { useEffect, useRef, useState } from 'react';
import { AVATAR_MAX_BYTES, AVATAR_MIME_TYPES, validateAvatarFile } from './player.validators';

/** Longest edge of a re-encoded photo: far above any size an avatar is drawn at. */
const MAX_EDGE = 2048;
const JPEG_QUALITY = 0.85;

/**
 * Reads a file input's choice and empties the input, so that choosing the same file again (from
 * either picker) still reports a change.
 */
export function takeChosenFile(input: HTMLInputElement): File | undefined {
  const file = input.files?.[0];
  input.value = '';
  return file;
}

/**
 * Makes a chosen photo fit the upload limit. A file already within it is returned untouched; a
 * larger one is redrawn (EXIF orientation applied, aspect ratio kept) and re-encoded as JPEG,
 * shrinking until it fits. Throws `INVALID_AVATAR` for an unsupported type and rejects when the
 * browser cannot decode the file as an image.
 */
export async function resizeAvatarFile(file: File): Promise<File> {
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type))
    throw new Error('INVALID_AVATAR');
  // No options: EXIF orientation is applied by default, and older browsers throw on 'from-image'.
  const bitmap = await createImageBitmap(file);
  try {
    if (file.size <= AVATAR_MAX_BYTES) {
      validateAvatarFile({ type: file.type, size: file.size });
      return file;
    }
    let scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    let blob = await encodeJpeg(bitmap, scale);
    while (blob.size > AVATAR_MAX_BYTES) {
      scale *= 0.75;
      blob = await encodeJpeg(bitmap, scale);
    }
    return new File([blob], `${file.name.replace(/\.[^.]*$/, '')}.jpg`, { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

function encodeJpeg(bitmap: ImageBitmap, scale: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error('INVALID_AVATAR'));
  // JPEG has no alpha: transparent areas would otherwise turn black.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('INVALID_AVATAR'))),
      'image/jpeg',
      JPEG_QUALITY
    )
  );
}

/**
 * Picker-side wrapper around `resizeAvatarFile`: only the latest choice wins. `prepare` resolves
 * to `null` when a newer choice, `cancel` or unmounting superseded it, so the caller ignores it.
 */
export function useAvatarResize() {
  const latest = useRef(0);
  const [processing, setProcessing] = useState(false);

  useEffect(
    () => () => {
      latest.current += 1;
    },
    []
  );

  function cancel() {
    latest.current += 1;
    setProcessing(false);
  }

  async function prepare(selected: File): Promise<{ file: File | null } | null> {
    const request = ++latest.current;
    setProcessing(true);
    const file = await resizeAvatarFile(selected).catch(() => null);
    if (request !== latest.current) return null;
    setProcessing(false);
    return { file };
  }

  return { processing, prepare, cancel };
}
