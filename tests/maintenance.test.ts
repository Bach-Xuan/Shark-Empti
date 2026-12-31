// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, expect, it } from 'vitest';
import { cleanGenerated } from '../scripts/clean.mjs';
import ts from 'typescript';
import { AI_OPERATIONS } from '@/ai/protocol';
import { serverInterfaces } from '../docs/backend.json';
import { architectureGraph } from '../scripts/lib/architecture.mjs';
import { validateWorkflow } from '../scripts/pr-validation.mjs';
import { readPerformanceBuild, requireMatchingDependencies } from '../scripts/lib/performance-build.mjs';
import { DEMO_ENV, verificationBuildId, requireDemoBuild, requireLocalEmulators } from '../scripts/lib/demo-build.mjs';

it('keeps published API methods and AI operations in sync with their implementations', () => {
  const documented = Object.values(serverInterfaces).flatMap(entry => {
    if ('paths' in entry) return entry.paths;
    if ('path' in entry) {
      const verbs = 'methods' in entry ? entry.methods : [entry.method];
      return verbs.map(verb => verb + ' ' + entry.path.split('?')[0]);
    }
    return 'methods' in entry ? entry.methods : [];
  });
  const handlers: string[] = [];
  const root = 'src/app/api';
  for (const file of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (path.basename(file) !== 'route.ts') continue;
    const route = '/api/' + path.dirname(file).split(path.sep).join('/').replace(/\[(\w+)\]/g, '{$1}');
    const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest);
    const record = (name: string) => {
      if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(name)) return;
      // Only History supports PATCH at the shared learning route.
      const endpoint = name === 'PATCH' ? route.replace('/learning/{kind}/', '/learning/history/') : route;
      handlers.push(name + ' ' + endpoint);
    };
    for (const statement of source.statements) {
      if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        statement.exportClause.elements.forEach(element => record(element.name.text));
      }
      if (!ts.canHaveModifiers(statement) || !ts.getModifiers(statement)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (ts.isFunctionDeclaration(statement) && statement.name) record(statement.name.text);
      if (ts.isVariableStatement(statement)) {
        for (const binding of statement.declarationList.declarations) if (ts.isIdentifier(binding.name)) record(binding.name.text);
      }
    }
  }
  // The collection GET explicitly returns 405, verified by ai-generation-route.test.ts.
  expect(handlers.sort()).toEqual([...documented, 'GET /api/ai/generations'].sort());
  expect([...serverInterfaces.aiGenerationProtocol.operations].sort()).toEqual([...AI_OPERATIONS].sort());
});

