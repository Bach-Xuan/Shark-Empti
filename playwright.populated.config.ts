import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The shared config checks the build fingerprint and both local Emulator ports.
if (process.env.E2E_PRODUCTION !== 'true' || process.env.BROWSER_FLOOR_CONFIG) {
  throw new Error('Use E2E_PRODUCTION=true and a local demo build for the populated benchmark.');
}
export default defineConfig(base, { testDir: './tests/performance' });
