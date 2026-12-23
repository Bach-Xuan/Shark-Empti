'use client';

import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

// Restored attempts include time spent away. While mounted, wall-clock edits
// must not extend the attempt. Read the same clock again when submitting.
export function createQuizClock(startedAt = Date.now()) {
  const offset = Date.now() - startedAt;
  const baseline = performance.now();
  return { startedAt, elapsed: () => Math.max(0, Math.floor((offset + performance.now() - baseline) / 1000)) };
}

type Props = {
  clock: ReturnType<typeof createQuizClock>;
  limit: number | null;
  onExpire: () => void;
};

export function QuizClock({ clock, limit, onExpire }: Props) {
  const [elapsed, setElapsed] = useState(clock.elapsed);
  useEffect(() => {
    const tick = () => {
      const seconds = clock.elapsed();
      setElapsed(seconds);
      if (limit !== null && seconds >= limit) onExpire();
    };
    tick();
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [clock, limit, onExpire]);

  const seconds = limit === null ? elapsed : Math.max(0, limit - elapsed);
  const urgent = limit !== null && seconds < 30;
  return (
    <span role="timer" className={cn(
      "flex items-center gap-2 px-3 py-1.5 rounded-full border-2 transition-all",
      urgent ? "bg-red-500/10 border-red-500 text-red-500 animate-pulse" : "bg-muted/50 border-border/50 text-foreground shadow-xs"
    )}>
      <Clock className={cn("w-3.5 h-3.5 md:w-4 md:h-4", urgent ? "text-red-500" : "text-primary")} />
      <span className="text-xs md:text-sm font-black">{Math.floor(seconds / 60)}:{(seconds % 60).toString().padStart(2, '0')}</span>
    </span>
  );
}
