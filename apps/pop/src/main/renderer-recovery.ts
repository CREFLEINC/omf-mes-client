export const RELOAD_DELAYS_MS: readonly number[] = [1_000, 1_000, 5_000, 30_000];
export const CALM_AFTER_MS = 60_000;
export const HANG_GRACE_MS = 10_000;

const ERR_ABORTED = -3;
const CLEAN_EXIT = 'clean-exit';

export interface RecoveryHost {
  reload: () => void;
  loadHome: () => void;
  killRenderer: () => void;
  isLeaving: () => boolean;
  log: (text: string) => void;
  killsHungRenderer?: boolean;
  now?: () => number;
}

export interface ProcessGone {
  reason: string;
  exitCode: number;
}

export interface LoadFailure {
  errorCode: number;
  errorDescription: string;
  isMainFrame: boolean;
}

export interface RendererRecovery {
  processGone: (details: ProcessGone) => void;
  hung: () => void;
  responsive: () => void;
  loadFailed: (failure: LoadFailure) => void;
  stop: () => void;
}

export const reloadDelayMs = (attempt: number): number =>
  RELOAD_DELAYS_MS[Math.min(Math.max(attempt, 0), RELOAD_DELAYS_MS.length - 1)] ?? 0;

export function createRendererRecovery(host: RecoveryHost): RendererRecovery {
  const clock = host.now ?? Date.now;
  let attempts = 0;
  let lastRecoveryAt = Number.NEGATIVE_INFINITY;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let hangTimer: ReturnType<typeof setTimeout> | undefined;

  const recoverWith = (act: () => void, event: string): void => {
    if (host.isLeaving()) return;
    if (pending !== undefined) {
      host.log(`pop-shell ${event} recovery=already-scheduled`);

      return;
    }

    if (clock() - lastRecoveryAt > CALM_AFTER_MS) attempts = 0;

    const delayMs = reloadDelayMs(attempts);
    attempts += 1;
    host.log(`pop-shell ${event} attempt=${String(attempts)} delayMs=${String(delayMs)}`);

    pending = setTimeout(() => {
      pending = undefined;
      lastRecoveryAt = clock();
      if (host.isLeaving()) return;

      try {
        act();
      } catch (cause) {
        host.log(`pop-shell event=recovery-failed reason=${String(cause)}`);
      }
    }, delayMs);
  };

  const clearHang = (): void => {
    if (hangTimer === undefined) return;

    clearTimeout(hangTimer);
    hangTimer = undefined;
  };

  return {
    processGone({ reason, exitCode }) {
      clearHang();
      if (reason === CLEAN_EXIT) return;

      recoverWith(host.reload, `event=renderer-gone reason=${reason} exitCode=${String(exitCode)}`);
    },
    hung() {
      if (host.isLeaving() || hangTimer !== undefined) return;

      host.log('pop-shell event=renderer-unresponsive');
      if (host.killsHungRenderer === false) return;

      hangTimer = setTimeout(() => {
        hangTimer = undefined;
        if (host.isLeaving()) return;

        host.log(`pop-shell event=renderer-hung graceMs=${String(HANG_GRACE_MS)} action=kill`);
        host.killRenderer();
      }, HANG_GRACE_MS);
    },
    responsive() {
      if (hangTimer === undefined) return;

      clearHang();
      host.log('pop-shell event=renderer-responsive');
    },
    loadFailed({ errorCode, errorDescription, isMainFrame }) {
      if (!isMainFrame || errorCode === ERR_ABORTED) return;

      recoverWith(
        host.loadHome,
        `event=load-failed code=${String(errorCode)} reason=${errorDescription}`,
      );
    },
    stop() {
      clearHang();
      if (pending !== undefined) clearTimeout(pending);
      pending = undefined;
    },
  };
}
