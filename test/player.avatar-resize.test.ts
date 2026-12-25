/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resizeAvatarFile } from '../src/features/player/avatar-resize';
import { AVATAR_MAX_BYTES } from '../src/features/player/player.validators';

const close = vi.fn<() => void>();
const decode =
  vi.fn<
    (
      file: Blob,
      options?: ImageBitmapOptions
    ) => Promise<Record<'width' | 'height', number> & { close: () => void }>
  >();
const drawImage = vi.fn<CanvasRenderingContext2D['drawImage']>();
/** Byte sizes the fake encoder returns, one per attempt. */
let encodedSizes: number[] = [];
let canvases: [number, number][] = [];

const file = (size: number, name = 'me.png', type = 'image/png') =>
  new File([new Uint8Array(size)], name, { type });

beforeEach(() => {
  vi.resetAllMocks();
  encodedSizes = [];
  canvases = [];
  decode.mockResolvedValue({ width: 4000, height: 3000, close });
  vi.stubGlobal('createImageBitmap', decode);
  Object.assign(HTMLCanvasElement.prototype, {
    getContext: () => ({ fillRect: () => {}, drawImage }),
    toBlob(this: HTMLCanvasElement, callback: BlobCallback, type: string) {
      canvases.push([this.width, this.height]);
      callback(new Blob([new Uint8Array(encodedSizes.shift() ?? 1)], { type }));
    }
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resizeAvatarFile', () => {
  it('returns a decodable file within the limit untouched', async () => {
    const original = file(AVATAR_MAX_BYTES);
    await expect(resizeAvatarFile(original)).resolves.toBe(original);
    expect(canvases).toEqual([]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('re-encodes an oversized photo as an oriented JPEG with the same aspect ratio', async () => {
    const result = await resizeAvatarFile(file(AVATAR_MAX_BYTES + 1));
    // No options: orientation is applied by default, and older browsers reject the option.
    expect(decode.mock.calls[0]).toEqual([expect.any(File)]);
    expect([result.name, result.type]).toEqual(['me.jpg', 'image/jpeg']);
    expect(canvases).toEqual([[2048, 1536]]);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2048, 1536);
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps shrinking until the output fits', async () => {
    encodedSizes = [AVATAR_MAX_BYTES + 1, AVATAR_MAX_BYTES];
    const result = await resizeAvatarFile(file(AVATAR_MAX_BYTES * 5));
    expect(result.size).toBe(AVATAR_MAX_BYTES);
    expect(canvases).toEqual([
      [2048, 1536],
      [1536, 1152]
    ]);
  });

  it('rejects an undecodable file and an unsupported type', async () => {
    decode.mockRejectedValueOnce(new Error('InvalidStateError'));
    await expect(resizeAvatarFile(file(8))).rejects.toThrow('InvalidStateError');
    await expect(resizeAvatarFile(file(8, 'a.gif', 'image/gif'))).rejects.toThrow('INVALID_AVATAR');
  });
});
