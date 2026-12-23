import * as drafts from '@/hooks/use-learning-draft';
import QuizView from '@/components/quiz-view';
import { translations } from '@/lib/translations';
import { act,cleanup,fireEvent,render,screen } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
const mocks = vi.hoisted(() => ({ generate: vi.fn(), feedback: vi.fn(async () => ({ ok: false, error: { code: 'AI-INVALID-RESPONSE' } })) }));
vi.mock('@/ai/client-flows', () => ({ generateQuestions: mocks.generate, personalizedQuizPerformanceFeedback: mocks.feedback, shortAnswerAnalysis: vi.fn() }));
vi.mock('@/lib/error-toast', () => ({ showErrorToast: vi.fn(), showUnexpectedErrorToast: vi.fn() }));
const config = { subject: 'math', grade: 'none', topic: 'Addition', type: 'Multiple Choice', difficulty: 'Easy', numQuestions: '1', timeLimit: '1' };
const questions = [{ question: '2+2?', options: ['4', '3'], correct: '4', explanation: 'Addition', type: 'Multiple Choice', difficulty: 'Easy' }];
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });
it('finishes a timed quiz only once even as timer/effects rerender', async () => {
  vi.useFakeTimers(); const finish = vi.fn().mockResolvedValue(true);
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={questions} onFinish={finish} onAskGuru={() => {}} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(finish).toHaveBeenCalledTimes(1);
  expect(mocks.feedback).toHaveBeenCalledTimes(1);
});
it('highlights the same choice that the normalized answer key accepts', () => {
  const bank = [{ ...questions[0], options: ['Paris', 'Rome', 'Berlin', 'Lima'], correct: ' PARIS ' }];
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={bank} onFinish={vi.fn()} onAskGuru={() => {}} />);
  const choice = screen.getByRole('button', { name: 'Paris' });
  fireEvent.click(choice);
  expect(choice.classList.contains('border-green-500')).toBe(true);
});

it('keeps current question and answers when UI language changes', () => {
  const props = { config, initialQuestions: questions, onFinish: vi.fn().mockResolvedValue(true), onAskGuru: () => {} };
  const view = render(<QuizView {...props} t={translations.en} lang="en" />);
  fireEvent.click(screen.getByRole('button', { name: '4' }));
  view.rerender(<QuizView {...props} t={translations.vi} lang="vi" />);
  expect(screen.getByRole('button', { name: '4' }).hasAttribute('disabled')).toBe(true);
  expect(mocks.generate).not.toHaveBeenCalled();
});

it.each([false, true])('enforces the answer limit before accepting quiz input (Arena = %s)', async blindAnswers => {
  const bank = [{ ...questions[0], type: 'Short Answer', correct: '4' }];
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={bank} blindAnswers={blindAnswers} onFinish={vi.fn()} onAskGuru={() => {}} />);
  const input = screen.getByRole('textbox') as HTMLInputElement;
  expect(input.maxLength).toBe(4);
  const submit = screen.getByRole('button', { name: translations.en.submitAnswer });
  expect(input.getAttribute('inputmode')).toBe('decimal');
  for (const value of ['four', '4 kg', '2+2', '4/1', '1e0']) {
    fireEvent.change(input, { target: { value } });
    expect(input.value).toBe('');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(submit.hasAttribute('disabled')).toBe(true);
    expect(input.disabled).toBe(false);
  }
  fireEvent.change(input, { target: { value: '4'.repeat(2001) } });
  fireEvent.click(submit);
  expect(input.disabled).toBe(false);
  for (const value of ['4', '4,', '4,0']) fireEvent.change(input, { target: { value } });
  expect(input.value).toBe('4,0');
  fireEvent.click(submit);
  expect(screen.queryByRole('button', { name: translations.en.submitAnswer })).toBeNull();
});

it('gives the learner the full time limit after slow question generation', async () => {
  vi.useFakeTimers();
  let release!: () => void;
  mocks.generate.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ ok: true, data: { questions } }); }));
  const finish = vi.fn().mockResolvedValue(true);
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={null} onFinish={finish} onAskGuru={() => {}} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(61_000); release(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
  expect(finish).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(finish).toHaveBeenCalledOnce();
});

it.each(['', '1'])('updates the visible clock without rerunning the parent quiz hooks (limit %s)', async timeLimit => {
  vi.useFakeTimers();
  const parent = vi.spyOn(drafts, 'useLearningLeaveGuard');
  const finish = vi.fn().mockResolvedValue(true);
  const view = render(<QuizView t={translations.en} lang="en" config={{ ...config, timeLimit }}
    initialQuestions={questions} onFinish={finish} onAskGuru={() => {}} />);
  const renders = parent.mock.calls.length;
  for (let i = 0; i < 10; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(screen.getByText(timeLimit ? '0:50' : '0:10')).toBeTruthy();
  expect(parent.mock.calls.length - renders).toBe(0);
  expect(finish).not.toHaveBeenCalled();
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('freezes elapsed time at submission and retries the same result without regenerating feedback', async () => {
  vi.useFakeTimers();
  let release!: () => void;
  mocks.feedback.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ ok: false, error: { code: 'AI-INVALID-RESPONSE' } }); }));
  const finish = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={questions} onFinish={finish} onAskGuru={() => {}} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(59_500); });
  fireEvent.click(screen.getByRole('button', { name: '4' }));
  fireEvent.click(screen.getByRole('button', { name: translations.en.finish }));
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); release(); });
  expect(finish).toHaveBeenCalledTimes(1);
  expect(finish.mock.calls[0][0].totalTime).toBe(59);
  await act(async () => { fireEvent.click(screen.getByRole('button')); });
  expect(finish).toHaveBeenCalledTimes(2);
  expect(finish.mock.calls[1][0]).toBe(finish.mock.calls[0][0]);
  expect(mocks.feedback).toHaveBeenCalledTimes(1);
});

it('keeps an accepted answer when a restored Arena clock expires during feedback', async () => {
  vi.useFakeTimers();
  const finish = vi.fn().mockResolvedValue(true);
  render(<QuizView t={translations.en} lang="en" config={config} initialQuestions={questions} startedAtMs={Date.now() - 59000}
    blindAnswers onFinish={finish} onAskGuru={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: '4' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(1100); document.dispatchEvent(new Event('visibilitychange')); });
  expect(finish).toHaveBeenCalledTimes(1);
  expect(finish.mock.calls[0][0].quizResults[0].userAnswer).toBe('4');
  expect(mocks.feedback).not.toHaveBeenCalled();
});
