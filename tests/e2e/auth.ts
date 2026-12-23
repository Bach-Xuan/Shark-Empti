import { randomUUID } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Page } from '@playwright/test';
import { expect } from './fixtures';

// The Emulator's generated email pool can reuse a learner who already consented.
export async function createDemoIdentity(popup: Page) {
  await popup.waitForLoadState('load');
  await popup.getByText('Add new account', { exact: true }).click();
  await popup.getByText('Auto-generate user information', { exact: true }).click();
  const email = 'learner-' + randomUUID() + '@example.com';
  await popup.locator('#email-input').fill(email);
  await popup.getByRole('button', { name: /sign in with google/i }).click();
  return email;
}

export async function signInDemo(page: Page, route = '/login') {
  await page.goto(route);
  await page.getByRole('checkbox', { name: /I confirm that I am at least 16/ }).check();
  const ready = page.waitForEvent('popup');
  await page.getByRole('button', { name: /Google/i }).click();
  const popup = await ready;
  const email = await createDemoIdentity(popup);
  await page.getByRole('heading', { name: 'Before you continue' }).waitFor();
  await page.getByRole('checkbox', { name: /^I am at least 16/ }).check();
  await expect(page.getByRole('checkbox', { name: /^I am at least 16/ })).toBeChecked();
  await page.getByRole('button', { name: 'Confirm and continue' }).click();
  await expect(page).toHaveURL('http://127.0.0.1:9002/');
  await page.getByRole('button', { name: 'GOT IT', exact: true }).click();
  await page.getByRole('button', { name: 'Minimize chat' }).click();
  await expect(page.getByRole('button', { name: 'ACTIVITY CALENDAR', exact: true })).toBeVisible();
  return email;
}

/** Identify the account created by this page even when other learners sign in. */
export async function signInDemoUid(page: Page) {
  const email = await signInDemo(page);
  const app = getApps()[0] ?? initializeApp({ projectId: 'demo-shark-empti' });
  return (await getAuth(app).getUserByEmail(email)).uid;
}
