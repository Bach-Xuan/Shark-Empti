import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import DashboardView from '@/components/dashboard-view';
import { DashboardCharts } from '@/components/dashboard-charts';
import { learningNotices } from '@/lib/i18n/learning-notices';
import { uiMessage } from '@/lib/i18n';
import { translations } from '@/lib/translations';
import { readRoadmapChecks } from '@/lib/roadmap-storage';
import { calculateDashboardStats } from '@/lib/stats-utils';
import { history } from './fixtures/quiz';

vi.mock('@/firebase', () => ({ useUser: () => ({ user: { uid: 'learner' } }) }));
const mocks = vi.hoisted(() => ({ mobile: vi.fn(() => false), toast: vi.fn() }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: mocks.mobile }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/components/feature-help', () => ({ default: () => null }));
vi.mock('@/components/latex-toolbar', () => ({ LatexQuickToolbar: () => null }));
vi.mock('@/components/ui-text', () => ({ UiText: () => null }));
vi.mock('recharts', () => {
  const Empty = () => null;
  return Object.fromEntries(['Bar', 'BarChart', 'CartesianGrid', 'PolarAngleAxis', 'PolarGrid', 'PolarRadiusAxis', 'Radar', 'RadarChart', 'Tooltip', 'ResponsiveContainer', 'XAxis', 'YAxis'].map(name => [name, Empty]));
});
beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('skips unrelated chart renders but responds to language and data changes', () => {
  const stats = calculateDashboardStats([history], translations.en, 'en');
  const view = render(<DashboardCharts dashboardStats={stats} t={translations.en} lang="en" />);
  const initial = mocks.mobile.mock.calls.length;
  expect(initial).toBeGreaterThan(0);
  view.rerender(<DashboardCharts dashboardStats={stats} t={translations.en} lang="en" />);
  expect(mocks.mobile).toHaveBeenCalledTimes(initial);
  view.rerender(<DashboardCharts dashboardStats={stats} t={translations.vi} lang="vi" />);
  expect(screen.getByText(translations.vi.learningSkillsChart)).toBeTruthy();
  const translated = mocks.mobile.mock.calls.length;
  view.rerender(<DashboardCharts dashboardStats={null} t={translations.vi} lang="vi" />);
  expect(mocks.mobile.mock.calls.length).toBeGreaterThan(translated);
});
it.each(['vi', 'en'] as const)('reports a failed %s toggle without overwriting unreadable data', async lang => {
  const key = 'shark_roadmap_checks:v2:learner';
  localStorage.setItem(key, '{"invalid":"legacy"}');
  render(<DashboardView history={[history]} t={translations[lang]} lang={lang} personalNotes="" notesRevision={0} notesReady onNotesChange={async () => true} />);
  const card = screen.getByRole('checkbox', { name: lang === 'vi' ? 'Luyện tập' : 'Practice' });
  await userEvent.setup().click(card);
  expect(card.getAttribute('aria-checked')).toBe('false');
  expect(localStorage.getItem(key)).toBe('{"invalid":"legacy"}');
  expect(mocks.toast).toHaveBeenCalledWith({ variant: 'destructive', title: learningNotices[lang].roadmapSaveFailed });
});
it('keeps the same attempt expanded when a fresh snapshot prepends another result', async () => {
  const original = { ...history, id: 'first' };
  const latest = { ...history, id: 'second', date: history.date + 1, config: { ...history.config, topic: 'Geometry' } };
  const props = { personalNotes: '', notesRevision: 0, notesReady: true, onNotesChange: async () => true };
  const page = render(<DashboardView {...props} history={[original]} t={translations.en} lang="en" />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: translations.en.totalAttempts }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(dialog.getByRole('button', { name: /Addition/i }));
  page.rerender(<DashboardView {...props} history={[latest, { ...original }]} t={translations.en} lang="en" />);
  expect(dialog.getByRole('button', { name: /Addition/i }).getAttribute('aria-expanded')).toBe('true');
  expect(dialog.getByRole('button', { name: /Geometry/i }).getAttribute('aria-expanded')).toBe('false');
  page.rerender(<DashboardView {...props} history={[latest]} t={translations.en} lang="en" />);
  expect(dialog.queryByRole('button', { expanded: true })).toBeNull();
});

it('passes the original topic identity to Practice when Dashboard displays a translated label', async () => {
  const row = { ...history, config: { ...history.config, topicVi: 'Phép cộng' }, quizResults: [{ ...history.quizResults[0], isCorrect: false, userAnswer: '3' }] };
  const onFixWeakness = vi.fn();
  render(<DashboardView history={[row]} personalNotes="" notesRevision={0} notesReady onNotesChange={async () => true}
    t={translations.vi} lang="vi" onFixWeakness={onFixWeakness} />);
  await userEvent.setup().click(screen.getAllByRole('button', { name: translations.vi.fixMyWeakness })[0]);
  expect(onFixWeakness).toHaveBeenCalledWith('Phép cộng', 'practice', JSON.stringify(['math', 'none', 'Addition']));
});
it('opens objective priorities and practices an exact topic without AI feedback', async () => {
  const onFixWeakness = vi.fn();
  const row = { ...history, analysis: undefined, quizResults: [{ ...history.quizResults[0], userAnswer: '3', isCorrect: false }] };
  render(<DashboardView history={[row]} personalNotes="" notesRevision={0} notesReady onNotesChange={async () => true}
    onFixWeakness={onFixWeakness} t={translations.en} lang="en" />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: translations.en.expandView }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: translations.en.fixMyWeakness }));
  expect(onFixWeakness).toHaveBeenCalledWith('Addition', 'practice', JSON.stringify(['math', 'none', 'Addition']));
});

