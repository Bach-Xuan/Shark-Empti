/** Inclusive lower bounds, in ascending order. Only skill estimates receive a discount. */
export const SCORE_BANDS = [
  { min: 0, description: 'recurring gaps' },
  { min: 40, description: 'inconsistent performance' },
  { min: 65, description: 'partial understanding' },
  { min: 80, description: 'mostly correct work' },
  { min: 92, description: 'consistent mastery across varied tasks' },
] as const;

export const PROVISIONAL_CAP = SCORE_BANDS[1].min - 1;
export const KEEP_BAND_AT = 8;
export const ONE_BAND_AT = KEEP_BAND_AT / 2;

export function scoreBand(score: number) {
  return SCORE_BANDS.reduce<number>((band, { min }, index) => score >= min ? index : band, 0);
}

export function evidenceDiscount(observations: number) {
  return observations >= KEEP_BAND_AT ? 0 : observations >= ONE_BAND_AT ? 1 : 2;
}
