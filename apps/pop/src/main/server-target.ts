import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type ServerTargetSource = 'saved' | 'build';

export interface ServerTargetState {
  target: string;
  source: ServerTargetSource;
  buildTarget: string;
  editable: boolean;
}

export interface ServerTestResult {
  ok: boolean;
  status: number | null;
  elapsedMs: number;
  reason: string | null;
}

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
    return null;
  }
};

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

export const HEALTH_PATH = '/api/health';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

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
