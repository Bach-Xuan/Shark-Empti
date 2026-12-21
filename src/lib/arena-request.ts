/** Cover token refresh, headers and body, even when a dependency ignores abort. */
export async function arenaRequest(controller: AbortController, token: () => Promise<string>,
  url: string, body: unknown) {
  const { signal } = controller;
  if (signal.aborted) throw new Error('Arena request stopped');
  let rejectAbort!: (error: Error) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const stop = () => rejectAbort(new Error('Arena request stopped'));
  signal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const bearer = await Promise.race([token(), aborted]);
    if (signal.aborted) throw new Error('Arena request stopped');
    const response = await Promise.race([fetch(url, {
      method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal,
    }), aborted]);
    const payload: unknown = await Promise.race([response.json().catch(() => null), aborted]);
    return { response, payload };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