it('shares stable progress across dashboard, expanded roadmap, locale changes and remount', async () => {
  const props = { history: [history], personalNotes: '', notesRevision: 0, notesReady: true, onNotesChange: async () => true };
  const view = render(<DashboardView {...props} t={translations.en} lang="en" />);
  const user = userEvent.setup();
  const card = screen.getByRole('checkbox', { name: 'Practice' });
  await user.click(card);
  fireEvent.keyDown(card, { key: ' ', repeat: true });
  expect(card.getAttribute('aria-checked')).toBe('true');
  await user.click(screen.getByRole('button', { name: translations.en.expandView }));
  const dialog = screen.getByRole('dialog');
  const checkbox = within(dialog).getByRole('checkbox', { name: 'Practice' });
  expect(checkbox.getAttribute('aria-checked')).toBe('true');
  await user.click(checkbox);
  expect(checkbox.getAttribute('aria-checked')).toBe('false');
  await user.click(within(dialog).getByText('Practice'));
  expect(checkbox.getAttribute('aria-checked')).toBe('true');
  checkbox.focus();
  await user.keyboard('[Space]');
  expect(checkbox.getAttribute('aria-checked')).toBe('false');
  await user.keyboard('[Space]');
  view.rerender(<DashboardView {...props} t={translations.vi} lang="vi" />);
  expect(within(screen.getByRole('dialog')).getByRole('checkbox', { name: 'Luyện tập' }).getAttribute('aria-checked')).toBe('true');
  view.unmount();
  render(<DashboardView {...props} t={translations.vi} lang="vi" />);
  expect(screen.getByRole('checkbox', { name: 'Luyện tập' }).getAttribute('aria-checked')).toBe('true');
  const group = calculateDashboardStats([history], translations.en, 'en')!.processedGroupedInsights[0];
  expect(readRoadmapChecks('learner')[group.topicId][group.recommendations[0].id]).toBe(true);
});

it('pins the Dashboard edit base and retains the draft until a conflicting save is resolved', async () => {
  const save = vi.fn().mockResolvedValueOnce({ content: 'Quick Notes edit', revision: 2 }).mockResolvedValue(true);
  const props = { history: [history], notesReady: true, onNotesChange: save, t: translations.en, lang: 'en' as const };
  const view = render(<DashboardView {...props} personalNotes="Original" notesRevision={1} />);
  const editor = within(view.container.querySelector('#notes-section') as HTMLElement);
  const user = userEvent.setup();
  await user.click(editor.getByRole('button', { name: translations.en.edit }));
  const input = editor.getByRole('textbox') as HTMLTextAreaElement;
  await user.clear(input);
  await user.type(input, 'My edit');
  view.rerender(<DashboardView {...props} personalNotes="Quick Notes edit" notesRevision={2} />);
  await user.click(editor.getByRole('button', { name: translations.en.save }));
  expect(save).toHaveBeenCalledWith('My edit', { content: 'Original', revision: 1 });
  expect(input.value).toBe('My edit');
  await user.click(editor.getByRole('button', { name: 'Overwrite latest note' }));
  expect(save).toHaveBeenLastCalledWith('My edit', { content: 'Quick Notes edit', revision: 2 });
  expect(editor.queryByRole('textbox')).toBeNull();
});

it('only builds error details on demand and expands the loaded history in batches', async () => {
  const rows = Array.from({ length: 51 }, (_, i) => ({
    ...history, id: String(i), date: history.date - i,
    quizResults: [{ ...history.quizResults[0], question: 'Mistake ' + i, isCorrect: false, userAnswer: '3' }],
  }));
  const user = userEvent.setup();
  render(<DashboardView history={rows} t={translations.en} lang="en" personalNotes="" notesRevision={0} notesReady onNotesChange={async () => true} />);
  expect(screen.queryByText('Mistake 0')).toBeNull();
  await user.click(screen.getByRole('button', { name: translations.en.totalErrors }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Mistake 49')).toBeTruthy();
  expect(dialog.queryByText('Mistake 50')).toBeNull();
  await user.click(dialog.getByRole('button', { name: uiMessage('en', 'pagination.more') }));
  expect(dialog.getByText('Mistake 50')).toBeTruthy();
}, 15000);
