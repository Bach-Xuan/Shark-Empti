import PlaygroundView from '@/components/playground-view';
import { translations } from '@/lib/translations';
import { act,cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { uiMessage } from '@/lib/i18n';
import { history } from './fixtures/quiz';
import { roadmapTopicId } from '@/lib/roadmap-identity';
const mocks = vi.hoisted(() => ({ validate: vi.fn(), flashcards: vi.fn(), practice: vi.fn(), grade: vi.fn(), write: vi.fn() }));
vi.mock('@/ai/client-flows', () => ({ validateAcademicTopic: mocks.validate, generateFlashcards: mocks.flashcards, generatePractice: mocks.practice, shortAnswerAnalysis: mocks.grade }));
vi.mock('@/firebase', () => ({ useUser: () => ({ user: { uid: 'first' } }), useFirestore: () => ({}) }));
vi.mock('@/lib/learning-client', () => ({ writeLearningRecord: mocks.write }));
vi.mock('@/lib/error-toast', () => ({ showErrorToast: vi.fn(), showUnexpectedErrorToast: vi.fn() }));
vi.mock('@/components/feature-help', () => ({ default: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const weakPoints = [{ topicId: 'addition', topic: 'Addition', errorCount: 1, totalQuestions: 1, errorRate: 100, strengths: [], weaknesses: [], recommendations: [] }];
it('sends only three distinct mistakes for the selected subject, grade and topic captured at validation', async () => {
  const wrong = { ...history.quizResults[0], userAnswer: '3', isCorrect: false, aiFeedback: 'private' };
  const other = { ...history, config: { ...history.config, grade: '9' }, quizResults: [{ ...wrong, question: 'Other grade' }] };
  const selected = { ...history, quizResults: [
    history.quizResults[0], { ...wrong, question: 'Time', errorCategory: 'Time Expired' },
    { ...wrong, userAnswer: '-' }, { ...wrong, userAnswer: ' ' }, { ...wrong, question: 'x'.repeat(501) },
    wrong, wrong, ...['Q2', 'Q3', 'Q4'].map(question => ({ ...wrong, question })),
  ] };
  const topicId = roadmapTopicId(history.config);
  const groups = [other, selected].map(row => ({ ...weakPoints[0], topicId: roadmapTopicId(row.config) }));
  const props = { t: translations.en, lang: 'en' as const, weakPoints: groups, totalAttempts: 2, totalErrors: 5,
    initialConfig: { tab: 'practice' as const, concept: 'Addition', topicId }, onAskGuru: vi.fn() };
  let resolve!: (value: unknown) => void;
  mocks.validate.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  mocks.practice.mockResolvedValueOnce({ ok: false, error: { code: 'AI-TRANSPORT-FAILED' } });
  const screenView = render(<PlaygroundView {...props} history={[other, selected]} />);
  fireEvent.click(screen.getByRole('button', { name: translations.en.startPractice }));
  screenView.rerender(<PlaygroundView {...props} history={[other]} />);
  await act(async () => resolve({ ok: true, data: { isValid: true } }));
  expect(mocks.practice.mock.calls[0][0]).toEqual({
    concept: 'Addition', numQuestions: 5, language: 'en',
    mistakeContext: ['2+2?', 'Q2', 'Q3'].map(question => ({ question, userAnswer: '3', correct: '4' })),
  });
});

it('falls back to concept practice when the selected group has no usable answers', async () => {
  mocks.validate.mockResolvedValueOnce({ ok: true, data: { isValid: true } });
  mocks.practice.mockResolvedValueOnce({ ok: false, error: { code: 'AI-TRANSPORT-FAILED' } });
  view('practice');
  fireEvent.click(screen.getByRole('button', { name: translations.en.startPractice }));
  await waitFor(() => expect(mocks.practice).toHaveBeenCalledTimes(1));
  expect(mocks.practice.mock.calls[0][0]).toEqual({ concept: 'Addition', numQuestions: 5, language: 'en' });
});

it('exposes a mistake even when quiz feedback and Dashboard insights are unavailable', async () => {
  const missed = { ...history, analysis: undefined, quizResults: [{ ...history.quizResults[0], isCorrect: false, userAnswer: '3' }] };
  mocks.validate.mockResolvedValueOnce({ ok: true, data: { isValid: true } });
  mocks.practice.mockResolvedValueOnce({ ok: false, error: { code: 'AI-TRANSPORT-FAILED' } });
  render(<PlaygroundView t={translations.en} lang="en" history={[missed]} weakPoints={[]} totalAttempts={1}
    totalErrors={1} initialConfig={{ tab: 'practice' }} onAskGuru={() => {}} />);
  expect(screen.getByRole('button', { name: 'Addition' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: translations.en.startPractice }));
  await waitFor(() => expect(mocks.practice).toHaveBeenCalledTimes(1));
  expect(mocks.practice.mock.calls[0][0].mistakeContext).toEqual([{ question: '2+2?', userAnswer: '3', correct: '4' }]);
});
it('flips a flashcard with Enter and Space, hiding the inactive face from assistive technology', async () => {
  mocks.validate.mockResolvedValue({ ok: true, data: { isValid: true } });
  mocks.flashcards.mockResolvedValue({ ok: true, data: { cards: [{ front: '2+2', back: '4' }] } });
  mocks.write.mockResolvedValue({ id: 'saved' });
  view('flashcards');
  fireEvent.click(screen.getByRole('button', { name: translations.en.startLearning }));
  const card = await screen.findByRole('button', { name: uiMessage('en', 'playgroundview.tap_to_reveal') });
  await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(1));
  expect(mocks.write.mock.calls[0][1]).toBe('flashcards');
  expect(mocks.write.mock.calls[0][3]).not.toHaveProperty('createdAt');
  const keyboard = userEvent.setup();
  card.focus();
  await keyboard.keyboard('{Enter}');
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('2+2').closest('[aria-hidden]')?.getAttribute('aria-hidden')).toBe('true');
  await keyboard.keyboard(' ');
  expect(card.getAttribute('aria-pressed')).toBe('false');
  await keyboard.tab();
  expect(document.activeElement).not.toBe(card);
  await keyboard.tab({ shift: true });
  expect(document.activeElement).toBe(card);
});
function view(tab: 'flashcards' | 'practice') {
  return render(<PlaygroundView t={translations.en} lang="en" weakPoints={weakPoints} totalAttempts={1} totalErrors={1} initialConfig={{ tab, concept: 'Addition' }} onAskGuru={() => {}} />);
}
for (const tab of ['flashcards', 'practice'] as const) {
  it(tab + ' keeps the selected topic and count fixed until validation settles', async () => {
    let resolve!: (value: unknown) => void;
    mocks.validate.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const other = { ...weakPoints[0], topic: 'Geometry', topicId: 'geometry' };
    render(<PlaygroundView t={translations.en} lang="en" weakPoints={[...weakPoints, other]} totalAttempts={1} totalErrors={1} initialConfig={{ tab, concept: 'Addition' }} onAskGuru={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: tab === 'practice' ? translations.en.startPractice : translations.en.startLearning }));
    const topic = screen.getByRole('button', { name: /Geometry/i });
    expect(topic.hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('spinbutton').hasAttribute('disabled')).toBe(true);
    await act(async () => resolve({ ok: false, error: { code: 'AI-TRANSPORT-FAILED' } }));
    expect(topic.hasAttribute('disabled')).toBe(false);
  });
  it(`${tab} unlocks validation after a recoverable failure`, async () => {
    mocks.validate.mockResolvedValue({ ok: false, error: { code: 'AI-TRANSPORT-FAILED' } });
    view(tab);
    const start = screen.getByRole('button', { name: tab === 'practice' ? translations.en.startPractice : translations.en.startLearning });
    fireEvent.click(start);
    await waitFor(() => expect(start.hasAttribute('disabled')).toBe(false));
    fireEvent.click(start);
    await waitFor(() => expect(mocks.validate).toHaveBeenCalledTimes(2));
  });
}
it('does not persist a flashcard response after its account subtree unmounts', async () => {
  mocks.validate.mockResolvedValue({ ok: true, data: { isValid: true } });
  let resolve!: (value: unknown) => void;
  mocks.flashcards.mockImplementation(() => new Promise(done => { resolve = done; }));
  const rendered = view('flashcards');
  fireEvent.click(screen.getByRole('button', { name: translations.en.startLearning }));
  await waitFor(() => expect(mocks.flashcards).toHaveBeenCalledTimes(1));
  rendered.unmount();
  await act(async () => { resolve({ ok: true, data: { cards: [{ front: '2+2', back: '4' }] } }); });
  expect(mocks.write).not.toHaveBeenCalled();
});

it.each(['en', 'vi'] as const)('rejects text and grades numeric practice locally in %s', async lang => {
  mocks.validate.mockResolvedValue({ ok: true, data: { isValid: true } });
  mocks.practice.mockResolvedValue({ ok: true, data: { questions: [{ question: '2.5 - 4?', correct: '-1.5', explanation: 'Subtract.', type: 'Short Answer' }] } });
  mocks.write.mockResolvedValue(undefined);
  render(<PlaygroundView t={translations[lang]} lang={lang} weakPoints={weakPoints} totalAttempts={1} totalErrors={1} initialConfig={{ tab: 'practice' }} onAskGuru={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: translations[lang].startPractice }));
  const input = await screen.findByPlaceholderText(translations[lang].typeYourAnswer) as HTMLInputElement;
  expect(input.maxLength).toBe(4);
  const submit = screen.getByRole('button', { name: translations[lang].submitAnswer });
  for (const value of ['2'.repeat(2001), 'NaN', 'four', '-1.5 kg', '-3/2', '1e3']) {
    fireEvent.change(input, { target: { value } });
    expect(input.value).toBe('');
    expect(submit.hasAttribute('disabled')).toBe(true);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.disabled).toBe(false);
  }
  for (const value of ['-', '-1', '-1,', '-1,5']) fireEvent.change(input, { target: { value } });
  fireEvent.click(submit);
  fireEvent.click(await screen.findByRole('button', { name: /finish|results|hoàn|kết/i }));
  await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(1));
  expect(mocks.write.mock.calls[0][3].userAnswers[0]).toMatchObject({ isCorrect: true, userAnswer: '-1,5' });
  expect(mocks.write.mock.calls[0][3]).not.toHaveProperty('createdAt');
  expect(mocks.grade).not.toHaveBeenCalled();
});
