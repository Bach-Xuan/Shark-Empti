import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SkillSummary } from '@/components/skill-summary';
import { scoreAlert } from '@/components/score-style';
import { scoreBand } from '@/lib/score-bands';
import { skillScores } from '@/lib/skill-scores';
import { translations } from '@/lib/translations';
import { readHistoryItem } from '@/lib/history-schema';
import { analysis, assessed, history } from './fixtures/quiz';

afterEach(cleanup);

it('uses progressively narrower bands and matches the alert to the displayed average', () => {
  expect([0, 39, 40, 64, 65, 79, 80, 91, 92, 100].map(scoreBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  expect(scoreAlert(null)).toBeNull();
  expect(scoreAlert(39.94)?.text).toContain('rose');
  expect(scoreAlert(39.96)?.text).toContain('amber');
  expect(scoreAlert(64.94)?.text).toContain('amber');
  expect(scoreAlert(64.96)).toBeNull();
});

it('summarizes reductions below the values and distinguishes missing evidence from a low grade', () => {
  const row = readHistoryItem('test', { ...history, analysis: assessed, date: new Date(history.date).toISOString() });
  expect(row?.analysis?.skillEvidence).toEqual(assessed.skillEvidence);
  const scores = skillScores([row?.analysis], translations.en);
  const view = render(<SkillSummary scores={scores} lang="en" />);
  const note = screen.getByRole('note');
  expect(note.previousElementSibling?.tagName).toBe('DL');
  expect(within(note).getByText('Lowered by 1 band').parentElement?.textContent).toContain('Logical Reasoning');
  expect(within(note).getByText('Lowered by 2 bands').parentElement?.textContent).toContain('Concept Mastery');
  expect(within(note).getByText(/Provisional/).parentElement?.textContent).toContain('Error Awareness');
  expect(screen.getByText('34/100').closest('div')?.className).toContain('dark:text-rose-100');
  expect(screen.getByText('60/100').closest('div')?.className).toContain('dark:text-amber-100');
  expect(screen.getByText('70/100').closest('div')?.className).not.toMatch(/rose|amber/);
  view.rerender(<SkillSummary scores={skillScores([analysis, assessed, undefined], translations.vi)} lang="vi" />);
  expect(screen.getByRole('note').textContent).toContain('Giảm 2 bậc');
  expect(screen.getByRole('note').textContent).toContain('(1/2)');
  view.rerender(<SkillSummary scores={skillScores([{ ...analysis, cognitiveMetrics: assessed.cognitiveMetrics }], translations.en)} lang="en" />);
  expect(screen.queryByRole('note')).toBeNull();
});
