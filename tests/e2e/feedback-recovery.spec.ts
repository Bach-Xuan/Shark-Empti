import { observeReaderTimeouts } from './reader-timeouts';
import { accessibilityViolations } from './accessibility';
import { expect, test } from './fixtures';
import { signInDemoUid } from './auth';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { translations } from '../../src/lib/translations';
import { uiMessage } from '../../src/lib/i18n';

test('numeric answers stay local and limited evidence is readable in both themes', async ({ page }) => {
  test.setTimeout(180000);
  await signInDemoUid(page);
  const calls: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/ai/generations') calls.push(request.postDataJSON().operation);
  });
  await page.getByPlaceholder('e.g. Calculus, Redox reactions...').fill('Addition');
  await page.getByText(translations.en.shortAnswer, { exact: true }).click();
  await expect(page.getByRole('radio', { name: translations.en.shortAnswer })).toBeChecked();
  await page.getByRole('textbox', { name: 'Number of Questions' }).fill('1');
  await page.getByRole('button', { name: /start learning/i }).click();
  const input = page.getByRole('textbox', { name: translations.en.shortAnswer });
  const submit = page.getByRole('button', { name: translations.en.submitAnswer });
  await expect(input).toHaveAttribute('inputmode', 'decimal');
  await expect(input).toHaveAttribute('maxlength', '4');
  await expect(page.getByRole('button', { name: 'Toggle sign' })).toHaveCount(0);
  await input.pressSequentially('a+*#.,');
  await expect(input).toHaveValue('');
  await expect(submit).toBeDisabled();
  const slots = page.locator('[data-slot="answer"]');
  await expect(slots).toHaveCount(4);
  const box = await slots.first().boundingBox();
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1);
  await input.press('-');
  await expect(submit).toBeDisabled();
  await expect(slots.nth(1)).toHaveAttribute('data-active', 'true');
  await input.pressSequentially('.-,');
  await expect(input).toHaveValue('-');
  await input.pressSequentially('0-,');
  await expect(submit).toBeDisabled();
  await input.pressSequentially('.-53');
  await expect(input).toHaveValue('-0,5');
  await expect(slots).toHaveCount(4);
  await input.press('Enter');
  await expect(input).toBeEnabled();
  await input.press('ArrowLeft');
  await input.press('ArrowLeft');
  await input.press('Backspace');
  await expect(input).toHaveValue('-0,5');
  await input.press('End');
  await input.press('Backspace');
  await expect(input).toHaveValue('-0,');
  await expect(submit).toBeDisabled();
  await input.press('2');
  const first = { position: { x: box!.width / 2, y: box!.height / 2 } };
  if (test.info().project.use.hasTouch) await input.tap(first);
  else await input.click(first);
  await input.press('0');
  await expect(input).toHaveValue('00,2');
  await input.clear();
  expect(await input.evaluate(field => {
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    return field.dispatchEvent(paste);
  })).toBe(false);
  await input.pressSequentially('4.0');
  await input.press('Enter');
  await expect(input).toHaveValue('4.0');
  await expect(submit).toBeEnabled();
  await submit.click();
  await page.getByRole('button', { name: /finish|results/i }).click();
  const section = page.getByRole('region', { name: 'Estimated skill scores' });
  await expect(section.getByRole('note')).toContainText('Limited evidence');
  expect(calls).not.toContain('short-answer-analysis');
  const low = section.getByText('39/100');
  await expect(low).toBeVisible();
  const warning = section.getByText('64/100');
  await expect(warning).toBeVisible();
  const light = await low.evaluate(element => getComputedStyle(element).color);
  const amber = await warning.evaluate(element => getComputedStyle(element).color);
  expect(amber).not.toBe(light);
  expect(await accessibilityViolations(page, ['color-contrast'])).toEqual([]);
  await page.getByRole('button', { name: uiMessage('en', 'navigation.toggle_theme') }).click();
  await expect(page.locator('html.dark')).toHaveCount(1);
  expect(await accessibilityViolations(page, ['color-contrast'])).toEqual([]);
  const dark = await low.evaluate(element => getComputedStyle(element).color);
  const darkAmber = await warning.evaluate(element => getComputedStyle(element).color);
  expect(dark).not.toBe(light);
  expect(darkAmber).not.toBe(amber);
  expect(darkAmber).not.toBe(dark);
});

