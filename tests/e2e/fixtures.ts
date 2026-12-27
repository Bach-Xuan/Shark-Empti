import { test as base, expect, type Dialog, type Page, type Route } from '@playwright/test';
import { allowedVerificationRequest } from './network-policy';
import { requireLocalEmulators } from '../../scripts/lib/demo-build.mjs';

type FaultRoutes = Map<string, (route: Route) => Promise<void>>;

export const test = base.extend<{ faultRoutes: FaultRoutes }>({
  faultRoutes: async ({}, provideRoutes) => { await provideRoutes(new Map()); },
  context: async ({ context, faultRoutes }, provideContext) => {
    requireLocalEmulators();
    await context.route('**/*', route => {
      const request = route.request();
      if (!allowedVerificationRequest(request.url(), request.method(), request.resourceType())) return route.abort('blockedbyclient');
      // Faults share the destination guard instead of adding a routing layer.
      const fault = faultRoutes.get(new URL(request.url()).pathname);
      return fault ? fault(route) : route.continue();
    });
    await provideContext(context);
  },
});

// A browser can skip beforeunload on one reload but show it on the next.
// Always remove this handler, including when navigation fails or no prompt appears.
export async function reloadWithConfirmation(page: Page) {
  const accept = (dialog: Dialog) => dialog.accept();
  page.on('dialog', accept);
  try {
    await page.reload();
  } finally {
    page.off('dialog', accept);
  }
}

export { expect };
