import { expect, test } from './fixtures';
import { publishForumFixture } from './community-fixtures';
import { signInDemo } from './auth';
import { accessibilityViolations } from './accessibility';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { translations } from '../../src/lib/translations';
import { uiMessage } from '../../src/lib/i18n';
import { SUBJECT_IDS } from '../../src/lib/subjects';
import { jobMessages } from '../../src/lib/i18n/jobs';
import { observeReaderTimeouts } from './reader-timeouts';
import { requireLocalEmulators } from '../../scripts/lib/demo-build.mjs';

const forumAvatar = 'https://lh3.googleusercontent.com/a/shark-forum-fixture=s64-c';

test.beforeAll(async ({}, worker) => {
  requireLocalEmulators();
  const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-shark-empti' }));
  for (const subject of SUBJECT_IDS) {
    const post = db.doc(`posts/a11y-${worker.project.name}-${subject}`);
    await post.set({
      title: `Accessible discussion ${subject}`, content: 'A public learning discussion.', subject,
      authorId: 'fixture', authorName: 'Fixture', authorPhoto: forumAvatar,
      createdAt: Timestamp.now(), likesCount: 0, commentsCount: 0, likedBy: [],
    });
    await publishForumFixture(post);
  }
});

// Keep later projects' feeds independent of how many browsers ran before them.
test.afterAll(async ({}, worker) => {
  requireLocalEmulators();
  const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-shark-empti' }));
  const batch = db.batch();
  for (const subject of SUBJECT_IDS) {
    const id = `a11y-${worker.project.name}-${subject}`;
    batch.delete(db.doc(`posts/${id}`));
    batch.delete(db.doc(`forumPosts/${id}`));
  }
  await batch.commit();
});

// Each combination has its own browser context, reader observer and time budget.
for (const lang of ['en', 'vi'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`full accessibility checks cover Setup, community lists and expanded landscape chat in ${lang}/${theme}`, async ({ page }) => {
      test.setTimeout(240000);
      const readerTimeouts = await observeReaderTimeouts(page);
      const postPath = `/forum/a11y-${test.info().project.name}-math`;
      // Exercise the real avatar filter without allowing any external image traffic.
      await page.route(forumAvatar, route => {
        const request = route.request();
        if (request.method() !== 'GET' || request.resourceType() !== 'image') return route.abort('blockedbyclient');
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32" fill="navy"/></svg>',
        });
      });
      await signInDemo(page);
      const scan = async (state: string) => {
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
        expect.soft(await accessibilityViolations(page), state).toEqual([]);
      };
      await page.emulateMedia({ reducedMotion: theme === 'dark' ? 'reduce' : 'no-preference' });
      await page.evaluate(({ lang, theme }) => {
        localStorage.setItem('shark_lang', lang); localStorage.setItem('shark_theme', theme);
        document.cookie = 'shark_preferences=v1.' + lang + '.' + theme + '; Path=/; SameSite=Lax';
        window.dispatchEvent(new StorageEvent('storage', { key: 'shark_lang', newValue: lang }));
        window.dispatchEvent(new StorageEvent('storage', { key: 'shark_theme', newValue: theme }));
      }, { lang, theme });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect.poll(() => page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(theme === 'dark');
      await expect(page.getByLabel(translations[lang].numQuestions, { exact: true })).toBeVisible();
      await scan(`Setup ${lang}/${theme}`);
      await page.evaluate(() => localStorage.setItem('shark_help_dashboard_seen', 'true'));
      await page.getByRole('navigation', { name: uiMessage(lang, 'navigation.main') }).getByRole('button', { name: translations[lang].dashboard, exact: true }).click();
      await expect(page.getByRole('heading', { name: translations[lang].noHistory, exact: true })).toBeVisible();
      await scan(`Empty dashboard ${lang}/${theme}`);
      await page.evaluate(() => localStorage.setItem('shark_help_playground_seen', 'true'));
      await page.getByRole('navigation', { name: uiMessage(lang, 'navigation.main') }).getByRole('button', { name: translations[lang].playground, exact: true }).click();
      await expect(page.getByRole('tab', { name: translations[lang].flashcards, exact: true })).toBeVisible();
      await scan(`Flashcard setup ${lang}/${theme}`);
      await page.getByRole('tab', { name: translations[lang].practice, exact: true }).click();
      await scan(`Practice setup ${lang}/${theme}`);
      await page.setViewportSize({ width: 844, height: 390 });
      await page.getByRole('button', { name: translations[lang].askShark, exact: true }).click();
      const minimize = page.getByRole('button', { name: uiMessage(lang, 'aichatbot.minimize_chat'), exact: true });
      await expect(minimize).toBeInViewport();
      const messages = page.getByRole('log', { name: uiMessage(lang, 'aichatbot.messages') });
      await messages.focus();
      await expect(messages).toBeFocused();
      await scan(`Expanded landscape chat ${lang}/${theme}`);
      await minimize.click();
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/forum');
      const postLink = page.locator(`a[href="${postPath}"]`);
      const post = page.locator('main .card-duo').filter({ has: postLink });
      await expect(post.getByText('Accessible discussion math', { exact: true })).toBeVisible();
      const avatar = post.locator('img');
      await expect(avatar).toBeVisible();
      await expect(avatar).toHaveAttribute('src', forumAvatar);
      await expect(avatar).toHaveJSProperty('naturalWidth', 64);
      await expect(page.locator('main img:not([alt=""])')).toHaveCount(0);
      await scan(`Forum ${lang}/${theme}`);
      await page.goto(postPath);
      await expect(page.getByText('A public learning discussion.', { exact: true })).toBeVisible();
      await scan(`Forum detail ${lang}/${theme}`);
      await page.goto('/arena');
      await expect(page.getByText(translations[lang].noArenaExams, { exact: true }).or(page.locator('main a[href^="/arena/"]')).first()).toBeVisible();
      await scan(`Arena ${lang}/${theme}`);
      await page.goto('/profile');
      await expect(page.getByRole('heading', { name: jobMessages[lang].title, exact: true })).toBeVisible();
      await expect(page.getByRole('main').getByRole('img', { name: lang === 'vi' ? 'Ảnh đại diện' : 'Profile picture', exact: true })).toBeVisible();
      await scan(`Profile ${lang}/${theme}`);
      expect(readerTimeouts).toEqual([]);
    });
  }
}
