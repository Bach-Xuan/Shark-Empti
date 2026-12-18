// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, firefox, webkit, type Browser } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { ProfilePrintDocument } from '@/components/profile-print-report';
import { calculateDashboardStats } from '@/lib/stats-utils';
import { translations } from '@/lib/translations';
import { launchMinimumBrowser } from './browser-floors/installation';
import { assessed, history } from './fixtures/quiz';

// Explicit opt-in keeps unit runs independent of installed browser binaries.
// REPORT_PRINT_BROWSER=chrome|msedge|chromium|firefox|webkit
const browserName = process.env.REPORT_PRINT_BROWSER;
const katexPath = resolve('node_modules/katex/dist/katex.min.css');
const katexCss = readFileSync(katexPath, 'utf8');
const fixtureOrigin = 'http://print-fixture.invalid';
let browser: Browser;
beforeAll(async () => {
  if (!browserName) return;
  if (process.env.BROWSER_FLOOR_CONFIG) {
    if (browserName !== 'chromium' && browserName !== 'firefox' && browserName !== 'webkit') throw new Error('Choose a configured minimum engine for the print check.');
    browser = await launchMinimumBrowser(browserName);
    return;
  }
  if (!['chrome', 'msedge', 'chromium', 'firefox', 'webkit'].includes(browserName)) throw new Error('Unsupported report print browser.');
  const engine = browserName === 'firefox' ? firefox : browserName === 'webkit' ? webkit : chromium;
  browser = await engine.launch({ ...(browserName === 'chrome' || browserName === 'msedge' ? { channel: browserName } : {}) });
});
afterAll(async () => { await browser?.close(); });

it.skipIf(!browserName).each(['en', 'vi'] as const)('prints long %s reports in both themes with unrestricted page flow', async lang => {
  const long = lang === 'vi' ? 'Luyện tập phân tích và giải thích từng bước để hiểu rõ khái niệm. ' : 'Practice explaining each step and checking the reasoning carefully. ';
  const math = String.raw`$$\begin{aligned} S_n &= \sum_{k=1}^{n}\frac{k(k+1)}{2} \\ &= \frac{1}{2}\left(\frac{n(n+1)(2n+1)}{6}+\frac{n(n+1)}{2}\right) \\ &= \frac{n(n+1)(n+2)}{6}\end{aligned}$$`;
  const inlineMath = (`${long} ` + String.raw`$\frac{-b\pm\sqrt{b^2-4ac}}{2a}$ `).repeat(8);
  const sessions = Array.from({ length: 3 }, (_, index) => ({
    ...history, id: `session-${index}`, config: { ...history.config, topic: `TOPIC-${index}` },
    analysis: { ...assessed,
      en: { strengths: [inlineMath, math], weaknesses: [long.repeat(80)], recommendations: [`START-${index} ${long.repeat(100)} END-${index}`] },
      vi: { strengths: [inlineMath, math], weaknesses: [long.repeat(80)], recommendations: [`START-${index} ${long.repeat(100)} END-${index}`] },
    },
  }));
  const stats = calculateDashboardStats(sessions, translations[lang], lang)!;
  const markup = renderToStaticMarkup(<ProfilePrintDocument stats={stats} roadmapStatus={{}} name="Print verification" issued="19/09/2026" t={translations[lang]} lang={lang} />);
  expect(markup).toContain('class="katex"'); // A lazy fallback must not print raw TeX.
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } });
  try {
    await page.route(fixtureOrigin + '/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/katex.min.css') return route.fulfill({ contentType: 'text/css', body: katexCss });
      if (/^\/fonts\/KaTeX_[A-Za-z0-9_-]+\.(?:woff2?|ttf)$/.test(path)) {
        const font = readFileSync(resolve(dirname(katexPath), '.' + path));
        return route.fulfill({ contentType: 'font/' + path.split('.').pop(), body: font });
      }
      return route.abort();
    });
    for (const theme of ['light', 'dark']) {
      const html = `<!doctype html><html class="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/katex.min.css"><style>*{margin:0;padding:0}h1,h2,h3{font-size:inherit;font-weight:inherit}ul{list-style:none}html,body{height:100vh;overflow:hidden}.dark{color:white;background:black}</style></head><body style="overflow:hidden"><main>APPLICATION-NOT-PRINTED</main><div role="dialog" style="position:fixed;height:80vh;overflow:hidden">DIALOG-NOT-PRINTED</div>${markup}</body></html>`;
      const url = fixtureOrigin + '/' + theme;
      await page.route(url, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
      await page.goto(url, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.emulateMedia({ media: 'screen' });
      await expect.poll(() => page.locator('.profile-print-report').isVisible()).toBe(false);
      expect(await page.locator('main').isVisible()).toBe(true);
      expect(await page.locator('[role=dialog]').isVisible()).toBe(true);
      await page.emulateMedia({ media: 'print' });
      await page.evaluate(() => document.fonts.ready);
      const skills = page.locator('.profile-print-report table').first();
      expect(await skills.getByText(lang === 'vi' ? '34,0 · Thấp' : '34.0 · Low').isVisible()).toBe(true);
      expect(await skills.getByText(lang === 'vi' ? '60,0 · Cảnh báo' : '60.0 · Warning').isVisible()).toBe(true);
      expect(await page.locator('.profile-print-report table + [role="note"]').isVisible()).toBe(true);
      expect(await page.locator('main').isVisible()).toBe(false);
      expect(await page.locator('[role=dialog]').isVisible()).toBe(false);
      const layout = await page.locator('.profile-print-report').evaluate(report => ({
        parent: report.parentElement?.tagName, height: report.getBoundingClientRect().height,
        width: report.scrollWidth, available: report.clientWidth,
        overflow: getComputedStyle(report).overflow, color: getComputedStyle(report).color,
        topicBreaks: [...report.querySelectorAll('.report-topic')].map(topic => getComputedStyle(topic).breakBefore),
      }));
      expect(layout.parent).toBe('BODY');
      expect(layout.height).toBeGreaterThan(3 * 1123);
      expect(layout.width).toBeLessThanOrEqual(layout.available);
      expect(layout.overflow).toBe('visible');
      expect(layout.color).toBe('rgb(17, 17, 17)');
      expect(layout.topicBreaks).toEqual(['page', 'page', 'page']);
      expect(await page.locator('text=/END-2/').isVisible()).toBe(true);
      if (['chromium', 'chrome', 'msedge'].includes(browserName!)) {
        await mkdir(resolve('tmp/pdfs'), { recursive: true });
        const pdf = await page.pdf({ path: resolve(`tmp/pdfs/report-${browserName}-${lang}-${theme}.pdf`), preferCSSPageSize: true });
        expect((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(3);
      }
    }
  } finally { await page.close(); }
}, 60000);
