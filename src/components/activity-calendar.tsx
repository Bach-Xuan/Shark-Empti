
"use client";
import { uiMessage } from '@/lib/i18n';

import { Button } from '@/components/ui/button';
import {
Dialog,
DialogContent,
DialogHeader,
DialogTitle,
DialogTrigger
} from '@/components/ui/dialog';
import { useUserActivity } from '@/firebase/firestore/use-user-activity';
import {
getDaysInMonth,
groupActivityByMonth
} from '@/lib/activity-utils';
import { TranslationSet } from '@/lib/translations';
import { cn } from '@/lib/utils';
import {
Calendar as CalendarIcon,
Info,
Sparkles
} from 'lucide-react';
import React,{ useMemo,useState } from 'react';

interface ActivityCalendarProps {
  t: TranslationSet;
  lang: string;
  isSticky?: boolean;
}

export default function ActivityCalendar({ t, lang, isSticky }: ActivityCalendarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { activity, trackToday } = useUserActivity();

  // Track today whenever the calendar is interaction-ready
  React.useEffect(() => {
    trackToday();
  }, [trackToday]);

  const activeMonths = useMemo(() => groupActivityByMonth(activity), [activity]);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          aria-label={uiMessage(lang, 'activitycalendar.activity_calendar')}
          variant="ghost"
          size="icon"
          className={cn(
            "rounded-xl hover:bg-muted transition-all btn-duo bg-card group border-2",
            isSticky
              ? "h-12 w-10 md:h-16 md:w-14 rounded-l-none rounded-r-[1.5rem] md:rounded-r-[2rem] border-l-0 shadow-[4px_4px_0_0_var(--duo-shadow)] hover:translate-x-1"
              : "h-9 w-9 md:h-11 md:w-11 rounded-xl md:rounded-2xl border-transparent hover:border-border"
          )}
        >
          <CalendarIcon className={cn(
            "text-primary group-hover:scale-110 transition-transform",
            isSticky ? "w-5 h-5 md:w-8 md:h-8" : "w-4 h-4 md:w-5 md:h-5"
          )} />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl w-[95vw] rounded-[2.5rem] border-[4px] border-border shadow-2xl p-6 md:p-10 animate-in fade-in zoom-in-95 duration-300">
        <DialogHeader className="mb-6">
          <DialogTitle className="text-2xl md:text-3xl font-headline font-black text-primary uppercase tracking-tight flex items-center gap-3">
            <CalendarIcon className="w-8 h-8" />
            {uiMessage(lang, "activitycalendar.activity_calendar")}
          </DialogTitle>
          <p className="text-xs font-black uppercase tracking-wide text-muted-foreground mt-1">
            {uiMessage(lang, "activitycalendar.track_your_learning_consistency")}
          </p>
        </DialogHeader>

        <CalendarGrid activeMonths={activeMonths} activity={activity} lang={lang} t={t} />

        <div className="mt-8 pt-6 border-t-2 border-border/50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex gap-1">
              <div className="w-3 h-3 rounded-sm bg-muted/40 border border-border/30" />
              <div className="w-3 h-3 rounded-sm bg-primary border border-primary/20" />
            </div>
            <span className="text-xs font-black uppercase tracking-wide text-muted-foreground">
              {t.activityLegend.toUpperCase()}
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Keep tracking active while Radix mounts the day cells only for the dialog.
function CalendarGrid({ activeMonths, activity, lang, t }: {
  activeMonths: ReturnType<typeof groupActivityByMonth>;
  activity: Record<string, boolean>;
  lang: string;
  t: TranslationSet;
}) {
  const [selected, setSelected] = useState('');
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
    day: 'numeric', month: 'long', year: 'numeric',
  }), [lang]);
  const getDayKey = (date: Date) => {
    return `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;
  };

  const months = useMemo(() => activeMonths.map(({ year, month }) => getDaysInMonth(year, month)), [activeMonths]);
  const first = months[0]?.[0];
  const current = months.flat().find(date => getDayKey(date) === selected) ?? first;
  const label = (date: Date) => {
    const status = activity[getDayKey(date)] ? t.visited : lang === 'vi' ? 'Không có hoạt động' : 'No activity';
    return dateFormatter.format(date) + ' — ' + status;
  };
  const move = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const cells = Array.from(event.currentTarget.closest('[data-calendar]')!.querySelectorAll<HTMLButtonElement>('button[data-day]'));
    const index = cells.indexOf(event.currentTarget);
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    let next = index + step;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = cells.length - 1;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      while (cells[next] && cells[next].dataset.day !== event.currentTarget.dataset.day) next += step;
    }
    cells[next]?.focus();
  };

  const monthNamesEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthNamesVi = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6", "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];
  const monthNames = lang === 'vi' ? monthNamesVi : monthNamesEn;

  return (
    <div data-calendar className="space-y-6 max-h-[55vh] overflow-y-auto pr-2 custom-scrollbar">
      {current && <p className="sticky top-0 z-10 bg-background py-2 text-sm font-bold">
        {activity[getDayKey(current)] && '✓ '}{label(current)}
      </p>}
      {activeMonths.length === 0 ? (
        <div className="text-center py-12 opacity-50">
          <Info className="w-12 h-12 mx-auto mb-4" />
          <p className="font-black uppercase tracking-widest text-sm">
            {uiMessage(lang, "activitycalendar.no_activity_data_yet")}
          </p>
        </div>
      ) : (
        activeMonths.map((mInfo, index) => {
          const days = months[index];
          const firstDayOfWeek = days[0].getDay();

          return (
            <div key={`${mInfo.year}-${mInfo.month}`} className="space-y-4">
              <h3 className="text-sm md:text-base font-black uppercase tracking-widest text-foreground flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                {monthNames[mInfo.month]} {mInfo.year}
              </h3>

              <ul aria-label={monthNames[mInfo.month] + ' ' + mInfo.year} className="grid grid-cols-7 gap-1.5 md:gap-2">
                {days.map((date, i) => {
                  const key = getDayKey(date);
                  const active = !!activity[key];
                  const name = label(date);
                  return <li key={key} style={i === 0 ? { gridColumnStart: firstDayOfWeek + 1 } : undefined}>
                    <button type="button" data-day={date.getDay()} tabIndex={date === current ? 0 : -1}
                      aria-label={name} title={name} onKeyDown={move}
                      onFocus={() => setSelected(key)} onClick={() => setSelected(key)}
                      className={cn(
                        "relative aspect-square w-full min-h-6 scroll-mt-20 rounded-md border-2 text-xs font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                        active ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 text-foreground border-border"
                      )}>
                      {date.getDate()}{active && <span aria-hidden="true" className="absolute right-0 top-0 text-[9px] leading-none">✓</span>}
                    </button>
                  </li>;
                })}
              </ul>
            </div>
          );
        })
      )}
    </div>
  );
}
