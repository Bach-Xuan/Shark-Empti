import { scoreBand } from '@/lib/score-bands';

const critical = {
  text: 'text-rose-800 dark:text-rose-300',
  panel: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-100',
  label: { en: 'Low', vi: 'Thấp' },
};
const warning = {
  text: 'text-amber-800 dark:text-amber-300',
  panel: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100',
  label: { en: 'Warning', vi: 'Cảnh báo' },
};

export function scoreAlert(score: number | null) {
  if (score === null) return null;
  // Use the same precision as the displayed skill average at a band boundary.
  const band = scoreBand(Math.round(score * 10) / 10);
  return band === 0 ? critical : band === 1 ? warning : null;
}
