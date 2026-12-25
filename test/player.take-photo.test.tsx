/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TakePhotoButton } from '../src/features/player/TakePhotoButton';
import { stubCameraDevice } from './helpers/camera-device';

const onPhoto = vi.fn<(photo: File) => void>();
const element = <TakePhotoButton label="Take photo" onPhoto={onPhoto} />;
const action = () => screen.queryByRole('button', { name: 'Take photo' });
const mount = () => act(async () => void render(element));

afterEach(() => {
  cleanup();
  onPhoto.mockReset();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('TakePhotoButton', () => {
  it('is shown on a touch device with a camera and renders nothing on the server', async () => {
    stubCameraDevice();
    expect(renderToString(element)).toBe('');
    await mount();
    expect(action()).toBeTruthy();
  });

  it.each([
    { label: 'a fine pointer', device: { coarse: false } },
    { label: 'no camera', device: { kinds: ['audioinput'] } }
  ])('is hidden with $label', async ({ device }) => {
    stubCameraDevice(device);
    await mount();
    expect(action()).toBeNull();
  });

  it('is hidden where devices cannot be listed', async () => {
    stubCameraDevice();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    await mount();
    expect(action()).toBeNull();
  });

  it('opens the native camera from the keyboard and reports every shot, even a repeat', async () => {
    stubCameraDevice();
    await mount();
    const input = screen.getByTestId<HTMLInputElement>('camera-input');
    expect([input.accept, input.getAttribute('capture')]).toEqual(['image/*', 'user']);
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    await userEvent.tab();
    expect(document.activeElement).toBe(action());
    await userEvent.keyboard('{Enter}');
    expect(click).toHaveBeenCalledOnce();
    click.mockRestore();

    const shot = new File(['x'], 'shot.jpg', { type: 'image/jpeg' });
    await userEvent.upload(input, shot);
    await userEvent.upload(input, shot);
    expect(onPhoto.mock.calls).toEqual([[shot], [shot]]);
    expect(input.value).toBe('');
  });
});
