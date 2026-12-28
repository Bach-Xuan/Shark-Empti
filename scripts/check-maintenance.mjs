import { architectureGraph } from './lib/architecture.mjs';
import { validateWorkflow } from './pr-validation.mjs';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { isBuiltin } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import semver from 'semver';
import { ESLint } from 'eslint';
import { CLEANUP_TARGETS } from './clean.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const manifest = readJson('package.json');
const lock = readJson('package-lock.json');
const problems = validateWorkflow(fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8'));
const graph = architectureGraph();
const scripts = new Set(Object.entries(lock.packages).filter(([, pkg]) => pkg.hasInstallScript)
  .map(([name, pkg]) => (pkg.name ?? name.split('node_modules/').at(-1)) + '@' + pkg.version));
for (const spec of scripts) {
  if (typeof manifest.allowScripts?.[spec] !== 'boolean') problems.push('Review installation script: ' + spec);
}
for (const spec of Object.keys(manifest.allowScripts ?? {})) {
  if (!scripts.has(spec)) problems.push('Stale or unpinned installation policy: ' + spec);
}
const reportPath = 'reports/dependency-audit.json';
if (fs.existsSync(path.join(root, reportPath))) {
  const hash = createHash('sha256').update(fs.readFileSync(path.join(root, 'package-lock.json'))).digest('hex');
  let report;
  try { report = readJson(reportPath); } catch { /* An incomplete local report is not evidence. */ }
  if (report?.lockSha256 !== hash || JSON.stringify(report?.policy) !== JSON.stringify(readJson('config/dependency-audit-policy.json'))) {
    console.warn('Dependency report is missing valid lockfile or policy evidence. Refresh with npm run audit:dependencies.');
  }
}
const declared = { ...manifest.dependencies, ...manifest.devDependencies };
const stable = value => JSON.stringify(Object.entries(value ?? {}).sort(([a], [b]) => a.localeCompare(b)));

if (!semver.valid(manifest.version) || lock.version !== manifest.version || lock.packages[''].version !== manifest.version) {
  problems.push('npm version must be valid SemVer and match both lockfile version fields.');
}
if (manifest.releaseTag !== `v${manifest.version}` || readJson('docs/backend.json')['x-version'] !== manifest.releaseTag) {
  problems.push('The release tag must match the npm version and the backend data map.');
}

for (const field of ['dependencies', 'devDependencies', 'engines']) {
  if (stable(manifest[field]) !== stable(lock.packages[''][field])) problems.push(`Manifest/lock mismatch: ${field}`);
}
for (const [name, range] of Object.entries(declared)) {
  const installed = lock.packages[`node_modules/${name}`];
  if (!installed || !semver.satisfies(installed.version, range)) problems.push(`Missing or incompatible locked dependency: ${name}`);
}

const sources = ['src', 'scripts', 'tests'].flatMap(directory => fs.readdirSync(path.join(root, directory), { recursive: true })
  .filter(file => /\.(?:[cm]?ts|tsx|mjs|js)$/.test(file)).map(file => path.join(directory, file)));
sources.push(...fs.readdirSync(root).filter(file => /\.(?:[cm]?ts|mjs|js)$/.test(file)));
for (const file of sources) {
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
  graph.add(file, source);
  const checkImport = (node, specifier) => {
    graph.edge(file, node, specifier);
    if (!ts.isStringLiteral(specifier)) return;
    const name = specifier.text;
    if (name.startsWith('.') || name.startsWith('@/') || isBuiltin(name)) return;
    const packageName = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0];
    if (!Object.hasOwn(declared, packageName)) problems.push(`Undeclared direct import ${packageName}: ${file}`);
  };
  const visit = node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) checkImport(node, node.moduleSpecifier);
    if (ts.isCallExpression(node) && node.arguments.length && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) checkImport(node, node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(source);
}

problems.push(...graph.check());

const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
if (config.error) problems.push('Cannot read tsconfig.json.');
else {
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  for (const error of parsed.errors) problems.push(`Invalid TypeScript configuration: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`);
  for (const file of parsed.fileNames) {
    if (/^(?:\.tools|reports|coverage|tmp|test-results|playwright-report|blob-report)[/\\]/.test(path.relative(root, file))) problems.push(`Generated file enters TypeScript program: ${file}`);
  }
}

