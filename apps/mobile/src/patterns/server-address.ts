import { readLocal, removeLocal, writeLocal } from './local-store';

const KEY = 'server-address';

const MOCK_BASE_URL = 'http://127.0.0.1:4010';

export const builtInServerAddress = (): string => {
  const configured: unknown = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' && configured !== '' ? configured : MOCK_BASE_URL;
};

const prefixOf = (base: string): string => {
  try {
    return new URL(base, 'http://placeholder').pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
};

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

export const normalizeServerAddress = (
  raw: string,
  builtIn: string = builtInServerAddress(),
): string | null => {
  const trimmed = raw.trim();
  if (trimmed === '' || /\s/.test(trimmed)) return null;

  const withScheme = SCHEME.test(trimmed) ? trimmed : `http://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.hostname === '' || url.search !== '' || url.hash !== '' || url.username !== '') {
    return null;
  }

  const typedAuthority = withScheme.replace(SCHEME, '').split('/')[0] ?? '';
  const typedHost = typedAuthority.replace(/:\d*$/, '').toLowerCase();
  if (typedHost !== url.hostname) return null;

  const path = url.pathname.replace(/\/+$/, '');

  return `${url.protocol}//${url.host}${path === '' ? prefixOf(builtIn) : path}`;
};

export const displayServerAddress = (
  base: string,
  builtIn: string = builtInServerAddress(),
): string => {
  try {
    const url = new URL(base);
    const sameShape =
      url.protocol === 'http:' && url.pathname.replace(/\/+$/, '') === prefixOf(builtIn);

    return sameShape ? url.host : base;
  } catch {
    return base;
  }
};

export const loadServerAddress = async (): Promise<string> => {
  const builtIn = builtInServerAddress();

  try {
    const saved = await readLocal(KEY);
    if (saved === null) return builtIn;

    return normalizeServerAddress(saved, builtIn) ?? builtIn;
  } catch {
    return builtIn;
  }
};

export const saveServerAddress = (base: string): Promise<void> => writeLocal(KEY, base);

export const forgetServerAddress = (): Promise<void> => removeLocal(KEY);

const CHECK_TIMEOUT_MS = 6_000;

export const checkServerAddress = async (
  base: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = CHECK_TIMEOUT_MS,
): Promise<boolean> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timedOut = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, timeoutMs);
  });

  const reached = fetchImpl(`${base}/health`, {
    mode: 'no-cors',
    cache: 'no-store',
    signal: controller.signal,
  }).then(
    () => true,
    () => false,
  );

  try {
    return await Promise.race([reached, timedOut]);
  } finally {
    clearTimeout(timer);
  }
};
