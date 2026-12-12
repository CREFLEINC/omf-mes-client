
interface PopCacheBridge {
  cache: {
    get: (key: string) => Promise<string | undefined>;
    put: (key: string, value: string, fetchedAt: string) => Promise<void>;
  };
}

export interface HoldReason {
  code: string;
  name: string;
}

export const HOLD_REASON_CACHE_KEY = 'hold-reasons';

const isBridge = (value: unknown): value is PopCacheBridge => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as { cache?: { get?: unknown; put?: unknown } };

  return typeof candidate.cache?.get === 'function' && typeof candidate.cache?.put === 'function';
};

const bridge = (): PopCacheBridge | null => {
  const pop = (globalThis as { pop?: unknown }).pop;

  return isBridge(pop) ? pop : null;
};

const isReason = (value: unknown): value is HoldReason => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as { code?: unknown; name?: unknown };

  return typeof candidate.code === 'string' && typeof candidate.name === 'string';
};

export const readHoldReasons = async (): Promise<HoldReason[] | null> => {
  const pop = bridge();

  if (pop === null) return null;

  try {
    const raw = await pop.cache.get(HOLD_REASON_CACHE_KEY);

    if (raw === undefined) return null;

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) && parsed.every(isReason) ? parsed : null;
  } catch {
    return null;
  }
};

export const writeHoldReasons = async (
  reasons: readonly HoldReason[],
  fetchedAt: string,
): Promise<void> => {
  const pop = bridge();

  if (pop === null) return;

  try {
    await pop.cache.put(HOLD_REASON_CACHE_KEY, JSON.stringify(reasons), fetchedAt);
  } catch {
  }
};
