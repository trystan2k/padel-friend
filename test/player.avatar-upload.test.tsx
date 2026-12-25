/** @vitest-environment jsdom */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import { createI18n } from '../src/i18n/config';
import { AvatarUpload } from '../src/features/player/AvatarUpload';
import en from '../src/locales/en/translation.json';
import { stubCameraDevice } from './helpers/camera-device';

const mocks = vi.hoisted(() => ({
  upload: vi.fn<(file: File) => Promise<string>>(),
  finalize: vi.fn<() => Promise<unknown>>()
}));
vi.mock('../src/features/player/player.functions', () => ({
  completeAvatarUpload: mocks.finalize
}));
vi.mock('../src/features/player/avatar-upload', () => ({ uploadOwnerAvatar: mocks.upload }));

const copy = en.profile;
const decode = vi.fn<() => Promise<{ width: number; height: number; close: () => void }>>();
const bitmap = { width: 1, height: 1, close: () => {} };
const png = (name = 'me.png') => new File([new Uint8Array(8)], name, { type: 'image/png' });
const picker = () => screen.getByLabelText<HTMLInputElement>(copy.changePhoto);
const action = () => screen.queryByRole('button', { name: copy.avatarUploadAction });

beforeEach(() => {
  vi.resetAllMocks();
  stubCameraDevice();
  decode.mockResolvedValue(bitmap);
  vi.stubGlobal('createImageBitmap', decode);
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
  mocks.upload.mockResolvedValue('u/k.png');
  mocks.finalize.mockResolvedValue({});
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <AvatarUpload name="Ana" avatarUrl={null} onUploaded={() => {}} />
    </I18nextProvider>
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('AvatarUpload', () => {
  it('offers the upload only once the chosen photo is prepared', async () => {
    let release!: () => void;
    decode.mockReturnValueOnce(new Promise((resolve) => (release = () => resolve(bitmap))));
    const file = png();
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    await userEvent.upload(picker(), file);
    expect(status.textContent).toBe(copy.avatarProcessing);
    expect(action()).toBeNull();
    await act(async () => release());
    await userEvent.click(action()!);
    await waitFor(() => expect(mocks.finalize).toHaveBeenCalledOnce());
    expect(mocks.upload).toHaveBeenCalledWith(file);
  });

  it('uploads a photo taken with the camera', async () => {
    const takePhoto = await screen.findByRole('button', { name: copy.takePhoto });
    // Beside "Change photo", in one row.
    expect(takePhoto.parentElement).toBe(picker().closest('label')!.parentElement);
    const shot = png('shot.png');
    await userEvent.upload(screen.getByTestId('camera-input'), shot);
    await userEvent.click(action()!);
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith(shot));
  });

  it('shows the translated error for an undecodable file', async () => {
    decode.mockRejectedValueOnce(new Error('InvalidStateError'));
    await userEvent.upload(picker(), png('broken.png'));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.avatarInvalid);
    expect(action()).toBeNull();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('keeps only the latest choice when an earlier one finishes later', async () => {
    let release!: () => void;
    decode.mockReturnValueOnce(new Promise((resolve) => (release = () => resolve(bitmap))));
    await userEvent.upload(picker(), png('slow.png'));
    const fast = png('fast.png');
    await userEvent.upload(picker(), fast);
    await act(async () => release());
    await userEvent.click(action()!);
    expect(mocks.upload).toHaveBeenCalledWith(fast);
  });
});
