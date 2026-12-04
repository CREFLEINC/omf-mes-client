/**
 * **서버 주소 설정**(POP 설정 탭 › 서버 연결 · 사용자 지시 2026-12-04).
 *
 * ⭐ 설치 파일을 구울 때 넣은 주소(`POP_API_TARGET`)는 **처음 값**이다. 설정 탭에서 바꾸면 그 주소를
 *    `userData/server-target.json` 에 남기고, 다음에 켤 때부터 셸 중계(`api-relay`)가 그 주소로 보낸다.
 * ⛔ 굽는 값이 비어 있는 설치본(중계 꺼짐 · 화면이 절대 주소를 부름)에서는 바꾸지 못한다 — 중계가 서 있지
 *    않으면 저장한 주소를 쓸 자리가 없다.
 * ⛔ 원점만 받는다(`http://호스트[:포트]`). 경로가 붙으면 요청이 `/api/api/...` 로 나간다 — 굽기 검사
 *    (`scripts/api-target.mjs`)와 같은 규칙이다.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type ServerTargetSource = 'saved' | 'build';

export interface ServerTargetState {
  /** 지금 중계가 보내는 원점. 중계가 꺼진 설치본이면 빈 글이다. */
  target: string;
  source: ServerTargetSource;
  /** 설치 파일에 들어 있는 원점 — 「되돌리기」의 목적지. */
  buildTarget: string;
  /** 바꿀 수 있는 설치본인가(중계가 서 있는가). */
  editable: boolean;
}

export interface ServerTestResult {
  ok: boolean;
  /** 서버가 답한 HTTP 상태. 닿지 못했으면 `null`. */
  status: number | null;
  elapsedMs: number;
  /** 사람이 읽을 사유(닿지 못함 · 시간 초과 · 상태 코드). 통과면 `null`. */
  reason: string | null;
}

/** 원점으로 다듬는다. 원점이 아니면 `null` — 저장하지 않는다. */
export const normalizeServerTarget = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (raw === '') return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username !== '' || url.password !== '') return null;
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return null;

  return url.origin;
};

/**
 * 저장한 주소를 읽는다. ⭐ **바꿀 때의 설치 파일 주소와 지금 설치 파일 주소가 같을 때만** 쓴다 — 새 주소로 구운
 * 설치 파일을 다시 깔면 그 주소가 이긴다(`userData` 는 다시 깔아도 남는다). 굽는 사람이 바꾼 주소를 옛 설정이
 * 조용히 덮으면 안 된다.
 */
export const readServerTarget = (path: string, buildTarget: string): string | null => {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as {
      target?: unknown;
      buildTarget?: unknown;
    };
    if (parsed.buildTarget !== buildTarget) return null;
    return normalizeServerTarget(parsed.target);
  } catch {
    /* 깨진 파일은 없는 것으로 본다 — 설치 파일 주소로 켜진다. */
    return null;
  }
};

/**
 * `null` 이면 지운다(설치 파일 주소로 되돌림). 바꿀 때의 설치 파일 주소를 함께 남긴다(`readServerTarget`).
 * 반쯤 쓴 파일이 남지 않게 임시 파일을 옮긴다.
 */
export const writeServerTarget = (
  path: string,
  target: string | null,
  buildTarget: string,
): void => {
  if (target === null) {
    if (existsSync(path)) writeFileSync(path, '{}');
    return;
  }
  const normalized = normalizeServerTarget(target);
  if (normalized === null) throw new Error(`서버 주소가 원점이 아니다: ${target}`);
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, JSON.stringify({ target: normalized, buildTarget }, null, 2));
  renameSync(temp, path);
};

export const serverTargetState = (buildTarget: string, saved: string | null): ServerTargetState => {
  const editable = buildTarget !== '';
  const useSaved = editable && saved !== null;

  return {
    target: useSaved ? saved : buildTarget,
    source: useSaved ? 'saved' : 'build',
    buildTarget,
    editable,
  };
};

/** 헬스 확인 경로 — 백엔드가 `/api/health` 로 답한다(nginx 를 거쳐도 같은 경로). */
export const HEALTH_PATH = '/api/health';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** 그 원점에 실제로 닿는지 본다. 5초 안에 2xx 가 와야 통과다. */
export const testServerTarget = async (
  fetcher: Fetch,
  value: unknown,
  timeoutMs = 5_000,
  now: () => number = Date.now,
): Promise<ServerTestResult> => {
  const target = normalizeServerTarget(value);
  const started = now();
  if (target === null)
    return { ok: false, status: null, elapsedMs: 0, reason: '주소 형식이 아닙니다.' };

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetcher(`${target}${HEALTH_PATH}`, { signal: controller.signal });
    const elapsedMs = now() - started;

    return response.ok
      ? { ok: true, status: response.status, elapsedMs, reason: null }
      : {
          ok: false,
          status: response.status,
          elapsedMs,
          reason: `HTTP ${String(response.status)}`,
        };
  } catch (cause) {
    const elapsedMs = now() - started;
    const reason = controller.signal.aborted
      ? '응답이 없습니다(5초).'
      : cause instanceof Error
        ? cause.message
        : String(cause);

    return { ok: false, status: null, elapsedMs, reason };
  } finally {
    clearTimeout(timer);
  }
};
