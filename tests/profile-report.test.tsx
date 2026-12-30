import { act, cleanup, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import ProfileReport from '@/components/profile-report';
import { ProfilePrintReport } from '@/components/profile-print-report';
import { useProfileReport } from '@/hooks/use-profile-report';
import { calculateDashboardStats } from '@/lib/stats-utils';
import { writeRoadmapChecks } from '@/lib/roadmap-storage';
import { translations } from '@/lib/translations';
import { assessed, history } from './fixtures/quiz';

const mocks = vi.hoisted(() => ({ items: [] as unknown[], loading: false, error: null as Error | null }));
vi.mock('@/hooks/use-history', () => ({ useHistory: (mode: string) => ({
  items: mode === 'immediate' ? mocks.items : [], loading: mocks.loading, error: mocks.error,
}) }));
afterEach(() => { cleanup(); localStorage.clear(); mocks.loading = false; mocks.error = null; });
it('prints every topic directly under body, with completed tasks matched by stable IDs', () => {
  const stats = calculateDashboardStats([history], translations.vi, 'vi')!;
  const group = stats.processedGroupedInsights[0];
  const view = render(<div style={{ height: 100, overflow: 'hidden' }} role="dialog">
    <ProfilePrintReport stats={stats} roadmapStatus={{ [group.topicId]: { [group.recommendations[0].id]: true } }} name="Learner" issued="19/09/2026" t={translations.vi} lang="vi" />
  </div>);
  const report = screen.getByRole('article', { hidden: true });
  expect(report.parentElement).toBe(document.body);
  expect(within(report).getByText('Luyện tập')).toBeTruthy();
  const heading = within(report).getByRole('heading', { name: translations.vi.completedTasks, hidden: true });
  expect(heading.nextElementSibling?.textContent).toContain('Luyện tập');
  expect(within(report).getAllByRole('table', { hidden: true })).toHaveLength(2);
  view.unmount();
  expect(document.querySelector('.profile-print-report')).toBeNull();
});
it('prints both alert levels in text and places the evidence note below the table', () => {
  const stats = calculateDashboardStats([{ ...history, analysis: assessed }], translations.vi, 'vi')!;
  render(<ProfilePrintReport stats={stats} roadmapStatus={{}} name="Learner" issued="Test" t={translations.vi} lang="vi" />);
  const report = screen.getByRole('article', { hidden: true });
  expect(within(report).getByText('34,0 · Thấp').tagName).toBe('STRONG');
  expect(within(report).getByText('60,0 · Cảnh báo').tagName).toBe('STRONG');
  expect(within(report).getByRole('note', { hidden: true }).previousElementSibling?.tagName).toBe('TABLE');
});

it('resets report selection on account changes and reads completion for a selected subset', () => {
  mocks.items = [{ ...history, id: 'first' }, { ...history, id: 'second', date: Date.parse('2026-09-04') }, history];
  const group = calculateDashboardStats([history], translations.en, 'en')!.processedGroupedInsights[0];
  writeRoadmapChecks('one', { [group.topicId]: { [group.recommendations[0].id]: true } });
  const { result, rerender } = renderHook(({ uid, lang }: { uid: string; lang: 'en' | 'vi' }) => useProfileReport({ uid }, translations[lang], lang), { initialProps: { uid: 'one', lang: 'en' } });
  expect(result.current.filteredReportHistory).toEqual([]);
  act(() => result.current.openSelection());
  expect(result.current.filteredReportHistory).toHaveLength(2);
  act(() => result.current.setSelectedSessionIds(['second']));
  act(() => { expect(result.current.generateReport()).toBe(true); });
  expect(result.current.reportStats?.totalAttempts).toBe(1);
  expect(result.current.historyPage.items).toEqual([]);
  expect(result.current.availableCount).toBe(1);
  expect(result.current.missingCount).toBe(0);
  rerender({ uid: 'one', lang: 'vi' });
  expect(result.current.roadmapStatus[group.topicId][result.current.reportStats!.processedGroupedInsights[0].recommendations[0].id]).toBe(true);
  rerender({ uid: 'two', lang: 'vi' });
  expect(result.current.selectedSessionIds).toEqual([]);
  expect(result.current.isReportViewOpen).toBe(false);
  expect(result.current.roadmapStatus).toEqual({});
  expect(result.current.reportStats).toBeNull();
  expect(result.current.filteredReportHistory).toEqual([]);
});

it('counts available selections, preserves the generated report across live updates and starts a fresh selection on reopen', () => {
  const first = { ...history, id: 'first' };
  const older = { ...history, id: 'older' };
  mocks.items = [first, older];
  const { result, rerender } = renderHook(() => useProfileReport({ uid: 'owner' }, translations.en, 'en'));
  act(() => result.current.openSelection());
  act(() => result.current.setSelectedSessionIds(['first', 'older']));
  expect(result.current.selectedCount).toBe(2);
  mocks.items = [older];
  rerender();
  expect(result.current).toMatchObject({ selectedCount: 2, availableCount: 1, missingCount: 1 });
  expect(result.current.generateReport()).toBe(false);
  mocks.items = [older, first];
  rerender();
  expect(result.current.missingCount).toBe(0);
  mocks.items = [older];
  rerender();
  act(() => result.current.keepAvailable());
  expect(result.current.selectedSessionIds).toEqual(['older']);
  mocks.loading = true;
  rerender();
  expect(result.current.generateReport()).toBe(false);
  mocks.loading = false;
  mocks.error = new Error('History unavailable');
  rerender();
  expect(result.current.generateReport()).toBe(false);
  mocks.error = null;
  rerender();
  act(() => { expect(result.current.generateReport()).toBe(true); });
  mocks.items = [];
  rerender();
  expect(result.current.reportStats?.totalAttempts).toBe(1);
  act(() => result.current.closeReport());
  mocks.items = [first, older];
  act(() => result.current.openSelection());
  expect(result.current.historyPage.items).toHaveLength(2);
  expect(result.current.selectedCount).toBe(0);
  expect(result.current.generateReport()).toBe(false);
});

it.each(['vi', 'en'] as const)('prints the distinction between saved attempts and missing feedback in %s', lang => {
  const t = translations[lang];
  const stats = calculateDashboardStats([{ ...history, analysis: undefined }], t, lang)!;
  render(<ProfilePrintReport stats={stats} roadmapStatus={{}} name="Learner" issued="Test" t={t} lang={lang} />);
  expect(screen.queryByText(t.noHistory)).toBeNull();
  expect(screen.getByRole('article', { hidden: true }).textContent).toContain(`${t.totalAttempts}: 1 · ${t.totalErrors}: ${stats.totalErrors}`);
  expect(screen.getByText(lang === 'vi' ? /Chưa có nhận xét AI/ : /No AI comments/)).toBeTruthy();
});

it.each(['vi', 'en'] as const)('counts all attempts but keeps only existing feedback in a mixed %s selection', lang => {
  const t = translations[lang];
  const single = calculateDashboardStats([history], t, lang)!;
  const mixed = calculateDashboardStats([history, { ...history, id: 'without-feedback', analysis: undefined }], t, lang)!;
  expect(mixed.totalAttempts).toBe(2);
  expect(mixed.totalErrors).toBe(single.totalErrors * 2);
  expect(mixed.processedGroupedInsights[0].recommendations).toEqual(single.processedGroupedInsights[0].recommendations);
  render(<ProfilePrintReport stats={mixed} roadmapStatus={{}} name="Learner" issued="Test" t={t} lang={lang} />);
  const report = screen.getByRole('article', { hidden: true });
  expect(report.textContent).toContain(`${t.totalAttempts}: 2 · ${t.totalErrors}: ${mixed.totalErrors}`);
  expect(report.textContent).not.toContain(lang === 'vi' ? 'Chưa có nhận xét AI' : 'No AI comments');
});

it('sorts by the selected language and ignores surrounding search whitespace', () => {
  mocks.items = ['Đen', 'Duy'].map(topicVi => ({ ...history, id: topicVi, config: { ...history.config, topicVi } }));
  const { result } = renderHook(() => useProfileReport({ uid: 'owner' }, translations.vi, 'vi'));
  act(() => { result.current.openSelection(); result.current.setReportSortOrder('alphabetical'); });
  expect(result.current.filteredReportHistory.map(row => row.id)).toEqual(['Duy', 'Đen']);
  act(() => result.current.setReportSearchQuery('  ĐEN '));
  expect(result.current.filteredReportHistory.map(row => row.id)).toEqual(['Đen']);
});

it.each(['vi', 'en'] as const)('previews selected attempts without feedback in %s', async lang => {
  mocks.items = [{ ...history, id: 'saved', analysis: undefined }];
  const t = translations[lang];
  render(<ProfileReport request={1} user={{ uid: 'owner', displayName: 'Learner' }} lang={lang}
    reportTrigger={{ current: document.createElement('button') }} />);
  const selector = within(await screen.findByRole('dialog'));
  expect(selector.getByRole('textbox', { name: t.searchSessions })).toBeTruthy();
  expect(selector.getByRole('combobox', { name: t.sortBy })).toBeTruthy();
  await act(async () => selector.getByRole('checkbox').click());
  await act(async () => selector.getByRole('button', { name: t.generateReport }).click());
  const preview = await screen.findByRole('dialog');
  expect(preview.textContent).toContain(`${t.totalAttempts}: 1 · ${t.totalErrors}:`);
  expect(preview.textContent).toContain(lang === 'vi' ? 'Chưa có nhận xét AI' : 'No AI comments');
  expect(preview.textContent).not.toContain(t.noHistory);
});

it('opens the deferred selector under Strict Mode and reopens only on a new request', async () => {
  mocks.items = [];
  const trigger = { current: document.createElement('button') };
  const report = (request: number) => <StrictMode>
    <ProfileReport request={request} user={{ uid: 'owner', displayName: 'Test' }} lang="en" reportTrigger={trigger} />
  </StrictMode>;
  const view = render(report(1));
  const dialog = await screen.findByRole('dialog');
  await act(async () => { within(dialog).getByRole('button', { name: translations.en.cancel }).click(); });
  view.rerender(report(1));
  expect(screen.queryByRole('dialog')).toBeNull();
  view.rerender(report(2));
  expect(await screen.findByRole('dialog')).toBeTruthy();
});