test('recovered feedback survives a denied save, reaches the same History/Dashboard/report, and is not generated twice', async ({ page, faultRoutes }) => {
  const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-shark-empti' }));
  const uid = await signInDemoUid(page);
  const lock = db.doc('_accountLocks/' + uid);
  let feedbackUnavailable = true, generations = 0;
  faultRoutes.set('/api/ai/generations', async route => {
    const input = route.request().postDataJSON();
    if (input.operation !== 'personalized-quiz-feedback') return route.continue();
    if (feedbackUnavailable) return route.fulfill({ status: 400, json: { code: 'AI-REQUEST-FAILED', error: 'Synthetic feedback failure' } });
    generations++;
    faultRoutes.set('/api/ai/generations/' + input.generationId + '/attempt', async attempt => {
      const response = await attempt.fetch();
      const value = await response.json();
      // The real response completes before the persistence transaction observes the lock.
      if (value.state === 'succeeded') await lock.set({ status: 'synthetic-save-failure' });
      await attempt.fulfill({ response, json: value });
    });
    await route.continue();
  });
  try {
    await page.getByPlaceholder('e.g. Calculus, Redox reactions...').fill('Addition');
    await page.getByRole('textbox', { name: 'Number of Questions' }).fill('1');
    await page.getByRole('button', { name: /start learning/i }).click();
    await page.getByRole('button', { name: '4', exact: true }).click();
    await page.getByRole('button', { name: /finish|results/i }).click();
    const retry = page.getByRole('button', { name: uiMessage('en', 'resultview.retry'), exact: true });
    await expect(retry).toBeVisible();
    const saved = await db.collection('users/' + uid + '/history').get();
    expect(saved.size).toBe(1);
    const completedAt = saved.docs[0].get('date').toMillis();
    const historyRef = saved.docs[0].ref;
    feedbackUnavailable = false;
    await retry.click();
    await expect.poll(() => generations).toBe(1);
    await expect.poll(async () => (await lock.get()).exists).toBe(true);
    await expect(retry).toBeVisible();
    expect((await historyRef.get()).get('analysis')).toBeUndefined();
    expect(generations).toBe(1);
    await lock.delete();
    await retry.click();
    await expect(page.getByText('Practice daily', { exact: true }).first()).toBeVisible();
    expect(generations).toBe(1);
    expect((await db.collection('users/' + uid + '/history').get()).size).toBe(1);
    expect((await historyRef.get()).get('analysis.en.recommendations')).toEqual(['Practice daily']);
    expect((await historyRef.get()).get('analysis.skillEvidence.applicationSkill.evidenceQuestionIndices')).toEqual([0]);
    await expect(page.getByText('Limited evidence')).toBeVisible();
    expect((await historyRef.get()).get('analysis.vi.recommendations')).toEqual(['Luyện tập hằng ngày']);
    expect((await historyRef.get()).get('date').toMillis()).toBe(completedAt);
    await page.evaluate(() => localStorage.setItem('shark_help_dashboard_seen', 'true'));
    await page.getByRole('navigation', { name: uiMessage('en', 'navigation.main') }).getByRole('button', { name: translations.en.dashboard, exact: true }).click();
    await expect(page.getByText('Practice daily', { exact: true }).first()).toBeVisible();
    const skills = page.getByRole('region', { name: 'Estimated skill scores' });
    await expect(skills.getByRole('note')).toContainText('Limited evidence');
    await expect(skills.getByRole('note')).toContainText('No direct evidence');
    await page.getByRole('button', { name: 'Language', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Tiếng Việt', exact: true }).click();
    const readerTimeouts = await observeReaderTimeouts(page);
    await page.goto('/profile');
    await page.getByRole('button', { name: translations.vi.exportReport, exact: true }).click();
    await page.getByRole('checkbox', { name: /Phép cộng/ }).check();
    await page.getByRole('button', { name: translations.vi.generateReport, exact: true }).click();
    const report = page.getByRole('dialog');
    await expect(report.getByRole('note')).toContainText('Ít bằng chứng');
    await expect(report.getByText('Luyện tập hằng ngày', { exact: true }).first()).toBeVisible();
    await expect(report.getByText('Practice daily', { exact: true })).toHaveCount(0);
    await expect(report.getByRole('button', { name: translations.vi.printReport, exact: true })).toBeEnabled();
    expect(readerTimeouts).toEqual([]);
  } finally { await lock.delete(); }
});

test('a learner with no sessions can open the academic report and return to Profile', async ({ page }) => {
  await signInDemoUid(page);
  await page.goto('/profile');
  const start = page.getByRole('button', { name: translations.en.exportReport, exact: true });
  await expect(start).toBeEnabled();
  await expect(page.getByText(translations.en.noHistory, { exact: true })).toHaveCount(0);
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: uiMessage('en', 'navigation.toggle_theme') }).click();
    await expect(page.locator('html.dark')).toHaveCount(theme === 'dark' ? 1 : 0);
    await start.click();
    const select = page.getByRole('dialog');
    await expect(select.getByRole('status').filter({ hasText: translations.en.noHistory })).toBeVisible();
    const generate = select.getByRole('button', { name: translations.en.generateReport });
    await expect(generate).toBeDisabled();
    if (theme === 'dark') {
      await page.setViewportSize({ width: 320, height: 740 });
      await expect.poll(() => generate.evaluate(button => {
        const bounds = button.getBoundingClientRect();
        const dialog = button.closest('[role="dialog"]')!.getBoundingClientRect();
        return bounds.left >= Math.max(dialog.left, 0) && bounds.right <= Math.min(dialog.right, window.innerWidth);
      })).toBe(true);
    }
    expect(await accessibilityViolations(page, ['color-contrast']), theme).toEqual([]);
    await select.getByRole('button', { name: translations.en.cancel, exact: true }).click();
    await expect(select).toHaveCount(0);
    await expect(start).toBeFocused();
  }
});
