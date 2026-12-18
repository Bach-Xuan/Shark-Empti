import { headers } from 'next/headers';
import { siteOrigin } from '@/lib/site-metadata';

/** Public product facts only. Never serialize session or profile data into discovery metadata. */
export async function ApplicationMetadata() {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const origin = siteOrigin();
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': new URL('/#application', origin).href,
    name: 'Shark Empti',
    url: origin.href,
    description: 'Study with quizzes, flashcards, guided practice and feedback in English and Vietnamese.',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Web',
    inLanguage: ['en', 'vi'],
    featureList: ['Practice quizzes', 'Flashcards', 'Shark Guru coaching', 'Learning history'],
    subjectOf: { '@type': 'WebPage', url: new URL('/about', origin).href },
  };
  return <script type="application/ld+json" nonce={nonce}
    dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />;
}
