import type { Dialog, Page } from '@playwright/test';

// Browsers may skip beforeunload. Dismiss unexpected dialogs to unblock
// navigation, then fail the test without logging potentially private text.
export async function reloadWithConfirmation(page: Page) {
  let confirmed = false;
  const unexpected: string[] = [];
  const handled: Promise<void>[] = [];
  const settle = (operation: Promise<void>) => {
    handled.push(operation.catch(() => { unexpected.push('dialog handling failed'); }));
  };
  const handle = (dialog: Dialog) => {
    const type = dialog.type();
    if (type === 'beforeunload' && !confirmed) {
      confirmed = true;
      settle(dialog.accept());
    } else {
      unexpected.push(type);
      settle(dialog.dismiss());
    }
  };
  page.on('dialog', handle);
  const navigation = await page.reload().then(() => ({ ok: true as const }), (error: unknown) => ({ ok: false as const, error }))
    .finally(() => page.off('dialog', handle));
  await Promise.all(handled);
  if (unexpected.length) throw new Error('Unexpected reload dialog: ' + unexpected.join(', '));
  if (!navigation.ok) throw navigation.error;
}
