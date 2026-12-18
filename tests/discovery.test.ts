// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/llms.txt/route';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
vi.mock('server-only', () => ({}));
afterEach(() => vi.unstubAllEnvs());

it('lists precisely the canonical public pages and separates search from training', async () => {
  vi.stubEnv('NEXT_PUBLIC_USE_EMULATORS', 'false');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('SITE_URL', 'https://study.example');
  const text = await GET().text();
  const links = [...text.matchAll(/\]\((https:[^)]+)\)/g)].map(match => match[1]);
  expect(links).toEqual(['https://study.example/', 'https://study.example/about']);
  expect(sitemap().map(entry => entry.url)).toEqual(links);
  const policy = robots();
  expect(policy.sitemap).toBe('https://study.example/sitemap.xml');
  expect(policy.rules).toEqual([
    expect.objectContaining({ disallow: '/api/' }),
    expect.objectContaining({ userAgent: expect.arrayContaining(['OAI-SearchBot']), allow: ['/$', '/about$', '/llms.txt$', '/sitemap.xml$', '/_next/static/', '/fonts/'], disallow: '/' }),
    expect.objectContaining({ userAgent: expect.arrayContaining(['GPTBot']), disallow: '/' }),
  ]);
});

it.each([['true', 'production'], ['false', 'preview']])('hides demo and preview inventories', async (emulators, environment) => {
  vi.stubEnv('NEXT_PUBLIC_USE_EMULATORS', emulators);
  vi.stubEnv('VERCEL_ENV', environment);
  expect(robots().rules).toEqual({ userAgent: '*', disallow: '/' });
  expect(sitemap()).toEqual([]);
  expect(await GET().text()).not.toContain('https://');
});
