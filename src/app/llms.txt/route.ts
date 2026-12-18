import { discoveryPages, indexPublicPages, siteOrigin } from '@/lib/site-metadata';

export function GET() {
  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' };
  if (!indexPublicPages()) return new Response('# Shark Empti\n\nPrivate verification environment.\n', { headers });
  const origin = siteOrigin();
  const links = discoveryPages.map(page => `- [${page.title}](${new URL(page.path, origin).href}) — ${page.summary}`);
  return new Response([
    '# Shark Empti',
    '> A bilingual study application for learners using English or Vietnamese. Quiz feedback and camera estimates are study aids, not validated assessments.',
    '## Public resources', links.join('\n'),
    '## Scope', 'Use only the public resources above. Exclude account data, study records, community posts, Arena content and API responses. Respect robots.txt and page-level noindex directives.',
    '',
  ].join('\n\n'), { headers });
}
