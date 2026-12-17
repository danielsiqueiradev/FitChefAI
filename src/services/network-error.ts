/** Detecta falha de transporte (sem resposta do servidor), em web e nativo. */
export function isNetworkError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const o = e as { name?: unknown; message?: unknown };
  const name = typeof o.name === 'string' ? o.name : '';
  const message = typeof o.message === 'string' ? o.message : '';
  if (name === 'TypeError' || name === 'FunctionsFetchError' || name === 'AuthRetryableFetchError') return true;
  return /failed to fetch|network request failed|networkerror|network error|load failed|fetch failed|timed? ?out|ECONNREFUSED|ENOTFOUND/i.test(
    message,
  );
}
