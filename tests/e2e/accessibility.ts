import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const localRequire = createRequire(`${process.cwd()}/package.json`);

// Run the entire wait in the page. A paused or replaced animation's finished
// promise can remain pending after it stops affecting the next paint.
export async function waitForStablePaint(timeoutMs: number) {
  let frame = 0;
  let quietFrames = 0;
  let timer: number | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(
      `Accessibility scan blocked: fonts or finite animations did not settle within ${timeoutMs} ms`,
    )), timeoutMs);
  });
  try {
    await Promise.race([document.fonts.ready, deadline]);
    while (quietFrames < 2) {
      const paint = new Promise<void>(resolve => {
        frame = requestAnimationFrame(() => resolve());
      });
      await Promise.race([paint, deadline]);
      // A child colour transition may start just as its parent finishes.
      const moving = document.getAnimations().some(animation =>
        (animation.pending || animation.playState === 'running') &&
        animation.effect?.getComputedTiming().iterations !== Infinity,
      );
      quietFrames = moving || document.fonts.status !== 'loaded' ? 0 : quietFrames + 1;
    }
  } finally {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
}

export async function accessibilityViolations(page: Page, rules?: string[]) {
  // Fail here if the page never settles. Never run axe on an intermediate frame.
  await page.evaluate(waitForStablePaint, 10_000);
  // Run the local audit via browser automation without weakening the application CSP.
  await page.evaluate(readFileSync(localRequire.resolve('axe-core/axe.min.js'), 'utf8'));
  return page.evaluate(async (selectedRules) => {
    const axe = (window as unknown as {
      axe: { run: (options: unknown) => Promise<{ violations: Array<{
        id: string;
        nodes: Array<{ target: string[]; html: string; failureSummary: string }>;
      }> }> };
    }).axe;
    const runOnly = selectedRules
      ? { type: 'rule', values: selectedRules }
      : { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] };
    return (await axe.run({ runOnly })).violations.map(item => ({
      id: item.id,
      nodes: item.nodes.slice(0, 6).map(node => ({ target: node.target, html: node.html, failure: node.failureSummary })),
    }));
  }, rules);
}
