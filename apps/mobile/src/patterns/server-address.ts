import { readLocal, removeLocal, writeLocal } from './local-store';

/**
 * 서버 주소 - 단말에서 바꿀 수 있다.
 *
 * 전에는 빌드할 때 넣은 주소가 APK 에 굳어, 서버 IP 가 바뀌면 다시 빌드해 깔아야 했다. 이제
 * 빌드 주소는 처음 값일 뿐이고, 단말 설정에서 바꾼 주소가 있으면 그것을 쓴다. 바꾼 주소는
 * 앱을 다시 띄울 때 읽는다 - 요청 클라이언트 · 전송 대기 · 조회 캐시가 모두 한 주소를 보게 된다.
 */

const KEY = 'server-address';

/** 빌드 주소가 없을 때 - 이 저장소의 로컬 목 서버. 단말에서는 단말 자신이라 닿지 않는다. */
const MOCK_BASE_URL = 'http://127.0.0.1:4010';

/** 빌드할 때 넣은 주소(VITE_API_BASE_URL). 단말에서 바꾼 적이 없으면 이 주소로 간다. */
export const builtInServerAddress = (): string => {
  const configured: unknown = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' && configured !== '' ? configured : MOCK_BASE_URL;
};

/** 주소의 경로 접두(`/api`). 끝 빗금은 뗀다. 상대 주소(`/api`)도 받는다. */
const prefixOf = (base: string): string => {
  try {
    return new URL(base, 'http://placeholder').pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
};

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * 손으로 넣은 주소를 요청 기준 주소로 고친다. 읽을 수 없으면 null.
 *
 * - `192.168.1.75:3110` 처럼 IP:포트만 넣어도 된다 - 앞에 `http://` 를, 뒤에 빌드 주소의 경로
 *   접두(`/api`)를 붙인다. 작업자 손에 맡길 칸이라 줄일 수 있는 것은 줄인다.
 * - 경로를 넣으면 그 경로를 그대로 쓴다.
 * - ⚠ `192.168.1:3110` 같은 모자란 IP 는 받지 않는다. 주소 해석기는 이것을 `192.168.0.1` 로
 *   채워 읽어, 잘못 넣은 주소가 다른 기계를 가리키게 된다.
 */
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

  /* 넣은 그대로의 호스트와 해석된 호스트가 다르면 해석기가 채운 것이다. */
  const typedAuthority = withScheme.replace(SCHEME, '').split('/')[0] ?? '';
  const typedHost = typedAuthority.replace(/:\d*$/, '').toLowerCase();
  if (typedHost !== url.hostname) return null;

  const path = url.pathname.replace(/\/+$/, '');

  return `${url.protocol}//${url.host}${path === '' ? prefixOf(builtIn) : path}`;
};

/**
 * 화면에 보일 주소. 빌드 주소와 같은 꼴(http · 같은 경로 접두)이면 `IP:포트` 만 보인다 - 넣을
 * 때와 같은 모양이라 눈으로 맞춰 보기 쉽다. 다르면 다 보인다.
 */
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

/** 앱을 띄울 때 한 번 읽는다. 저장한 주소가 없거나 읽을 수 없으면 빌드 주소. */
export const loadServerAddress = async (): Promise<string> => {
  const builtIn = builtInServerAddress();

  try {
    const saved = await readLocal(KEY);
    if (saved === null) return builtIn;

    return normalizeServerAddress(saved, builtIn) ?? builtIn;
  } catch {
    /* 저장소를 못 읽어도 앱은 떠야 한다. 빌드 주소로 간다. */
    return builtIn;
  }
};

export const saveServerAddress = (base: string): Promise<void> => writeLocal(KEY, base);

/** 바꾼 주소를 지운다 - 다음에 띄울 때 빌드 주소로 간다. */
export const forgetServerAddress = (): Promise<void> => removeLocal(KEY);

/** 연결 확인을 기다리는 한도. 단말이 사설망에서 못 닿는 주소를 부르면 한참 멎는다. */
const CHECK_TIMEOUT_MS = 6_000;

/**
 * 그 주소의 서버에 닿는지 본다. 상태 확인 경로(`/health`)를 부르고, 응답이 오기만 하면 닿은
 * 것으로 본다.
 *
 * `no-cors` 로 부른다 - 응답을 읽을 일이 없고, 서버가 CORS 를 주지 않아도 닿았는지는 가릴 수
 * 있다. 한도를 따로 거는 것은 네이티브 요청(CapacitorHttp)이 중단 신호를 받지 않을 수 있어서다.
 */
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
