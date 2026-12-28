import createClient from 'openapi-fetch';

import type { ApiPaths } from './forward-contract';
import { createEtagStore, type EtagStore } from './etag-store';
import { DEFAULT_REQUEST_DEADLINES, withDeadline, type RequestDeadlines } from './request-deadline';

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: (request: Request) => Promise<Response>;
  credentials?: RequestCredentials;
  authToken?: () => string | null;
  deadlines?: Partial<RequestDeadlines>;
}

export interface ApiClient {
  client: ReturnType<typeof createClient<ApiPaths>>;
  etags: EtagStore;
  baseUrl: string;
}

const BODY_HASH_ETAG = /^(?:W\/)?"[\da-f]+-[\w+/]{27}"$/i;

const serializeQuery = (query: Record<string, unknown>): string => {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.map(String).join(','));
      continue;
    }

    params.set(key, String(value));
  }

  return params.toString();
};

const etagPath = (requestUrl: string, baseUrl: string): string => {
  const request = new URL(requestUrl);
  const base = new URL(baseUrl, request);
  const basePath = base.pathname.replace(/\/$/, '');

  if (
    request.origin === base.origin &&
    basePath !== '' &&
    (request.pathname === basePath || request.pathname.startsWith(`${basePath}/`))
  ) {
    return request.pathname.slice(basePath.length) || '/';
  }

  return request.pathname;
};

const noStoreFetch =
  (inner: ApiClientOptions['fetch']) =>
  (input: Request): Promise<Response> => {
    const request = new Request(input, { cache: 'no-store' });

    return inner === undefined ? fetch(request) : inner(request);
  };

export const createApiClient = (options: ApiClientOptions): ApiClient => {
  const etags = createEtagStore();
  const client = createClient<ApiPaths>({
    baseUrl: options.baseUrl,
    fetch: withDeadline(noStoreFetch(options.fetch), {
      ...DEFAULT_REQUEST_DEADLINES,
      ...options.deadlines,
    }),
    credentials: options.credentials,
    querySerializer: serializeQuery,
  });

  const authToken = options.authToken;

  if (authToken !== undefined) {
    client.use({
      onRequest({ request }) {
        const token = authToken();

        if (token !== null) {
          request.headers.set('Authorization', `Bearer ${token}`);
        }

        return request;
      },
    });
  }

  client.use({
    onResponse({ request, response }) {
      const etag = response.headers.get('ETag');
      if (!response.ok || etag === null) return response;

      const path = etagPath(request.url, options.baseUrl);
      if (!BODY_HASH_ETAG.test(etag)) etags.capture(path, etag);
      else if (request.method !== 'GET') etags.clear(path);
      return response;
    },
  });

  return { client, etags, baseUrl: options.baseUrl };
};
