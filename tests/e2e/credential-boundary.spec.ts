import { credentialScan } from '../../scripts/lib/credential-scan.mjs';
import { signInDemo } from './auth';
import { expect, test } from './fixtures';

test('keeps provider credentials out of browser traffic and storage during study and contact', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'The DevTools Protocol session requires Chromium.');
  const tools = await context.newCDPSession(page);
  await tools.send('Network.enable');
  const violations = new Set<string>();
  const apiPaths = new Set<string>();
  let requests = 0;
  let userHeaders = 0;
  const inspect = (value: string) => {
    for (const kind of credentialScan(value).findings) violations.add(kind);
  };
  const pending: Promise<void>[] = [];
  context.on('request', request => {
    pending.push((async () => {
      const url = new URL(request.url());
      const headers = await request.allHeaders();
      inspect(request.url());
      inspect(JSON.stringify(headers));
      inspect(request.postData() ?? '');
      if (url.hostname === 'openrouter.ai' || headers['x-api-key']) violations.add('direct provider traffic');
      const api = url.pathname.startsWith('/api/');
      if (api) apiPaths.add(url.pathname);
      if (api || headers.authorization) {
        if (!['localhost', '127.0.0.1'].includes(url.hostname)) violations.add('external authorization');
        const bearer = headers.authorization?.match(/^Bearer ([^.]+)\.([^.]+)\./);
        if (!bearer) { violations.add('missing user identity'); return; }
        const claims = JSON.parse(Buffer.from(bearer[2], 'base64url').toString());
        if (claims.aud !== 'demo-shark-empti' || !claims.sub || claims.iss !== 'https://securetoken.google.com/demo-shark-empti') {
          violations.add('unexpected bearer');
        } else userHeaders++;
      }
    })());
  });
  tools.on('Network.requestWillBeSent', event => {
    requests++;
    inspect(JSON.stringify(event.request.headers));
  });
  const checkStorage = async () => {
    const storage = await page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]);
    for (const value of [...storage, JSON.stringify(await context.cookies())]) {
      inspect(value);
      if (/private_key|service_role|refreshToken|accessToken|OPENROUTER_API_KEY|Bearer\s+/i.test(value)) violations.add('stored credential');
    }
  };
  await signInDemo(page);
  await checkStorage();
  await page.getByPlaceholder('e.g. Calculus, Redox reactions...').fill('Addition');
  await page.getByRole('textbox', { name: 'Number of Questions' }).fill('1');
  await page.getByRole('button', { name: /start learning/i }).click();
  await page.getByRole('button', { name: '4', exact: true }).click();
  await checkStorage();
  await page.getByRole('button', { name: /finish|results/i }).click();
  await expect(page.getByRole('heading', { name: /100%/ })).toBeVisible();
  await page.goto('/contact');
  const mail = page.locator('main a[href^="mailto:"]').first();
  await expect(mail).toHaveAttribute('href', /^mailto:[^?@]+@[^?@]+$/);
  // Exercise the handoff without opening a mail client or sending correspondence.
  await mail.evaluate(link => link.addEventListener('click', e => e.preventDefault(), { once: true }));
  await mail.click();
  await checkStorage();
  await Promise.all(pending);
  expect(requests).toBeGreaterThan(0);
  expect(userHeaders).toBeGreaterThan(0);
  expect(apiPaths).toContain('/api/account/consent');
  expect(apiPaths).toContain('/api/ai/generations');
  expect([...apiPaths].some(path => path.endsWith('/attempt'))).toBe(true);
  expect([...apiPaths].some(path => path.startsWith('/api/learning/history/'))).toBe(true);
  expect([...violations]).toEqual([]);
});
