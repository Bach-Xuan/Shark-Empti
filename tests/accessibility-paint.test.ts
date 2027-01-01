// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { waitForStablePaint } from './e2e/accessibility';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function paintFrames(...frames: object[][]) {
  vi.useFakeTimers();
  const fonts = { ready: Promise.resolve(), status: 'loaded' };
  const getAnimations = vi.fn(() => frames.shift() ?? []);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { fonts, getAnimations });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(callback, 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  return { fonts, getAnimations };
}

it('resamples a paused transition without waiting for its completion promise', async () => {
  const transition = {
    playState: 'running',
    get finished() { throw new Error('A paused animation may never finish'); },
  };
  const paused = { playState: 'paused' };
  const { getAnimations } = paintFrames([transition], [paused], [paused]);
  const settled = waitForStablePaint(100);
  await vi.advanceTimersByTimeAsync(48);
  await settled;
  expect(getAnimations).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it('requires two fresh quiet frames after a pending child transition', async () => {
  const { getAnimations } = paintFrames([], [{ pending: true }], [], []);
  const settled = waitForStablePaint(100);
  await vi.advanceTimersByTimeAsync(64);
  await settled;
  expect(getAnimations).toHaveBeenCalledTimes(4);
});

it('ignores infinite decoration but still checks font readiness on each frame', async () => {
  const pulse = { playState: 'running', effect: { getComputedTiming: () => ({ iterations: Infinity }) } };
  const { fonts, getAnimations } = paintFrames([pulse], [pulse], [pulse], [pulse]);
  const settled = waitForStablePaint(100);
  await vi.advanceTimersByTimeAsync(16);
  fonts.status = 'loading';
  await vi.advanceTimersByTimeAsync(16);
  fonts.status = 'loaded';
  await vi.advanceTimersByTimeAsync(32);
  await settled;
  expect(getAnimations).toHaveBeenCalledTimes(4);
});

it.each(['fonts', 'animation'])('fails and cancels pending work when %s never settle', async source => {
  const { fonts, getAnimations } = paintFrames();
  if (source === 'fonts') fonts.ready = new Promise<void>(() => {});
  else getAnimations.mockReturnValue([{ playState: 'running' }]);
  const failure = expect(waitForStablePaint(100)).rejects.toThrow('Accessibility scan blocked');
  await vi.advanceTimersByTimeAsync(100);
  await failure;
  expect(vi.getTimerCount()).toBe(0);
});
