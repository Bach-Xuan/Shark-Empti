'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { copyTextToClipboard } from '@/lib/clipboard';

/** Keep only the latest acknowledgement, never the copied text. */
export function useCopyFeedback() {
  const [activeCopiedId, setActiveCopiedId] = useState<string | null>(null);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    request.current++;
    clearTimeout(timer.current);
  }, []);

  const copy = useCallback(async (id: string, text: string) => {
    const current = ++request.current;
    const success = await copyTextToClipboard(text);
    if (current !== request.current) return 'stale';
    if (!success) return 'failed';
    clearTimeout(timer.current);
    setActiveCopiedId(id);
    timer.current = setTimeout(() => setActiveCopiedId(null), 2000);
    return 'copied';
  }, []);

  return { activeCopiedId, copy };
}
