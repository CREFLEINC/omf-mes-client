import type { ReactElement } from 'react';

const RETRY_DELAY_MS = 800;
const RELOAD_QUIET_MS = 60_000;
const RELOAD_MARK_KEY = 'screen-load-reloaded-at';
const PREFETCH_START_MS = 3_000;
const PREFETCH_RETRY_MS = 30_000;
const PREFETCH_ROUNDS = 5;

type ScreenImport = () => Promise<unknown>;

interface NavigationSource {
  state: { navigation: { location?: { pathname: string; search: string; hash: string } } };
}

export class ScreenLoadError extends Error {
  constructor(cause: unknown) {
    super('화면 코드를 불러오지 못했습니다', { cause });
    this.name = 'ScreenLoadError';
  }
}

const screenImports = new Set<ScreenImport>();

let navigationSource: NavigationSource | null = null;

export const followNavigationOf = (source: NavigationSource): void => {
  navigationSource = source;
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

const destinationHref = (): string => {
  const next = navigationSource?.state.navigation.location;

  return next === undefined ? window.location.href : `${next.pathname}${next.search}${next.hash}`;
};

const isServerReachable = async (): Promise<boolean> => {
  try {
    return (await fetch('/index.html', { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
};

const hasReloadedLately = (): boolean => {
  try {
    const mark = Number(window.sessionStorage.getItem(RELOAD_MARK_KEY));

    return Number.isFinite(mark) && mark > 0 && Date.now() - mark < RELOAD_QUIET_MS;
  } catch {
    return true;
  }
};

const markReloaded = (): boolean => {
  try {
    window.sessionStorage.setItem(RELOAD_MARK_KEY, String(Date.now()));

    return true;
  } catch {
    return false;
  }
};

const reloadAtDestination = (): Promise<never> => {
  window.location.assign(destinationHref());

  return new Promise<never>(() => undefined);
};

const importScreen = async <Module,>(load: () => Promise<Module>): Promise<Module> => {
  try {
    return await load();
  } catch {
    await wait(RETRY_DELAY_MS);
  }

  try {
    return await load();
  } catch (cause) {
    if (!hasReloadedLately() && (await isServerReachable()) && markReloaded()) {
      return reloadAtDestination();
    }

    throw new ScreenLoadError(cause);
  }
};

export const screen = <Module,>(
  load: () => Promise<Module>,
  render: (loaded: Module) => ReactElement,
): (() => Promise<{ element: ReactElement }>) => {
  screenImports.add(load);

  return async () => ({ element: render(await importScreen(load)) });
};

const whenIdle = (run: () => void): void => {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 2_000 });
  } else {
    window.setTimeout(run, 200);
  }
};

const prefetchRound = (pending: ScreenImport[], round: number): void => {
  const failed: ScreenImport[] = [];

  const next = (): void => {
    const load = pending.shift();

    if (load === undefined) {
      if (failed.length > 0 && round < PREFETCH_ROUNDS) {
        window.setTimeout(() => {
          prefetchRound(failed, round + 1);
        }, PREFETCH_RETRY_MS);
      }

      return;
    }

    void load()
      .catch(() => {
        failed.push(load);
      })
      .then(() => {
        whenIdle(next);
      });
  };

  whenIdle(next);
};

export const prefetchScreens = (): void => {
  window.setTimeout(() => {
    prefetchRound([...screenImports], 1);
  }, PREFETCH_START_MS);
};
