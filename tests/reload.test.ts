import { expect, it, vi } from 'vitest';
import type { Page, Dialog } from '@playwright/test';
import { reloadWithConfirmation } from './e2e/reload';

function fixture(types: string[], failure = false) {
  const accept = vi.fn(async () => {}), dismiss = vi.fn(async () => {}), off = vi.fn();
  let handler: (dialog: Dialog) => void;
  const page = {
    on: (_: string, fn: typeof handler) => { handler = fn; }, off,
    reload: async () => {
      for (const type of types) handler({ type: () => type, accept, dismiss } as unknown as Dialog);
      if (failure) throw Error('Reload failed');
    },
  } as unknown as Page;
  return { run: () => reloadWithConfirmation(page), accept, dismiss, off };
}

it('accepts at most one unload confirmation and always detaches the listener', async () => {
  for (const types of [[], ['beforeunload']]) {
    const test = fixture(types);
    await test.run();
    expect(test.accept).toHaveBeenCalledTimes(types.length);
    expect(test.off).toHaveBeenCalledOnce();
  }
  const test = fixture(['beforeunload', 'alert', 'confirm', 'prompt', 'beforeunload']);
  await expect(test.run()).rejects.toThrow('alert, confirm, prompt, beforeunload');
  expect(test.accept).toHaveBeenCalledOnce();
  expect(test.dismiss).toHaveBeenCalledTimes(4);
  expect(test.off).toHaveBeenCalledOnce();
  const closed = fixture(['beforeunload']);
  closed.accept.mockRejectedValueOnce(new Error('private dialog content'));
  await expect(closed.run()).rejects.toThrow('Unexpected reload dialog: dialog handling failed');
  expect(closed.off).toHaveBeenCalledOnce();
  const failed = fixture([], true);
  await expect(failed.run()).rejects.toThrow('Reload failed');
  expect(failed.off).toHaveBeenCalledOnce();
});
