import { describe, expect, it, vi } from 'vitest';
import { closeActors } from '../e2e/verify-fixture';

type Actor = Parameters<typeof closeActors>[0][number];

function actor(name: string, errors: string[], broken = false) {
  const fail = () => Promise.reject(new Error(name + ' is gone\nstack'));
  const close = vi.fn<() => Promise<void>>(broken ? fail : async () => {});
  const video = {
    saveAs: vi.fn<(path: string) => Promise<void>>(broken ? fail : async () => {}),
    delete: vi.fn<() => Promise<void>>(async () => {})
  };
  const value: Actor = {
    email: name + '@example.com',
    drain: () => errors,
    page: { context: () => ({ close }), video: () => video }
  };
  return { value, close, video };
}

const testInfo = () => ({
  outputPath: (file: string) => '/out/' + file,
  attachments: [] as Array<{ name: string; contentType: string }>
});

describe('verify-feature fixture teardown', () => {
  it('reports unexpected browser errors and attaches one video per actor', async () => {
    const info = testInfo();
    const owner = actor('verify.owner', ['console: boom', 'http 400 expected']);
    await expect(closeActors([owner.value], [/http 400/], info)).resolves.toEqual({
      unexpected: ['verify.owner: console: boom'],
      failures: []
    });
    expect(owner.video.saveAs).toHaveBeenCalledWith('/out/video-verify.owner.webm');
    expect(info.attachments.map((file) => file.name)).toEqual(['video-verify.owner']);
  });

  it('closes the other actors and keeps their errors when one cannot be torn down', async () => {
    const info = testInfo();
    const owner = actor('verify.owner', ['console: first'], true);
    const guest = actor('verify.guest', ['console: second']);
    await expect(closeActors([owner.value, guest.value], [], info)).resolves.toEqual({
      unexpected: ['verify.owner: console: first', 'verify.guest: console: second'],
      failures: [
        'verify.owner: context not closed: Error: verify.owner is gone',
        'verify.owner: video not saved: Error: verify.owner is gone'
      ]
    });
    expect(guest.close).toHaveBeenCalled();
    expect(info.attachments.map((file) => file.name)).toEqual(['video-verify.guest']);
  });
});
