import path from 'node:path';
import { isBuiltin } from 'node:module';
import ts from 'typescript';

const slash = file => file.split(path.sep).join('/');
const isTypeOnly = node => {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    const names = clause?.namedBindings;
    return clause?.isTypeOnly || (!clause?.name && names && ts.isNamedImports(names)
      && names.elements.length > 0 && names.elements.every(element => element.isTypeOnly));
  }
  if (ts.isExportDeclaration(node)) {
    const names = node.exportClause;
    return node.isTypeOnly || (names && ts.isNamedExports(names)
      && names.elements.length > 0 && names.elements.every(element => element.isTypeOnly));
  }
  return false;
};

// Runtime edges only. Lazy imports break initialization cycles, but still
// propagate browser reachability and must obey the same module boundaries.
export function architectureGraph() {
  const graph = new Map();
  function add(file, source) {
    const name = slash(file);
    if (!name.startsWith('src/')) return;
    const directives = [];
    for (const line of source.statements) {
      if (!ts.isExpressionStatement(line) || !ts.isStringLiteral(line.expression)) break;
      directives.push(line.expression.text);
    }
    graph.set(name, {
      client: directives.includes('use client'),
      server: directives.includes('use server') || name.startsWith('src/app/api/'),
      serverComponent: false,
      imports: [],
    });
  }
  function edge(file, node, specifier) {
    const entry = graph.get(slash(file));
    if (!entry || isTypeOnly(node) || !ts.isStringLiteralLike(specifier)) return;
    const name = specifier.text;
    if (name === 'server-only' || isBuiltin(name) || /^firebase-admin(?:\/|$)/.test(name)) entry.server = true;
    // A Server Component may render a Client Component. A browser entry
    // cannot load next/headers or next/server through a shared module.
    if (name === 'next/headers' || name === 'next/server') entry.serverComponent = true;
    if (name === 'client-only') entry.client = true;
    if (!name.startsWith('.') && !name.startsWith('@/')) return;
    const target = name.startsWith('@/') ? path.posix.join('src', name.slice(2)) : path.posix.join(path.posix.dirname(slash(file)), name);
    entry.imports.push({ target, lazy: ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword });
  }
  function check() {
    const problems = [];
    const dependencies = new Map();
    for (const [file, entry] of graph) {
      const resolved = [];
      for (const { target, lazy } of entry.imports) {
        const base = target.replace(/\.[cm]?js$/, '');
        const dependency = [target, ...['.ts', '.tsx', '.js', '.mjs', '.mts', '.cts', '/index.ts', '/index.tsx', '/index.js', '/index.mjs'].map(ext => base + ext)]
          .find(candidate => graph.has(candidate));
        if (!dependency) continue; // TypeScript owns unresolved imports and non-code assets.
        resolved.push({ file: dependency, lazy });
        if ((!file.startsWith('src/app/') && dependency.startsWith('src/app/')) ||
            (/^src\/(ai|lib)\//.test(file) && /^src\/(components|hooks)\//.test(dependency)
              && !(file === 'src/lib/error-toast.ts' && dependency === 'src/hooks/use-toast.ts'))) {
          problems.push('Invalid dependency direction: ' + file + ' -> ' + dependency);
        }
      }
      dependencies.set(file, resolved);
    }

    const active = new Set(), done = new Set();
    function visit(file) {
      if (active.has(file)) {
        const stack = [...active];
        problems.push('Runtime cycle: ' + [...stack.slice(stack.indexOf(file)), file].join(' -> '));
        return;
      }
      if (done.has(file)) return;
      active.add(file);
      for (const child of dependencies.get(file)) if (!child.lazy) visit(child.file);
      active.delete(file);
      done.add(file);
    }
    for (const file of graph.keys()) visit(file);

    for (const [start, forbidden] of [['client', 'server'], ['server', 'client']]) {
      const seen = new Set();
      function walk(file, chain) {
        if (seen.has(file)) return;
        seen.add(file);
        const entry = graph.get(file);
        if (entry[forbidden] || (start === 'client' && entry.serverComponent)) {
          problems.push('Invalid ' + start + ' import: ' + [...chain, file].join(' -> '));
          return;
        }
        for (const child of dependencies.get(file)) walk(child.file, [...chain, file]);
      }
      for (const [file, entry] of graph) if (entry[start]) walk(file, []);
    }
    return problems;
  }
  return { add, edge, check };
}
