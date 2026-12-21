import type { Page } from '@playwright/test';

export function readProgress(page: Page, uid: string, kind: 'quiz-session' | 'quiz-progress' | 'flashcards' | 'practice') {
  return page.evaluate(({ uid, kind }) => {
    const prefix = 'shark:draft:v1:' + encodeURIComponent(uid) + ':';
    const raw = sessionStorage.getItem(prefix + kind);
    if (!raw) return null;
    const { data, part } = JSON.parse(raw);
    if (part) {
      const content = sessionStorage.getItem(prefix + 'content:' + part.slot + ':' + kind);
      if (content === null) throw new Error('Missing active draft content for ' + kind);
      data[part.field] = JSON.parse(content);
    }
    return data;
  }, { uid, kind });
}