it('requires the complete CI matrix even for documentation-only changes', () => {
  const workflow = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  expect(validateWorkflow(workflow)).toEqual([]);
  expect(validateWorkflow(workflow.replace('npm run check:public-build', 'echo skip'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('E2E_PRODUCTION: false', 'E2E_PRODUCTION: true'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('chromium webkit firefox', 'chromium'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('E2E_PRODUCTION: true', 'E2E_PRODUCTION: true\n          BROWSER_FLOOR_CONFIG: sample'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('npm run test:coverage', 'npm run test:coverage\n        continue-on-error: true'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('vitest run tests/report-print.browser.test.tsx', 'echo skip'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('npm run test:restore', 'npm test'))).not.toEqual([]);
  expect(validateWorkflow(workflow.replace('npm run test:integration', 'npm run test:integration\n        if: false'))).not.toEqual([]);
});

const roots: string[] = [];
const tempRoot = fs.realpathSync(os.tmpdir());
function fixture() {
  const root = fs.mkdtempSync(path.join(tempRoot, 'shark-maintenance-test-'));
  roots.push(root);
  return root;
}
function write(root: string, relative: string) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, 'fixture');
}
function ageTree(target: string) {
  if (fs.lstatSync(target).isDirectory()) {
    for (const name of fs.readdirSync(target)) ageTree(path.join(target, name));
  }
  const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  fs.utimesSync(target, old, old);
}
afterEach(() => {
  for (const root of roots.splice(0)) {
    if (path.dirname(root) !== tempRoot || !path.basename(root).startsWith('shark-maintenance-test-')) throw new Error('Unexpected fixture cleanup path');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

it('inventories temporary reports without mutating a dry run or touching credentials/runtimes', () => {
  const root = fixture();
  for (const file of ['coverage/old.html', 'reports/evidence.json', '.env', '.tools/java/runtime', 'node_modules/package/index.js']) write(root, file);
  ageTree(root);
  const selected = cleanGenerated(root, { mode: 'artifacts', dryRun: true });
  expect(selected).toMatchObject([{ path: 'coverage', retained: false }, { path: 'reports', retained: false }]);
  for (const file of ['coverage/old.html', 'reports/evidence.json', '.env', '.tools/java/runtime', 'node_modules/package/index.js']) expect(fs.existsSync(path.join(root, file))).toBe(true);
});

it('removes old artifact runs but retains a directory containing a recent failure', () => {
  const root = fixture();
  write(root, 'coverage/old.html');
  write(root, 'test-results/old.txt');
  ageTree(root);
  write(root, 'test-results/recent-trace.zip');
  const entries = cleanGenerated(root, { mode: 'artifacts' });
  expect(entries.find(entry => entry.path === 'test-results')?.retained).toBe(true);
  expect(fs.existsSync(path.join(root, 'coverage'))).toBe(false);
  expect(fs.existsSync(path.join(root, 'test-results/recent-trace.zip'))).toBe(true);
});

it('validates all targets before deletion and refuses tracked generated content', () => {
  const root = fixture();
  write(root, 'coverage/old.html');
  write(root, 'test-results/fixture.txt');
  ageTree(root);
  expect(() => cleanGenerated(root, { mode: 'artifacts', trackedPaths: ['test-results/fixture.txt'] })).toThrow('Refusing tracked');
  expect(fs.existsSync(path.join(root, 'coverage/old.html'))).toBe(true);
});

it('refuses a linked artifact root without touching the linked directory', () => {
  const root = fixture();
  const outside = fixture();
  write(root, 'coverage/old.html');
  write(outside, 'keep.txt');
  ageTree(root);
  fs.symlinkSync(outside, path.join(root, 'test-results'), process.platform === 'win32' ? 'junction' : 'dir');
  expect(() => cleanGenerated(root, { mode: 'artifacts' })).toThrow(/linked artifact root|outside the workspace/);
  expect(fs.existsSync(path.join(outside, 'keep.txt'))).toBe(true);
  expect(fs.existsSync(path.join(root, 'coverage/old.html'))).toBe(true);
  fs.unlinkSync(path.join(root, 'test-results'));
});

it('removes a generated build containing a nested link without traversing that link', () => {
  const root = fixture();
  const outside = fixture();
  write(root, '.next/server/page.js');
  write(outside, 'keep.txt');
  fs.symlinkSync(outside, path.join(root, '.next/external'), process.platform === 'win32' ? 'junction' : 'dir');
  cleanGenerated(root, { mode: 'build' });
  expect(fs.existsSync(path.join(root, '.next'))).toBe(false);
  expect(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8')).toBe('fixture');
});

it('rejects arbitrary cleanup scopes and invalid retention', () => {
  const root = fixture();
  expect(() => cleanGenerated(root, { mode: '../' })).toThrow('cleanup scope');
  expect(() => cleanGenerated(root, { mode: 'artifacts', olderThanDays: -1 })).toThrow('Retention');
});

it('lets an explicit zero-day override remove even future-dated generated files', () => {
  const root = fixture();
  write(root, 'coverage/new.html');
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
  fs.utimesSync(path.join(root, 'coverage/new.html'), future, future);
  expect(cleanGenerated(root, { mode: 'artifacts', olderThanDays: 0 })).toMatchObject([{ path: 'coverage', retained: false }]);
  expect(fs.existsSync(path.join(root, 'coverage'))).toBe(false);
});

it('keeps package, documentation, compiler and ignore contracts consistent', () => {
  const output = execFileSync(process.execPath, ['scripts/check-maintenance.mjs'], { encoding: 'utf8', timeout: 30000, windowsHide: true });
  expect(output).toContain('Maintenance contracts passed');
}, 35000);

it('reads dependency provenance from each measured checkout and rejects different graphs', () => {
  const baseline = fixture();
  const current = fixture();
  for (const root of [baseline, current]) {
    write(root, '.next/BUILD_ID');
    write(root, 'node_modules/.package-lock.json');
  }
  expect(() => requireMatchingDependencies(readPerformanceBuild(baseline), readPerformanceBuild(current))).not.toThrow();
  fs.writeFileSync(path.join(baseline, 'node_modules/.package-lock.json'), 'different dependency graph');
  expect(readPerformanceBuild(baseline).root).toBe(baseline);
  expect(() => requireMatchingDependencies(readPerformanceBuild(baseline), readPerformanceBuild(current))).toThrow('dependency locks differ');
});

it('rejects an incomplete performance fixture before starting measurement', () => {
  const root = fixture();
  expect(() => readPerformanceBuild(root)).toThrow('production build');
  write(root, '.next/BUILD_ID');
  expect(() => readPerformanceBuild(root)).toThrow('installed dependency lock');
});

it('accepts only a demo build tied to its current source and dependency inputs', () => {
  const root = fixture();
  write(root, 'src/app/page.tsx');
  write(root, '.next/BUILD_ID');
  fs.writeFileSync(path.join(root, '.next/BUILD_ID'), verificationBuildId(root, { ...process.env, ...DEMO_ENV }));
  expect(() => requireDemoBuild(root)).not.toThrow();
  fs.writeFileSync(path.join(root, 'src/app/page.tsx'), 'changed after build');
  expect(() => requireDemoBuild(root)).toThrow('stale');
});

it('rejects non-demo, old-format and missing builds despite runtime demo variables', () => {
  const root = fixture();
  expect(() => requireDemoBuild(root)).toThrow('required');
  write(root, '.next/BUILD_ID');
  fs.writeFileSync(path.join(root, '.next/BUILD_ID'), verificationBuildId(root, { ...process.env, ...DEMO_ENV, NEXT_PUBLIC_USE_EMULATORS: 'false' }));
  expect(() => requireDemoBuild(root)).toThrow('non-demo');
  fs.writeFileSync(path.join(root, '.next/BUILD_ID'), 'historical-unverified-build');
  expect(() => requireDemoBuild(root)).toThrow('unverified');
});

it('rejects linked build inputs instead of hashing files outside the checkout', () => {
  const root = fixture();
  const outside = fixture();
  write(outside, 'file.ts');
  fs.symlinkSync(outside, path.join(root, 'src'), process.platform === 'win32' ? 'junction' : 'dir');
  expect(() => verificationBuildId(root)).toThrow('Linked build input');
  fs.unlinkSync(path.join(root, 'src'));
});

it('requires both configured loopback Emulators and rejects non-demo projects', () => {
  const env = { ...process.env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', GCLOUD_PROJECT: 'demo-shark-empti' };
  expect(() => requireLocalEmulators(env)).not.toThrow();
  expect(() => requireLocalEmulators({ ...env, FIRESTORE_EMULATOR_HOST: 'production.example:8080' })).toThrow('local demo');
  expect(() => requireLocalEmulators({ ...env, GCLOUD_PROJECT: 'production-project' })).toThrow('demo-shark-empti');
});

it('distinguishes runtime cycles and transitive client imports from erased types and lazy back edges', () => {
  const graph = architectureGraph();
  function moduleSource(file: string, body: string) {
    const source = ts.createSourceFile(file, body, ts.ScriptTarget.Latest);
    graph.add(file, source);
    function visit(node: ts.Node) {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) graph.edge(file, node, node.moduleSpecifier);
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) graph.edge(file, node, node.arguments[0]);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  moduleSource('src/components/view.tsx', "'use client'; import type { X } from '@/lib/secret'; import '@/lib/shared';");
  moduleSource('src/lib/shared.ts', "import { type X } from './secret'; import('./lazy');");
  moduleSource('src/lib/lazy.ts', "export * from './shared';");
  moduleSource('src/lib/secret.ts', "import 'server-only';");
  moduleSource('src/app/layout.tsx', "import { cookies } from 'next/headers'; import '@/components/view';");
  expect(graph.check()).toEqual([]);
  moduleSource('src/hooks/bad-client.ts', "'use client'; import '@/lib/request.js';");
  moduleSource('src/lib/request.ts', "import { headers } from 'next/headers';");
  moduleSource('src/lib/lazy.ts', "export * from './secret';");
  moduleSource('src/lib/domain.ts', "import '@/components/view';");
  moduleSource('src/lib/a.ts', "import './b';");
  moduleSource('src/lib/b.ts', "export * from './a';");
  moduleSource('src/app/api/bad/route.ts', "import '@/components/view';");
  const issues = graph.check().join('\n');
  expect(issues).toContain('Invalid client import: src/hooks/bad-client.ts -> src/lib/request.ts');
  expect(issues).toContain('Runtime cycle: src/lib/a.ts -> src/lib/b.ts -> src/lib/a.ts');
  expect(issues).toContain('Invalid dependency direction: src/lib/domain.ts');
  expect(issues).toContain('Invalid client import: src/components/view.tsx -> src/lib/shared.ts -> src/lib/lazy.ts -> src/lib/secret.ts');
  expect(issues).toContain('Invalid server import: src/app/api/bad/route.ts');
});
