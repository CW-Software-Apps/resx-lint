// Calls to the local server (Web/WebStartup.cs and Web/EditorEndpoints.cs).
// Every failure becomes an Error whose message can be shown to the user.

/** @param {object|FormData} [body] sent as JSON (or as a form) with POST; without it the request is a GET. */
export async function api(path, body, { signal, method } = {}) {
  const isForm = body instanceof FormData;
  let res;
  try {
    res = await fetch('/api' + path, {
      signal,
      method: method ?? (body ? 'POST' : 'GET'),
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: isForm ? body : body && JSON.stringify(body),
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('resx-lint is not answering. Check that it is still running in the terminal.');
  }
  if (res.ok) return res.headers.get('content-type')?.includes('json') ? res.json() : res.blob();
  const details = await res.json().catch(() => null);
  throw new Error(details?.error ?? details?.title ?? `The server answered with error ${res.status}.`);
}

/** "?a=1&b=2", with every value escaped. */
export const query = params => '?' + new URLSearchParams(params);
