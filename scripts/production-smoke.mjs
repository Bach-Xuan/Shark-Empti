import { renderedScripts } from './lib/rendered-scripts.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { requireDemoBuild } from './lib/demo-build.mjs';
requireDemoBuild(process.cwd());
const budgets = JSON.parse(fs.readFileSync('config/bundle-budgets.json', 'utf8')).routes;
const optionalRuntimes = { TensorFlow: 'registerBackend', Recharts: 'recharts-responsive-container' };
const chunkDirectory = '.next/static/chunks';
const matched = new Set();
for (const name of fs.readdirSync(chunkDirectory, { recursive: true })) {
  if (!name.endsWith('.js')) continue;
  const bytes = fs.readFileSync(path.join(chunkDirectory, name));
  for (const [library, marker] of Object.entries(optionalRuntimes)) {
    if (bytes.includes(marker)) matched.add(library);
  }
}
for (const library of Object.keys(optionalRuntimes)) {
  if (!matched.has(library)) throw new Error('Update the optional chunk check for ' + library);
}
const port = 9102;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-p',String(port),'-H','127.0.0.1'], { stdio: ['ignore','pipe','pipe'], windowsHide: true, env: { ...process.env, NEXT_TELEMETRY_DISABLED:'1' } });
let exited = false; server.once('exit', () => { exited = true; });
server.stdout.resume(); server.stderr.resume();
const origin = 'http://127.0.0.1:' + port;
try {
 let ready = false;
 for (let i=0;i<60;i++) { if(exited) throw new Error('Production server exited before readiness'); try { if((await fetch(origin+'/login')).ok) { ready = true; break; } } catch {} await new Promise(r=>setTimeout(r,500)); }
 if(!ready) throw new Error('Production readiness timeout');
 const icon = await fetch(origin + '/favicon.ico');
 if (!icon.ok || !Buffer.from(await icon.arrayBuffer()).equals(fs.readFileSync('src/app/favicon.ico'))) {
   throw new Error('The favicon route must serve the App Router icon.');
 }
 const modelAssets = [];
 const modelPath = '/models/focus-model/';
 const manifest = JSON.parse(fs.readFileSync('public' + modelPath + 'model.json', 'utf8'));
 const shards = manifest.weightsManifest.flatMap(group => group.paths);
 if (!shards.length || shards.some(name => !/^[\w-]+\.bin$/.test(name))) throw new Error('Invalid Focus model paths');
 for (const name of ['model.json', ...new Set(shards)]) {
   const url = origin + modelPath + name;
   const response = await fetch(url);
   const body = Buffer.from(await response.arrayBuffer());
   if (!response.ok || !body.equals(fs.readFileSync('public' + modelPath + name))) {
     throw new Error('Focus asset mismatch: ' + name);
   }
   const etag = response.headers.get('etag');
   if (!etag) throw new Error('Missing Focus asset validator: ' + name);
   const conditional = await fetch(url, { headers: { 'if-none-match': etag, 'cache-control': 'max-age=0' } });
   if (conditional.status !== 304 || (await conditional.arrayBuffer()).byteLength !== 0) {
     throw new Error('Unchanged Focus asset was not revalidated: ' + name);
   }
   modelAssets.push({ name, bytes: body.length, cacheControl: response.headers.get('cache-control'), revalidated: conditional.status });
 }
 const routes=[];
 for(const route of ['/','/login','/register','/forum','/arena','/profile']) {
  const samples=[];let html='';
  for (let i = 0; i < 3; i++) {
    const started = performance.now();
    const response = await fetch(origin + route);
    html = await response.text();
    if (!response.ok) throw new Error(route + ' HTTP ' + response.status);
    samples.push(performance.now() - started);
    // Check all three responses. A streamed heading after the footer leaves the initial viewport waiting.
    if (['/login', '/register', '/forum', '/arena'].includes(route)) {
      const heading = html.search(/<h1\b/i);
      if (heading < 0 || heading >= html.search(/<footer\b/i)) throw new Error('Missing initial heading on ' + route);
    }
  }
  if (!/<link[^>]+rel="icon"[^>]*href="\/favicon\.ico(?:\?[^"]*)?"/.test(html)) throw new Error('Missing favicon metadata on ' + route);
  if(!html.includes('Shark Empti') && !html.includes('SHARK EMPTI'))throw new Error('Missing shell on '+route);
  if(/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html))throw new Error('Remote font request');
  const scripts = new Set(renderedScripts(html).map(script => script.src).filter(src => src !== null));
  const chunks=[];
  for (const url of scripts) {
    if (!url || new URL(url, origin).origin !== origin || !url.startsWith('/')) throw new Error('Unexpected script URL');
    const response = await fetch(new URL(url, origin));
    if (!response.ok) throw new Error('Missing chunk');
    if (!response.headers.get('cache-control')?.includes('immutable')) throw new Error('Versioned script lost immutable caching');
    const bytes = Buffer.from(await response.arrayBuffer());
    for (const [library, marker] of Object.entries(optionalRuntimes)) {
      if (bytes.includes(marker)) throw new Error(route + ' downloaded optional ' + library + ' in its initial HTML scripts');
    }
    if ((route === '/login' || route === '/register') && bytes.includes('google.firestore.v1.Firestore')) {
      throw new Error('Guest authentication scripts include the Firestore transport on ' + route);
    }
    chunks.push({ url, decoded: bytes.length, gzip: gzipSync(bytes).length });
  }
  routes.push({route, serverResponseMs:samples, scope:'server HTML and script fetch only; no hydration or browser timing', initialScriptDecoded:chunks.reduce((n,c)=>n+c.decoded,0), initialScriptGzip:chunks.reduce((n,c)=>n+c.gzip,0),chunks});
 }
 const nonces = new Set();
 for (const route of ['/about', '/about', '/login', '/missing-csp-page', '/fonts/missing-font']) {
   const response = await fetch(origin + route, { headers: { Accept: 'text/html', 'x-nonce': 'caller-supplied' } });
   const policy = response.headers.get('content-security-policy') ?? '';
   const nonce = policy.match(/'nonce-([A-Za-z0-9+/]{22}==)'/)?.[1];
   const html = await response.text();
   const scripts = renderedScripts(html);
   if (!nonce || nonces.has(nonce) || !scripts.length ||
       !response.headers.get('cache-control')?.split(/,\s*/).includes('no-store') ||
       response.headers.get('cdn-cache-control') !== 'no-store' ||
       response.headers.get('vercel-cdn-cache-control') !== 'no-store' ||
       scripts.some(script => script.nonce !== nonce) ||
       !policy.includes("default-src 'self'") || !policy.includes("connect-src 'self'") ||
       /script-src[^;]*'unsafe-(?:inline|eval)'/.test(policy) ||
       response.headers.get('x-content-type-options') !== 'nosniff' ||
       response.headers.get('referrer-policy') !== 'strict-origin-when-cross-origin' ||
       response.headers.get('permissions-policy') !== 'camera=(self), microphone=(), geolocation=()') {
     throw new Error('Response policy or rendered script nonce mismatch on ' + route);
   }
   nonces.add(nonce);
 }
 const metadataEvidence = {};
 const meta = (html, name) => html.match(new RegExp('<meta[^>]*(?:name|property)="'+name+'"[^>]*content="([^"]*)"'))?.[1] ?? '';
 for (const route of ['/', '/about']) {
  const html = await (await fetch(origin + route)).text();
  const canonical = html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/)?.[1];
  if (!canonical || new URL(canonical).pathname !== route || meta(html, 'description').length < 40 || !html.includes('<main')) throw new Error('Public HTML/metadata contract failed: '+route);
  const image = meta(html, 'og:image');
  if (!image) throw new Error('Missing social image: '+route);
  const imagePath = new URL(image).pathname;
  const response = await fetch(origin + imagePath);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok || !response.headers.get('content-type')?.includes('image/png') || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Social PNG response failed.');
  {
   const source = renderedScripts(html).find(script => script.type === 'application/ld+json')?.source;
   if (!source || JSON.parse(source)['@type'] !== 'SoftwareApplication') throw new Error('Missing truthful application JSON-LD.');
  }
  metadataEvidence[route] = { meaningfulMain: true, description: true, canonicalPath: route, socialPng: true, structuredData: true };
 }
 for (const route of ['/login','/register','/forum','/arena','/profile','/moderation','/privacy','/terms','/community','/account/data']) {
  const html = await (await fetch(origin + route)).text();
  if (!/\bnoindex\b/.test(meta(html, 'robots'))) throw new Error('Private/UGC noindex missing: '+route);
 }
 for (const route of ['/__missing-audit-page','/forum/unknown/extra','/.env','/src/app/page.tsx','/.next/server/app/page.js']) {
  const response = await fetch(origin + route); const html = await response.text();
  if (response.status !== 404 || !/\bnoindex\b/.test(meta(html, 'robots')) || !html.includes('href="/"')) throw new Error('Safe 404/source boundary failed: '+route);
 }
 const robots = await (await fetch(origin+'/robots.txt')).text();
 const demo = process.env.NEXT_PUBLIC_USE_EMULATORS === 'true' || process.env.VERCEL_ENV === 'preview' || fs.readFileSync('.next/BUILD_ID','utf8').startsWith('shark-demo-');
 const general = robots.split(/\r?\n\r?\n/)[0];
 if (!/User-agent:\s*\*/i.test(general) || (demo ? !/^Disallow:\s*\/\s*$/mi.test(general) : !/Disallow:\s*\/api\//i.test(general) || !robots.includes('OAI-SearchBot') || !robots.includes('GPTBot'))) throw new Error('Crawler policy failed.');
 const sitemap = await (await fetch(origin+'/sitemap.xml')).text();
 const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname).sort();
 if (!sitemap.includes('<urlset') || JSON.stringify(paths) !== JSON.stringify(demo ? [] : ['/', '/about'])) throw new Error('Sitemap inventory failed.');
 const llms = await fetch(origin+'/llms.txt');
 if (!llms.ok || !llms.headers.get('content-type')?.includes('text/plain')) throw new Error('Optional llms guidance is not exposed as text.');
 const maps = fs.readdirSync('.next/static', { recursive: true }).filter(file => file.endsWith('.map'));
 if (maps.length) throw new Error('Unexpected public production source map artifacts.');
 const unauthenticatedApis={};
 for(const api of ['/api/arena/smoke/submit','/api/ai/generations','/api/forum','/api/account/export','/api/account/requests','/api/account/consent','/api/account/jobs','/api/community/reports','/api/community/moderation']) {
  const response=await fetch(origin+api,{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  if(response.status!==401)throw new Error('Unauthenticated API expected 401 for '+api+', got '+response.status);
  unauthenticatedApis[api]=response.status;
 }
 const consentStatus = await fetch(origin + '/api/account/consent');
 if (consentStatus.status !== 401) throw new Error('Unauthenticated consent status expected 401.');
 unauthenticatedApis['GET /api/account/consent'] = consentStatus.status;
 for (const api of ['/api/account/jobs', '/api/account/jobs/00000000-0000-4000-8000-000000000001', '/api/community/moderation']) {
  const response = await fetch(origin + api);
  if (response.status !== 401) throw new Error('Unauthenticated GET expected 401: ' + api);
  unauthenticatedApis['GET ' + api] = response.status;
 }
 const malformedReceipt = await fetch(origin + '/api/account/jobs/00000000-0000-4000-8000-000000000001', { headers: { 'X-Deletion-Receipt': 'invalid' } });
 if (malformedReceipt.status !== 404) throw new Error('Malformed receipt must fail before server data access.');
 unauthenticatedApis['GET malformed receipt'] = malformedReceipt.status;
 for (const method of ['PUT', 'PATCH']) {
  const path = '/api/learning/history/00000000-0000-4000-8000-000000000001';
  const response = await fetch(origin + path, { method, headers: { 'content-type': 'application/json' }, body: '{}' });
  if (response.status !== 401) throw new Error('Unauthenticated learning write expected 401: ' + method);
  unauthenticatedApis[method + ' ' + path] = response.status;
 }
 fs.mkdirSync('reports',{recursive:true});fs.writeFileSync('reports/production-smoke.json',JSON.stringify({measuredAt:new Date().toISOString(),node:process.version,routes,modelAssets,metadataEvidence,publicSourceMaps:maps.length,crawlerPolicy:true,safe404:true,unauthenticatedApis},null,2));
 for (const route of routes) {
   const limit = budgets[route.route];
   if (!Number.isSafeInteger(limit) || limit < 1 || !route.initialScriptGzip || route.initialScriptGzip > limit) {
     throw new Error('Invalid or exceeded bundle budget: ' + route.route);
   }
 }
 console.log('Production HTTP smoke passed: '+routes.length+' route budgets, public metadata/PNG/JSON-LD, crawler/noindex policy, safe 404/source boundaries, no public source maps and API authentication.');
} finally { server.kill(); }
