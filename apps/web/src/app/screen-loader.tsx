import { useEffect, useState, type ReactElement } from 'react';

const RETRY_DELAY_MS = 800;
const RELOAD_QUIET_MS = 60_000;
const RELOAD_MARK_KEY = 'screen-load-reloaded-at';
const PREFETCH_START_MS = 3_000;
const PREFETCH_RETRY_MS = 30_000;
const PREFETCH_ROUNDS = 5;

type ScreenImport = () => Promise<unknown>;

export class ScreenLoadError extends Error {
  constructor(cause: unknown) {
    super('화면 코드를 불러오지 못했습니다', { cause });
    this.name = 'ScreenLoadError';
  }
}

const screenImports = new Set<ScreenImport>();

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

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

const reloadPage = (): Promise<never> => {
  window.location.reload();

  return new Promise<never>(() => undefined);
};

export const importAgain = async <Module,>(load: () => Promise<Module>): Promise<Module> => {
  try {
    return await load();
  } catch {
    await wait(RETRY_DELAY_MS);
  }

  try {
    return await load();
  } catch (cause) {
    if (!hasReloadedLately() && (await isServerReachable()) && markReloaded()) return reloadPage();

    throw new ScreenLoadError(cause);
  }
};

interface LateScreenProps<Module> {
  load: () => Promise<Module>;
  render: (loaded: Module) => ReactElement;
}

type LateScreenState<Module> =
  | { status: 'loading' }
  | { status: 'ready'; loaded: Module }
  | { status: 'failed'; error: unknown };

const LateScreen = <Module,>({ load, render }: LateScreenProps<Module>) => {
  const [state, setState] = useState<LateScreenState<Module>>({ status: 'loading' });

  useEffect(() => {
    let isMounted = true;

    importAgain(load).then(
      (loaded) => {
        if (isMounted) setState({ status: 'ready', loaded });
      },
      (error: unknown) => {
        if (isMounted) setState({ status: 'failed', error });
      },
    );

    return () => {
      isMounted = false;
    };
  }, [load]);

  if (state.status === 'failed') throw state.error;

  return state.status === 'ready' ? render(state.loaded) : null;
};

export const screen = <Module,>(
  load: () => Promise<Module>,
  render: (loaded: Module) => ReactElement,
): (() => Promise<{ element: ReactElement }>) => {
  screenImports.add(load);

  return async () => {
    try {
      return { element: render(await load()) };
    } catch {
      return { element: <LateScreen load={load} render={render} /> };
    }
  };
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
