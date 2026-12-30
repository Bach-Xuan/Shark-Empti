/** Check the required steps in the repository's single-job validation workflow. */
export function validateWorkflow(source) {
  const lines = source.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  const problems = [];
  const commands = lines.filter(line => line.startsWith('- run: ')).map(line => line.slice(7));
  for (const command of ['npm ci', 'npm run lint', 'npm run typecheck', 'npm run check:maintenance',
    'npx --no-install playwright install --with-deps chromium webkit firefox',
    'npm run test:coverage', 'npm run test:integration', 'npm run test:restore', 'npm run test:recovery',
    'npm run build', 'node scripts/bundle-report.mjs', 'node scripts/production-smoke.mjs',
    'node --import tsx scripts/performance-baseline.ts', 'npm run audit:dependencies']) {
    if (!commands.includes(command)) problems.push('Missing CI step: ' + command);
  }
  if (!lines.includes('on: [push, pull_request, workflow_dispatch]') ||
      lines.some(line => /^continue-on-error:|^BROWSER_FLOOR_CONFIG:/.test(line)) ||
      lines.some(line => line.startsWith('if:') && !['if: ${{ !cancelled() }}', 'if: always()'].includes(line))) {
    problems.push('Full validation must run on every workflow event.');
  }
  const build = commands.indexOf('npm run build');
  if (commands[build + 1] !== 'npm run check:public-build') problems.push('Scan public artifacts immediately after the build.');
  const steps = lines.join('\n').split(/(?=^- (?:run|uses|name): )/m);
  const browserRuns = steps.filter(step => step.startsWith('- run: npm run test:e2e\n'));
  const coverage = steps.find(step => step.startsWith('- run: npm run test:coverage\n'));
  if (browserRuns.length !== 2 ||
      !browserRuns[0].includes('\nE2E_PRODUCTION: false\n') ||
      !browserRuns[1].includes('\nE2E_PRODUCTION: true\n') ||
      !coverage?.includes('\nREPORT_PRINT_BROWSER: chromium\n') ||
      !lines.includes('for browser in firefox webkit; do') ||
      !lines.includes('REPORT_PRINT_BROWSER="$browser" npx --no-install vitest run tests/report-print.browser.test.tsx')) {
    problems.push('Both E2E modes and all three print engines are required.');
  }
  return problems;
}
