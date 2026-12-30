import ResultView from '@/components/result-view';
import { translations } from '@/lib/translations';
import { uiMessage } from '@/lib/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { analysis, history } from './fixtures/quiz';

const mocks = vi.hoisted(() => ({ feedback: vi.fn() }));
vi.mock('@/ai/client-flows', () => ({ personalizedQuizPerformanceFeedback: mocks.feedback }));
vi.mock('@/components/ui-text', () => ({ UiText: () => null }));
vi.mock('@/lib/error-toast', () => ({ showErrorToast: vi.fn(), showUnexpectedErrorToast: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('rounds 23/40 to 58% locally and preserves a previous Arena receipt when replayed', () => {
  const quizResults = Array.from({ length: 40 }, (_, i) => ({
    ...history.quizResults[0], isCorrect: i < 23, userAnswer: i < 23 ? '4' : '3',
  }));
  const props = { t: translations.en, lang: 'en' as const, results: { ...history, quizResults },
    onRetakeNew: vi.fn(), onRetakeSame: vi.fn(), onViewDashboard: vi.fn() };
  const page = render(<ResultView {...props} />);
  expect(screen.getByRole('heading', { name: /58%/ })).toBeTruthy();
  page.rerender(<ResultView {...props} arenaScore={57} />);
  expect(screen.getByRole('heading', { name: /57%/ })).toBeTruthy();
});

it('retries persistence of recovered feedback without requesting another generation', async () => {
  const feedback = { ...analysis, topicEn: 'Addition', topicVi: 'Phép cộng' };
  mocks.feedback.mockResolvedValue({ ok: true, data: feedback });
  const recover = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const { analysis: _analysis, ...results } = history;
  void _analysis;
  render(<ResultView t={translations.en} lang="en" results={results} onRecoverAnalysis={recover}
    onRetakeNew={() => undefined} onRetakeSame={() => undefined} onViewDashboard={() => undefined} />);
  const retry = await screen.findByRole('button', { name: uiMessage('en', 'resultview.retry') });
  expect(mocks.feedback).toHaveBeenCalledTimes(1);
  fireEvent.click(retry);
  await waitFor(() => expect(recover).toHaveBeenCalledTimes(2));
  expect(recover).toHaveBeenLastCalledWith(feedback);
  expect(mocks.feedback).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole('button', { name: uiMessage('en', 'resultview.retry') })).toBeNull());
});

it('keeps one analysis in flight when the save callback changes for the same result', async () => {
  const { analysis: _previous, ...results } = history;
  void _previous;
  const feedback = { ...analysis, topicEn: 'Addition', topicVi: 'Phép cộng' };
  let finish!: () => void;
  mocks.feedback.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ok: true, data: feedback });
  }));
  const first = vi.fn(), latest = vi.fn().mockResolvedValue(true);
  const props = { t: translations.en, lang: 'en' as const, results,
    onRetakeNew: vi.fn(), onRetakeSame: vi.fn(), onViewDashboard: vi.fn() };
  const view = render(<ResultView {...props} onRecoverAnalysis={first} />);
  view.rerender(<ResultView {...props} onRecoverAnalysis={latest} />);
  expect(mocks.feedback).toHaveBeenCalledOnce();
  finish();
  await waitFor(() => expect(latest).toHaveBeenCalledWith(feedback));
  expect(first).not.toHaveBeenCalled();
});

it('waits for explicit retry after the personal quiz already tried analysis', async () => {
  mocks.feedback.mockResolvedValueOnce({ ok: true, data: { ...analysis, topicEn: 'Math', topicVi: 'Toán' } });
  const recover = vi.fn().mockResolvedValue(true);
  render(<ResultView t={translations.en} lang="en" results={{ ...history, analysis: undefined }} analysisAttempted
    onRecoverAnalysis={recover} onRetakeNew={() => undefined} onRetakeSame={() => undefined} onViewDashboard={() => undefined} />);
  expect(mocks.feedback).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: uiMessage('en', 'resultview.retry') }));
  await waitFor(() => expect(recover).toHaveBeenCalledOnce());
  expect(mocks.feedback).toHaveBeenCalledOnce();
});
