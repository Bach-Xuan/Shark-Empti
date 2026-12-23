import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { forumReactionId } from '../../src/lib/community-privacy';
import { readPerformanceBuild } from '../../scripts/lib/performance-build.mjs';
import { signInDemoUid } from '../e2e/auth';
import { test, expect } from '../e2e/fixtures';

test('authenticated Forum with math, pagination and owner reactions', async ({ page, browser }, info) => {
  const uid = await signInDemoUid(page);
  // Measure a returning learner without the first-visit help overlay.
  await page.evaluate(() => localStorage.setItem('shark_help_forum_seen', 'true'));
  const db = getFirestore();
  const prefix = 'perf-' + randomUUID();
  const seed = db.batch(), cleanup = db.batch();
  const newest = Date.now() + 60_000;
  for (let i = 0; i < 100; i++) {
    const post = db.doc('forumPosts/' + prefix + '-' + i);
    const liked = i % 10 === 0;
    seed.create(post, {
      authorId: 'fixture-author', authorName: 'Fixture', authorPhoto: '', privacyVersion: 1,
      title: 'Forum sample ' + i, content: liked ? 'Solve $x^2=4$' : 'Public post', subject: 'math',
      commentsCount: 0, likesCount: Number(liked), createdAt: Timestamp.fromMillis(newest - i),
    });
    cleanup.delete(post);
    if (liked) {
      const key = await forumReactionId({ postId: post.id });
      const reaction = db.doc('users/' + uid + '/forumReactions/' + key);
      seed.create(reaction, { postId: post.id, liked: true, privacyVersion: 1 });
      cleanup.delete(reaction);
    }
  }
  await seed.commit();
  try {
    const samples = [];
    for (const posts of [50, 100]) {
      const start = performance.now();
      if (posts === 50) await page.goto('/forum');
      else await page.getByRole('button', { name: 'Load more', exact: true }).click();
      await page.waitForFunction(({ prefix, posts }) =>
        document.querySelectorAll('a[href^="/forum/' + prefix + '-"]').length === posts &&
        document.querySelectorAll('.katex').length === posts / 10 &&
        document.querySelectorAll('button[aria-label="Like post"][aria-pressed="true"]:enabled').length === posts / 10,
      { prefix, posts });
      const nodes = await page.evaluate(() => new Promise<number>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.getElementsByTagName('*').length)));
      }));
      samples.push({ posts, formulas: posts / 10, ownLikes: posts / 10, wallMs: performance.now() - start, nodes });
    }
    await expect(page.getByRole('button', { name: 'Like post', exact: true })).toHaveCount(100);
    const { buildId, installedDependencyLockSha256 } = readPerformanceBuild(process.cwd());
    const report = {
      buildId, installedDependencyLockSha256, browser: browser.version(), project: info.project.name,
      scope: 'Demo only. Wall time includes automation, data readiness and two animation frames. Navigation then append.',
      samples,
    };
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync('reports/populated-' + info.project.name + '.json', JSON.stringify(report, null, 2));
  } finally {
    await cleanup.commit();
  }
});
