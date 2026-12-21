/** Cover token refresh, headers and body, even when a dependency ignores abort. */
export async function authenticatedRequest(controller: AbortController, token: () => Promise<string>,
  url: string, body: unknown, method = 'POST') {
  const { signal } = controller;
  if (signal.aborted) throw new Error('Request stopped');
  let rejectAbort!: (error: Error) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const stop = () => rejectAbort(new Error('Request stopped'));
  signal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const bearer = await Promise.race([token(), aborted]);
    if (signal.aborted) throw new Error('Request stopped');
    const response = await Promise.race([fetch(url, {
      method, headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body), signal,
    }), aborted]);
    const payload: unknown = await Promise.race([response.json().catch(() => null), aborted]);
    return { response, payload };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
