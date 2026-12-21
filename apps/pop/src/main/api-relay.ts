export const API_PREFIX = '/api/';

export const DROPPED_HEADERS = new Set([
  'origin',
  'referer',
  'host',
  'connection',
  'content-length',
]);

export const shouldRelay = (pathname: string, target: string): boolean =>
  target !== '' && pathname.startsWith(API_PREFIX);

export const normalizeTarget = (value: string | undefined): string =>
  (value ?? '').replace(/\/+$/, '');

export const relayHeaders = (source: Headers): Headers => {
  const headers = new Headers();

  source.forEach((value, key) => {
    if (!DROPPED_HEADERS.has(key.toLowerCase())) headers.set(key, value);
  });

  return headers;
};

const BODYLESS_STATUS = new Set([101, 103, 204, 205, 304]);

export const withNoStore = (response: Response): Response => {
  const headers = new Headers(response.headers);

  headers.set('Cache-Control', 'no-store');

  return new Response(BODYLESS_STATUS.has(response.status) ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

export const relayToApi = async (
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>,
  target: string,
  request: Request,
  pathname: string,
  search: string,
): Promise<Response> => {
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  const relayed = await fetchImpl(`${target}${pathname}${search}`, {
    method: request.method,
    headers: relayHeaders(request.headers),
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: 'manual',
    cache: 'no-store',
  });

  return withNoStore(relayed);
};
