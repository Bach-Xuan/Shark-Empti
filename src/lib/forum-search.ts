/** Match Vietnamese input even when the keyboard omits tone marks. */
export function forumSearchKey(value: string) {
  return value.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').trim().replace(/\s+/g, ' ');
}

type SearchablePost = Readonly<{ title: string; content: string; subject: string }>;

// Snapshot objects are replaced on edits. Eviction follows the lifetime of each loaded row.
const keys = new WeakMap<SearchablePost, { title: string; content?: string }>();

function titleKey(post: SearchablePost) {
  let cached = keys.get(post);
  if (!cached) {
    cached = { title: forumSearchKey(post.title) };
    keys.set(post, cached);
  }
  return cached;
}

// Spread indexing over short tasks when search is focused on a multi-page list.
export function prepareForumSearch(posts: SearchablePost[], subject: string) {
  let next = 0;
  function prepare() {
    const stop = performance.now() + 4;
    while (next < posts.length && performance.now() < stop) {
      const post = posts[next++];
      if (subject === 'all' || post.subject === subject) titleKey(post).content ??= forumSearchKey(post.content);
    }
    if (next < posts.length) timer = window.setTimeout(prepare, 0);
  }
  let timer = window.setTimeout(prepare, 0);
  return () => window.clearTimeout(timer);
}

export function filterForumPosts<T extends SearchablePost>(posts: T[], query: string, subject: string) {
  const term = forumSearchKey(query);
  if (!term && subject === 'all') return posts;
  return posts.filter(post => {
    if (subject !== 'all' && post.subject !== subject) return false;
    if (!term) return true;

    const cached = titleKey(post);
    if (cached.title.includes(term)) return true;
    cached.content ??= forumSearchKey(post.content);
    return cached.content.includes(term);
  });
}
