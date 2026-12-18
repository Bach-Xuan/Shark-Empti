import { publicMessages } from '@/lib/i18n/public';
import { learningNotices } from '@/lib/i18n/learning-notices';
import { jobMessages } from '@/lib/i18n/jobs';
import { serviceMessages } from '@/lib/i18n/service';
import { common } from '@/lib/i18n/common';
import { errorMessages } from '@/lib/i18n/errors';
import { uiMessages } from '@/lib/i18n/ui';
import { translations } from '@/lib/translations';
import { expect, it } from 'vitest';

function compareMessages(en: unknown, vi: unknown, path: string) {
  if (en !== null && typeof en === 'object') {
    expect(vi, path).toBeTruthy();
    expect(typeof vi, path).toBe('object');
    expect(Array.isArray(vi), path).toBe(Array.isArray(en));
    const translated = vi as Record<string, unknown>;
    expect(Object.keys(en).length, path).toBeGreaterThan(0);
    expect(Object.keys(translated).sort(), path).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(en)) compareMessages(value, translated[key], path + '.' + key);
    return;
  }
  for (const entry of [en, vi]) {
    expect(typeof entry, path).toBe('string');
    expect(String(entry).trim(), path).not.toMatch(/^(?:\.{3}|…|undefined|null)?$/);
  }
  const parameters = (text: unknown) => [...String(text).matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  expect(parameters(vi), path).toEqual(parameters(en));
}

for (const [name, catalog] of Object.entries({ app: translations, common, errors: errorMessages, ui: uiMessages, publicMessages, learningNotices, jobMessages, serviceMessages })) {
  it(`${name} has matching English/Vietnamese keys and interpolation parameters`, () => {
    compareMessages(catalog.en, catalog.vi, name);
  });
}
