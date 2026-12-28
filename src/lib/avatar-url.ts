import { PROFILE_LIMITS } from './data-limits';

// Firebase Auth photoURL is editable by the account holder. Accept only the
// canonical Google avatar paths, including common size/crop suffixes.
export function avatarUrl(value: unknown): string {
  return typeof value === 'string' && value.length <= PROFILE_LIMITS.photoURL
    && /^https:\/\/lh3\.googleusercontent\.com\/a-?\/[A-Za-z0-9_-]+(?:=[A-Za-z0-9_-]+)?$/.test(value)
    ? value : '';
}
