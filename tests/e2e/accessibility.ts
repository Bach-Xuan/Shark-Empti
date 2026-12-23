import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const localRequire = createRequire(`${process.cwd()}/package.json`);

export async function accessibilityViolations(page: Page, rules?: string[]) {
  // Measure stable text, not intermediate fade/colour transitions. Infinite
  // decorative effects must not make accessibility verification hang.
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Inherited colours can start a new child transition as a parent finishes.
    // Recheck after paint so a cancelled or replaced transition cannot end the wait.
    let quietFrames = 0;
    while (quietFrames < 2) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const finite = document.getAnimations().filter(animation =>
        (animation.pending || animation.playState === 'running') &&
        animation.effect?.getComputedTiming().iterations !== Infinity,
      );
      quietFrames = finite.length ? 0 : quietFrames + 1;
      await Promise.all(finite.map(animation => animation.finished.catch(() => undefined)));
    }
  });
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
