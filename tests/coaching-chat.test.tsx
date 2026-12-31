import AiChatbot from '@/components/ai-chatbot';
import { translations } from '@/lib/translations';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { history } from './fixtures/quiz';

const coach = vi.hoisted(() => vi.fn());
vi.mock('@/ai/client-flows', () => ({ aiCoachingChatbotForQuizReview: coach }));
vi.mock('@/lib/error-toast', () => ({ showErrorToast: vi.fn() }));
afterEach(() => { cleanup(); localStorage.clear(); coach.mockReset(); });

it('keeps IME confirmation and key repeats local until a deliberate Enter', async () => {
  coach.mockResolvedValue({ ok: true, data: { aiResponse: 'A reply' } });
  render(<AiChatbot sessionId="composing" results={history} trigger={null} lang="vi" t={translations.vi} />);
  const box = screen.getByRole('textbox');
  fireEvent.change(box, { target: { value: 'Giải thích' } });
  fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(box, { key: 'Enter', repeat: true });
  expect(coach).not.toHaveBeenCalled();
  expect((box as HTMLInputElement).value).toBe('Giải thích');
  await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }); });
  expect(coach).toHaveBeenCalledOnce();
});

it('recalls a successful exchange after eviction, excludes failed turns and resets on a new quiz', async () => {
  const props = { sessionId: "first", results: history, trigger: null, lang: 'en', t: translations.en };
  const view = render(<AiChatbot {...props} />);
  async function send(message: string, reply: string | null) {
    coach.mockResolvedValueOnce(reply === null ? { ok: false, error: { code: 'AI-UNAVAILABLE' } }
      : { ok: true, data: { aiResponse: reply } });
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: message } });
    await act(async () => fireEvent.keyDown(box, { key: 'Enter' }));
    return coach.mock.lastCall![0].chatHistory;
  }
  await send('First question', 'Original detail');
  await send('Only failed text', null);
  await send('Long answer please', 'x'.repeat(70_000));
  // The long pair cannot fit in the quiz history allocation; the old implementation forgot both pairs here.
  expect(await send('New subject', 'Recent explanation. '.repeat(12))).toEqual([]);
  const recalled = await send('Explain “Original detail”', 'Here is why.');
  expect(recalled).toEqual([{ role: 'user', message: 'First question' }, { role: 'model', message: 'Original detail' }]);
  const ordinary = await send('Continue', 'OK');
  expect(ordinary[0].message).toBe('New subject');
  expect(ordinary.some((turn: { message: string }) => turn.message === 'Only failed text')).toBe(false);
  view.rerender(<AiChatbot {...props} sessionId="second" results={{ ...history, totalTime: 2 }} />);
  expect(await send('Explain “Original detail”', 'New quiz')).toEqual([]);
});

it('preserves pending coaching across feedback recovery and ignores a late reply from another attempt', async () => {
  const props = { results: history, trigger: null, lang: 'en', t: translations.en, sessionId: 'first' };
  const view = render(<AiChatbot {...props} />);
  const submit = (message: string) => {
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: message } });
    fireEvent.keyDown(box, { key: 'Enter' });
  };
  const pending = () => {
    let finish!: (answer: string) => void;
    coach.mockImplementationOnce(() => new Promise(resolve => {
      finish = answer => resolve({ ok: true, data: { aiResponse: answer } });
    }));
    return (answer: string) => act(async () => finish(answer));
  };
  const first = pending();
  submit('First question');
  const firstSignal = coach.mock.lastCall![1].signal;
  view.rerender(<AiChatbot {...props} results={{ ...history, config: { ...history.config, topicEn: 'Recovered' } }} />);
  expect(firstSignal.aborted).toBe(false);
  await first('First reply');
  const second = pending();
  submit('Follow up');
  expect(coach.mock.lastCall![0].chatHistory.map((turn: { message: string }) => turn.message)).toEqual(['First question', 'First reply']);
  const secondSignal = coach.mock.lastCall![1].signal;
  const nextResults = { ...history, quizResults: [{ ...history.quizResults[0], question: 'Next quiz question?' }] };
  view.rerender(<AiChatbot {...props} sessionId="second" results={nextResults} lang="vi" t={translations.vi} />);
  expect(secondSignal.aborted).toBe(true);
  expect(screen.getByRole('log').textContent).toBe(translations.vi.botIntro);
  await second('Stale reply');
  expect(screen.queryByText('Stale reply')).toBeNull();
  coach.mockResolvedValueOnce({ ok: true, data: { aiResponse: 'OK' } });
  await act(async () => submit('New attempt'));
  expect(coach.mock.lastCall![0].chatHistory).toEqual([]);
  expect(coach.mock.lastCall![0].quizQuestions.map((item: { questionText: string }) => item.questionText)).toEqual(['Next quiz question?']);
});

it('does not resend a question opened from quiz feedback when the attempt changes', async () => {
  coach.mockResolvedValue({ ok: true, data: { aiResponse: 'Feedback explanation' } });
  const props = { sessionId: 'first', results: null, trigger: { message: 'Explain this answer', timestamp: 1 },
    lang: 'en', t: translations.en };
  const view = render(<AiChatbot {...props} />);
  await screen.findByText('Feedback explanation');
  view.rerender(<AiChatbot {...props} sessionId="second" />);
  expect(screen.getByRole('log').textContent).toBe(translations.en.botIntro);
  expect(coach).toHaveBeenCalledTimes(1);
});

