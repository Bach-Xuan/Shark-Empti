/** Inclusive lower bounds, in ascending order. Confidence is independent of score. */
export const SCORE_BANDS = [
  { min: 0, description: 'recurring gaps' },
  { min: 40, description: 'inconsistent performance' },
  { min: 65, description: 'partial understanding' },
  { min: 80, description: 'mostly correct work' },
  { min: 92, description: 'consistent mastery across varied tasks' },
] as const;

export const MIN_SKILL_EVIDENCE = 8;

export function scoreBand(score: number) {
  return SCORE_BANDS.reduce<number>((band, { min }, index) => score >= min ? index : band, 0);
}
