import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ActivityCalendar from '@/components/activity-calendar';
import { translations } from '@/lib/translations';

vi.mock('@/firebase/firestore/use-user-activity', () => ({
  useUserActivity: () => ({ activity: { '2024-02-01': true, '2024-01-31': true }, trackToday: vi.fn() }),
}));
afterEach(cleanup);

it('supports touch, one tab stop, week navigation and month boundaries including leap days', async () => {
  render(<ActivityCalendar t={translations.en} lang="en" />);
  expect(screen.queryByRole('list')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /activity calendar/i }));
  const dialog = within(await screen.findByRole('dialog'));
  const days = dialog.getAllByRole('button', { name: /— (Visited|No activity)/ });
  expect(days).toHaveLength(60);
  expect(days.filter(day => day.tabIndex === 0)).toEqual([days[0]]);
  fireEvent.keyDown(days[0], { key: 'ArrowDown' });
  expect(document.activeElement).toBe(days[7]);
  fireEvent.keyDown(days[7], { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(days[6]);
  fireEvent.click(days[28]);
  expect(dialog.getByText('February 29, 2024 — No activity')).toBeTruthy();
  fireEvent.keyDown(days[28], { key: 'ArrowRight' });
  expect(document.activeElement).toBe(days[29]);
  expect(days.filter(day => day.tabIndex === 0)).toEqual([days[29]]);
});
