import { localeFor } from './i18n';
import { readTimeMillis } from './time';
/** Normalized application instant; null means absent or invalid stored metadata. */
export type StoredDate = number | null;
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(language: string, options: Intl.DateTimeFormatOptions) {
  const locale = localeFor(language);
  const key = locale + JSON.stringify(options);
  const cached = formatters.get(key);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat(locale, options);
  if (formatters.size >= 24) formatters.clear();
  formatters.set(key, created);
  return created;
}
export function formatStoredDate(value: unknown, language: string, options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }): string {
  try {
    const millis = readTimeMillis(value);
    return millis === null ? '...' : formatter(language, options).format(millis);
  } catch { return '...'; }
}

export function formatForumDate(item: { createdAt: unknown; updatedAt?: unknown }, language: string, editedLabel: string): string {
 const formatted = formatStoredDate(item.createdAt, language);
 return readTimeMillis(item.updatedAt) !== null ? formatted + ' (' + editedLabel + ')' : formatted;
}