const docs = ['README.md', 'SECURITY.md', ...fs.readdirSync(path.join(root, 'docs')).filter(name => name.endsWith('.md')).map(name => `docs/${name}`)];
const requirements = fs.readFileSync(path.join(root, 'docs/PRD.md'), 'utf8');
const anchorsByFile = new Map();
function markdownAnchors(file) {
  if (anchorsByFile.has(file)) return anchorsByFile.get(file);
  const prose = fs.readFileSync(file, 'utf8').replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
  const anchors = new Set([...prose.matchAll(/<a\s+(?:id|name)="([^"]+)"/gi)].map(match => match[1]));
  const headings = new Set();
  for (const [, heading] of prose.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const label = heading.trim().replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    const base = label.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replace(/ /g, '-');
    let slug = base;
    for (let suffix = 1; headings.has(slug); suffix++) slug = `${base}-${suffix}`;
    headings.add(slug);
    anchors.add(slug);
  }
  anchorsByFile.set(file, anchors);
  return anchors;
}
for (const file of docs) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  if (file !== 'docs/PRD.md') {
    const rootGuide = path.dirname(file) === '.';
    const target = rootGuide ? 'docs/PRD.md' : 'PRD.md';
    const backlink = rootGuide ? '../' + file : path.basename(file);
    if (!text.includes('](' + target + ')') && !text.includes('](' + target + '#')) problems.push('Missing requirements link: ' + file);
    if (!requirements.includes('](' + backlink + ')')) problems.push('Missing PRD reference to ' + file);
  }
  for (const match of text.matchAll(/npm run ([\w:-]+)/g)) {
    if (!Object.hasOwn(manifest.scripts, match[1])) problems.push(`Unknown documented npm script ${match[1]}: ${file}`);
  }
  for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
    const [target, fragment] = match[1].split('#');
    if (/^(?:[a-z]+:|\/)/i.test(target)) continue;
    const absolute = target ? path.resolve(root, path.dirname(file), decodeURIComponent(target)) : path.join(root, file);
    if (!fs.existsSync(absolute)) problems.push(`Missing local Markdown target ${target}: ${file}`);
    else if (fragment && absolute.endsWith('.md') && !markdownAnchors(absolute).has(decodeURIComponent(fragment))) {
      problems.push(`Missing Markdown section ${match[1]}: ${file}`);
    }
  }
}

// Keep each finding in exactly one status table and reconcile the published totals.
const audit = fs.readFileSync(path.join(root, 'docs/AUDIT_REPORT.md'), 'utf8');
const findingIds = new Set();
const counts = { Open: 0, Resolved: 0 };
let sectionStatus;
for (const line of audit.split(/\r?\n/)) {
  if (line.startsWith('## ')) {
    const heading = line.slice(3).trim().toLowerCase();
    sectionStatus = heading === 'unresolved findings' ? 'Open' : heading === 'resolved findings' ? 'Resolved' : undefined;
  }
  if (!/^\| [MFDSNPV]\d+ \|/.test(line)) continue;
  const [, id, title, status, date] = line.split('|').map(cell => cell.trim());
  if (findingIds.has(id) || !title || !date || status !== sectionStatus || !Object.hasOwn(counts, status)) {
    problems.push('Invalid or duplicate audit finding: ' + id);
  } else counts[status]++;
  findingIds.add(id);
}
const verification = fs.readFileSync(path.join(root, 'docs/VERIFICATION.md'), 'utf8');
const evidenceIds = new Set();
for (const [, id, evidence] of verification.matchAll(/^\| ([A-Z]\d{2,}) \| [^|\r\n]+ \| ([^|\r\n]+) \|/gm)) {
  if (evidenceIds.has(id) || !findingIds.has(id) || !evidence.includes('](')) {
    problems.push('Invalid or duplicate verification entry for ' + id);
  }
  evidenceIds.add(id);
}
for (const id of findingIds) if (!evidenceIds.has(id)) problems.push('Missing verification entry for ' + id);
const totals = audit.match(/\*\*(\d+) findings\*\*.*?\*\*(\d+) are resolved and (\d+) remains? open\.\*\*/);
if (!totals || Number(totals[1]) !== findingIds.size || Number(totals[2]) !== counts.Resolved || Number(totals[3]) !== counts.Open) {
  problems.push('Audit totals must agree with the finding tables.');
}

const directories = [...new Set([...Object.values(CLEANUP_TARGETS).flat(), 'reports', '.tools', 'tmp', 'out', 'build', 'dist', 'playwright/.cache', '.firebase', 'emulator-data'])];
const eslint = new ESLint({ cwd: root });
for (const directory of directories) {
  if (!await eslint.isPathIgnored(path.join(root, directory, 'maintenance-probe.js'))) problems.push(`Generated path is not excluded from ESLint: ${directory}`);
}
const probe = [...directories.map(name => `${name}/maintenance-probe`), 'firestore-debug.log', 'tsconfig.tsbuildinfo', '.env'];
const authorities = ['README.md', '.env.example', 'package-lock.json', 'tests/setup.ts', 'scripts/clean.mjs'];
const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], { cwd: root, input: [...probe, ...authorities].join('\n'), encoding: 'utf8' });
if (result.error || ![0, 1].includes(result.status)) throw new Error('Cannot verify artifact ignore rules.');
const ignored = new Set(result.stdout.trim().split(/\r?\n/));
for (const file of probe) if (!ignored.has(file)) problems.push(`Generated/private path is not ignored: ${file}`);
for (const file of authorities) {
  if (!fs.existsSync(path.join(root, file))) problems.push(`Missing maintenance authority: ${file}`);
  if (ignored.has(file)) problems.push(`Source/configuration is unexpectedly ignored: ${file}`);
}

if (problems.length) {
  console.error([...new Set(problems)].join('\n'));
  process.exitCode = 1;
} else console.log(`Maintenance contracts passed: ${sources.length} source/config files, ${docs.length} Markdown documents, declared imports, lockfile, TypeScript/ESLint scope and artifact ignores.`);