it('bounds mounted messages, restores the reading position and keeps earlier turns accessible', async () => {
  coach.mockImplementation(({ userMessage }) => Promise.resolve({ ok: true, data: { aiResponse: 'Reply ' + userMessage } }));
  const props = { sessionId: 'bounded', results: null, trigger: null, lang: 'en', t: translations.en };
  const view = render(<AiChatbot {...props} />);
  const box = screen.getByRole('textbox');
  for (let i = 0; i < 32; i++) {
    fireEvent.change(box, { target: { value: 'Item ' + i } });
    await act(async () => fireEvent.keyDown(box, { key: 'Enter' }));
  }
  expect(screen.queryByText('Item 0')).toBeNull();
  expect(screen.getByRole('log').children.length).toBeLessThanOrEqual(61);
  fireEvent.click(screen.getByRole('button', { name: 'Older messages' }));
  expect(screen.getByText('Item 0')).toBeTruthy();
  screen.getByRole('log').scrollTop = 75;
  fireEvent.click(screen.getByRole('button', { name: /minimize chat/i }));
  fireEvent.click(screen.getByRole('button', { name: translations.en.askShark }));
  expect(screen.getByRole('log').scrollTop).toBe(75);
  fireEvent.click(screen.getByRole('button', { name: 'Newer messages' }));
  expect(screen.getByText('Reply Item 31')).toBeTruthy();
  view.rerender(<AiChatbot {...props} sessionId="fresh" />);
  expect(screen.getByRole('log').textContent).toBe(translations.en.botIntro);
}, 15000);

it.each(['send', 'cancel', 'reset'])('handles a queued quiz question once on %s', async action => {
  let finish!: () => void;
  coach.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ok: true, data: { aiResponse: 'First answer' } });
  })).mockResolvedValue({ ok: true, data: { aiResponse: 'Second answer' } });
  const props = { sessionId: 'quiz', results: history, lang: 'en', t: translations.en };
  const view = render(<AiChatbot {...props} trigger={{ timestamp: 1, message: 'First' }} />);
  const trigger = { timestamp: 2, message: 'Second' };
  view.rerender(<AiChatbot {...props} trigger={trigger} />);
  const cancel = screen.getByRole('button', { name: 'Cancel queued question' });
  if (action === 'cancel') fireEvent.click(cancel);
  if (action === 'reset') view.rerender(<AiChatbot {...props} sessionId="next" trigger={trigger} />);
  await act(async () => finish());
  expect(coach).toHaveBeenCalledTimes(action === 'send' ? 2 : 1);
  if (action === 'send') expect(coach.mock.lastCall![0]).toMatchObject({
    userMessage: 'Second', chatHistory: [{ message: 'First' }, { message: 'First answer' }],
  });
});

it('keeps original evidence indices when only nonadjacent questions fit', async () => {
  coach.mockResolvedValue({ ok: true, data: { aiResponse: 'Answer' } });
  const results = { ...history, quizResults: [0, 1, 2, 3].map(index => ({
    ...history.quizResults[0], question: 'Stem ' + index, isCorrect: index % 2 === 0, explanation: 'x'.repeat(55000),
  })) };
  render(<AiChatbot sessionId="indices" results={results} lang="en" t={translations.en} trigger={{ timestamp: 1, message: 'Review' }} />);
  await screen.findByText('Answer');
  expect(coach.mock.calls[0][0].quizQuestions).toMatchObject([
    { questionText: 'Stem 1', originalQuestionIndex: 1 }, { questionText: 'Stem 3', originalQuestionIndex: 3 },
  ]);
});

it('moves past a full page to just the late reply without overlapping the previous page', async () => {
  coach.mockImplementation(({ userMessage }) => Promise.resolve({ ok: true, data: { aiResponse: 'Reply ' + userMessage } }));
  render(<AiChatbot sessionId="late" results={null} lang="en" t={translations.en} trigger={null} />);
  const box = screen.getByRole('textbox');
  const send = async (i: number) => {
    fireEvent.change(box, { target: { value: 'Message ' + i } });
    await act(async () => fireEvent.keyDown(box, { key: 'Enter' }));
  };
  for (let i = 0; i < 30; i++) await send(i);
  let finish!: () => void;
  coach.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ok: true, data: { aiResponse: 'Late answer' } });
  }));
  await send(30);
  const browse = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  browse('Older messages');
  await act(async () => finish());
  expect(screen.getByText('Message 0')).toBeTruthy();
  browse('Newer messages');
  expect(screen.getByText('Message 30')).toBeTruthy();
  expect(screen.queryByText('Late answer')).toBeNull();
  browse('Newer messages');
  expect(screen.getByText('Late answer')).toBeTruthy();
  expect(screen.queryByText('Message 30')).toBeNull();
  browse('Older messages');
  expect(screen.getByText('Reply Message 0')).toBeTruthy();
}, 20000);
