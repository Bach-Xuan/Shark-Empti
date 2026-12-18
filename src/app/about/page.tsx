import type { Metadata } from 'next';
import { ApplicationMetadata } from '@/components/application-metadata';
import { ServiceInformation } from '@/components/service-information';
import { cookies } from 'next/headers';
import { PREFERENCE_COOKIE, parsePreferences } from '@/lib/preferences';
import { serviceMessages } from '@/lib/i18n/service';

export async function generateMetadata(): Promise<Metadata> {
  const lang = parsePreferences((await cookies()).get(PREFERENCE_COOKIE)?.value)?.lang ?? 'en';
  return { title: serviceMessages[lang].about.title, alternates: { canonical: '/about' }, description: serviceMessages[lang].about.intro };
}
export default async function About() {
  return <>
    <ApplicationMetadata />
    <ServiceInformation section="about" />
  </>;
}
