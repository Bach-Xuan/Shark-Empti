import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { readPerformanceBuild } from './lib/performance-build.mjs';
import { requireDemoBuild, requireLocalEmulators } from './lib/demo-build.mjs';

const root = path.resolve(process.env.PERFORMANCE_ROOT || '.');
const label = process.env.PERFORMANCE_LABEL || 'current';
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw new Error('Invalid performance label');
requireLocalEmulators();
requireDemoBuild(root);
const build = readPerformanceBuild(root);
const port = 9104, origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.resolve('node_modules/next/dist/bin/next'), 'start', '-p', String(port), '-H', '127.0.0.1'], {
  cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', OPENROUTER_API_KEY: '', AI_GENERATION_PROTOCOL_ENABLED: 'false', GCLOUD_PROJECT: 'demo-shark-empti', SHARK_EMULATOR_TEST_MODE: 'true' },
});
let exited = false; server.on('exit', () => { exited = true; }); server.stdout.resume(); server.stderr.resume();
let browser;
const rows = [];
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (exited) throw new Error('Production server exited');
    try { if ((await fetch(origin + '/login')).ok) { ready = true; break; } } catch { /* await readiness */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Production server readiness timeout');
  browser = await chromium.launch({ headless: true });
  for (const route of ['/login', '/forum', '/arena']) {
    const samples = [];
    for (let repetition = 0; repetition < 5; repetition++) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block' });
      await context.addInitScript(() => { localStorage.setItem('shark_lang', 'en'); localStorage.setItem('shark_theme', 'light'); localStorage.setItem('shark_help_forum_seen', 'true'); });
      const page = await context.newPage();
      await page.addInitScript(() => {
        // Short, foreground lab navigations. Do not substitute these samples for field percentiles.
        window.labVitals = { lcpMs: null, candidates: [], layoutShift: 0, shifts: [] };
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            window.labVitals.lcpMs = entry.startTime;
            // A larger footer or loading message can win before the destination paints.
            // Retain geometry and semantic region only, never text or resource URLs.
            const node = entry.element;
            const region = node?.closest('footer') ? 'footer' : node?.closest('[aria-busy="true"]') ? 'loading'
              : node?.closest('main') ? 'main' : 'other';
            window.labVitals.candidates.push({ timeMs: entry.startTime, tag: node?.tagName ?? null, region, size: entry.size });
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.hadRecentInput) continue;
            window.labVitals.layoutShift += entry.value;
            // Only geometry and element names, never account data or page copy.
            window.labVitals.shifts.push({ value: entry.value, sources: entry.sources.map(source => ({
              tag: source.node?.nodeName, from: source.previousRect.y, to: source.currentRect.y,
            })) });
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      const client = await context.newCDPSession(page);
      await client.send('Performance.enable');
      for (const cache of ['cold', 'warm']) {
        await page.goto(origin + route, { waitUntil: 'load' });
        // Historical Suspense HTML can retain a hidden intro main. Wait for the
        // destination itself so neither revision measures the loading fallback.
        await (route === '/login' ? page.getByRole('button', { name: /Google/i })
          : page.getByRole('heading', { level: 1, name: route === '/forum' ? /^Forum(?:\s|$)/ : /^Arena$/ })).waitFor();
        // Same fixed settling interval for both revisions; not an assertion of network idle.
        await page.waitForTimeout(1000);
        const navigation = await page.evaluate(() => {
          const n = performance.getEntriesByType('navigation')[0];
          const fcpMs = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
          return { ...window.labVitals, fcpMs, ttfbMs: n.responseStart - n.startTime, loadMs: n.loadEventEnd - n.startTime, domContentLoadedMs: n.domContentLoadedEventEnd - n.startTime, resources: performance.getEntriesByType('resource').map(r => ({ name: new URL(r.name).pathname, transferBytes: r.transferSize, decodedBytes: r.decodedBodySize, type: r.initiatorType })) };
        });
        const metrics = Object.fromEntries((await client.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
        const counters = await client.send('Memory.getDOMCounters');
        let interactionMs = null;
        if (route === '/forum') {
          const search = page.locator('input').first();
          const start = performance.now(); await search.fill('comparison');
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          interactionMs = performance.now() - start;
          await search.fill('');
        }
        samples.push({ repetition, cache, ...navigation, heapBytes: metrics.JSHeapUsedSize, domNodes: counters.nodes, interactionMs });
      }
      await context.close();
    }
    if (samples.length !== 10 || samples.some(sample => !Number.isFinite(sample.lcpMs) || sample.lcpMs <= 0 || !sample.resources.some(resource => resource.type === 'script'))) {
      throw new Error(`Incomplete navigation metrics for ${route}`);
    }
    rows.push({ route, samples });
  }
  const report = { measuredAt: new Date().toISOString(), label, ...build, node: process.version, browser: browser.version(), platform: process.platform, cpu: os.cpus()[0]?.model, cpuCount: os.cpus().length, conditions: 'Production server, guest session, empty demo data, Chromium 1280x800, 5 fresh contexts with cold then warm navigation, 1s settling, same installed dependency graph. Forum input-to-two-animation-frame timing includes automation overhead. No live AI or production billing claims.', rows };
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(`reports/browser-performance-${label}.json`, JSON.stringify(report, null, 2));
  console.log(`Browser performance recorded for ${label}: ${rows.length} routes, 30 navigations.`);
} finally {
  await browser?.close();
  server.kill();
  if (!exited) await new Promise(resolve => server.once('exit', resolve));
}
