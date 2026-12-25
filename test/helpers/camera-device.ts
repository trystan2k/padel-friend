import { vi } from 'vitest';

/** Fakes what the "Take photo" action detects: the pointer type and the device list. */
export function stubCameraDevice({ coarse = true, kinds = ['videoinput'] } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query === '(pointer: coarse)'
  }));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { enumerateDevices: () => Promise.resolve(kinds.map((kind) => ({ kind }))) }
  });
}
