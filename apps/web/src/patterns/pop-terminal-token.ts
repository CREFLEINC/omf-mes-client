interface PopTokenBridge {
  deviceToken: {
    get: () => Promise<string | undefined>;
    set: (value: string) => Promise<void>;
  };
}

const isBridge = (value: unknown): value is PopTokenBridge => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as { deviceToken?: { get?: unknown; set?: unknown } };

  return (
    typeof candidate.deviceToken?.get === 'function' &&
    typeof candidate.deviceToken?.set === 'function'
  );
};

const bridge = (): PopTokenBridge | null => {
  const pop = (globalThis as { pop?: unknown }).pop;

  return isBridge(pop) ? pop : null;
};

let cached: string | null = null;

export const readTerminalToken = async (): Promise<string | null> => {
  const pop = bridge();

  if (pop === null) {
    cached = null;

    return null;
  }

  try {
    const token = await pop.deviceToken.get();

    cached = token === undefined || token === '' ? null : token;
  } catch {
    cached = null;
  }

  return cached;
};

let candidate: string | null = null;

export const setCandidateTerminalToken = (value: string | null): void => {
  candidate = value === '' ? null : value;
};

export const currentTerminalToken = (): string | null => candidate ?? cached;

export const storedTerminalToken = (): string | null => cached;

export const writeTerminalToken = async (
  value: string,
  options: { allowMemoryOnly?: boolean } = {},
): Promise<boolean> => {
  const pop = bridge();

  if (pop === null) {
    if (options.allowMemoryOnly === true) {
      cached = value;

      return true;
    }

    return false;
  }

  try {
    await pop.deviceToken.set(value);
  } catch {
    return false;
  }

  cached = value;

  return true;
};

export const discardStoredTerminalToken = async (): Promise<void> => {
  const pop = bridge();

  if (pop !== null) {
    try {
      await pop.deviceToken.set('');
    } catch {}
  }

  cached = null;
  candidate = null;
};

export const forgetTerminalToken = (): void => {
  cached = null;
  candidate = null;
};
