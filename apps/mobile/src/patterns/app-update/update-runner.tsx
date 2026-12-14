import type { MobileRelease } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useApiClient } from '../api-context';
import { readDeviceToken } from '../device-token';
import { useOutbox } from '../outbox';
import { updateBlockedByOutbox, type ReleaseLookup } from './decide';
import {
  INSTALL_CANCELLED,
  onAppResumed,
  useAppUpdater,
  type DownloadError,
  type DownloadFailure,
} from './native';
import { refreshRelease } from './use-app-update';

export type UpdatePhase =
  | { step: 'idle' }
  | { step: 'downloading'; percent: number }
  | { step: 'download-failed'; failure: DownloadFailure }
  | { step: 'needs-permission' }
  | { step: 'installing' }
  | { step: 'install-failed' };

export interface UpdateRunner {
  phase: UpdatePhase;
  busy: boolean;
  blocked: boolean;
  pending: number;
  start(): void;
  openSettings(): void;
}

export interface PhaseMessage {
  text: string;
  tone: 'info' | 'warning' | 'error';
}

const IDLE: UpdatePhase = { step: 'idle' };

const STALE_RELEASE_FAILURES = new Set<DownloadFailure>([
  'HASH_MISMATCH',
  'SIZE_MISMATCH',
  'HTTP_404',
]);

const failureOf = (cause: unknown): DownloadFailure =>
  (cause as Partial<DownloadError> | null)?.code ?? 'NETWORK';

const toPercent = (ratio: number): number => Math.floor(Math.min(1, Math.max(0, ratio)) * 100);

const downloadFailureText = (failure: DownloadFailure): string => {
  if (failure === 'HASH_MISMATCH' || failure === 'SIZE_MISMATCH') return messages.appUpdate.damaged;
  if (failure === 'NETWORK') return messages.httpError.offline;

  return messages.httpError.loadServer;
};

export const phaseMessage = (phase: UpdatePhase): PhaseMessage | null => {
  const t = messages.appUpdate;

  switch (phase.step) {
    case 'downloading':
      return { text: t.downloading(phase.percent), tone: 'info' };
    case 'installing':
      return { text: t.installing, tone: 'info' };
    case 'download-failed':
      return { text: downloadFailureText(phase.failure), tone: 'error' };
    case 'needs-permission':
      return { text: t.allowInstall, tone: 'warning' };
    case 'install-failed':
      return { text: t.installFailed, tone: 'error' };
    case 'idle':
      return null;
  }
};

export const primaryLabel = (phase: UpdatePhase): string => {
  const t = messages.appUpdate;

  if (phase.step === 'download-failed') return t.retryDownload;
  if (phase.step === 'install-failed') return t.retryInstall;

  return t.update;
};

export interface UpdateRunnerOptions {
  stopWhenLeft?: boolean;
}

export const useUpdateRunner = (
  release: MobileRelease,
  { stopWhenLeft = false }: UpdateRunnerOptions = {},
): UpdateRunner => {
  const updater = useAppUpdater();
  const { baseUrl, client } = useApiClient();
  const queryClient = useQueryClient();
  const refreshed = useRef<Promise<ReleaseLookup> | null>(null);
  const { loaded, pending, pendingCountNow } = useOutbox();
  const blocked = !loaded || pendingCountNow() === null || updateBlockedByOutbox(pending);
  const [phase, setPhase] = useState<UpdatePhase>(IDLE);
  const downloaded = useRef<{ sha256: string; path: string } | null>(null);
  const running = useRef(false);
  const countNow = useRef(pendingCountNow);
  countNow.current = pendingCountNow;
  const present = useRef(true);
  const shownSha = useRef(release.sha256);
  const latestSha = useRef(release.sha256);
  if (shownSha.current !== release.sha256) {
    shownSha.current = release.sha256;
    latestSha.current = release.sha256;
  }

  useLayoutEffect(() => {
    present.current = true;

    return () => {
      present.current = false;
    };
  }, []);

  const latestRelease = useCallback(async (): Promise<MobileRelease> => {
    const pending = refreshed.current;
    if (pending === null) return release;

    refreshed.current = null;
    const latest = await pending.catch(() => null);
    const target = latest?.status === 'found' ? latest.release : release;
    latestSha.current = target.sha256;

    return target;
  }, [release]);

  const fetchPackage = useCallback(async (): Promise<string | null> => {
    const target = await latestRelease();
    const kept = downloaded.current;
    if (kept !== null && kept.sha256 === target.sha256) return kept.path;

    setPhase({ step: 'downloading', percent: 0 });
    const token = await readDeviceToken().catch(() => null);

    if (token === null) {
      setPhase({ step: 'download-failed', failure: 'NETWORK' });
      return null;
    }

    let receiving = true;

    try {
      const { path } = await updater.download(
        target,
        `${baseUrl}/app/mobile-releases/latest/apk`,
        token,
        (ratio) => {
          if (receiving) setPhase({ step: 'downloading', percent: toPercent(ratio) });
        },
      );
      downloaded.current = { sha256: target.sha256, path };

      return path;
    } catch (cause) {
      const failure = failureOf(cause);
      if (STALE_RELEASE_FAILURES.has(failure)) {
        refreshed.current = refreshRelease(queryClient, client);
      }
      setPhase({ step: 'download-failed', failure });
      return null;
    } finally {
      receiving = false;
    }
  }, [baseUrl, client, latestRelease, queryClient, updater]);

  const mayInstall = useCallback(() => {
    if (stopWhenLeft && !present.current) return false;

    const counted = countNow.current();

    return counted !== null && !updateBlockedByOutbox(counted);
  }, [stopWhenLeft]);

  const isLatestFile = useCallback((path: string) => {
    const kept = downloaded.current;

    return kept !== null && kept.path === path && kept.sha256 === latestSha.current;
  }, []);

  const installPackage = useCallback(
    async (path: string) => {
      const mayInstallFile = () => mayInstall() && isLatestFile(path);

      if (!mayInstallFile()) {
        setPhase(IDLE);
        return;
      }

      const allowed = await updater.canInstall().catch(() => false);

      if (!allowed) {
        setPhase({ step: 'needs-permission' });
        return;
      }

      if (!mayInstallFile()) {
        setPhase(IDLE);
        return;
      }

      setPhase({ step: 'installing' });

      try {
        await updater.install(
          path,
          (status) => {
            if (status === 'failure') setPhase({ step: 'install-failed' });
          },
          mayInstallFile,
        );
      } catch (cause) {
        if ((cause as { code?: unknown } | null)?.code === INSTALL_CANCELLED) {
          setPhase(IDLE);
          return;
        }
        downloaded.current = null;
        setPhase({ step: 'install-failed' });
      }
    },
    [isLatestFile, mayInstall, updater],
  );

  const start = useCallback(() => {
    if (running.current || !mayInstall()) return;
    running.current = true;

    void (async () => {
      try {
        const path = await fetchPackage();
        if (path !== null) await installPackage(path);
      } finally {
        running.current = false;
      }
    })();
  }, [fetchPackage, installPackage, mayInstall]);

  const resumeAfterPermission = useCallback(
    async (stillWaiting: () => boolean) => {
      const allowed = await updater.canInstall().catch(() => false);
      if (!allowed || !stillWaiting()) return;

      const kept = downloaded.current;
      if (kept === null || !isLatestFile(kept.path)) {
        setPhase(IDLE);
        return;
      }

      await installPackage(kept.path);
    },
    [installPackage, isLatestFile, updater],
  );

  const waitingForPermission = phase.step === 'needs-permission';

  useEffect(() => {
    if (!waitingForPermission) return undefined;

    let waiting = true;
    const stop = onAppResumed(() => {
      if (!waiting || running.current) return;
      running.current = true;

      void resumeAfterPermission(() => waiting).finally(() => {
        running.current = false;
      });
    });

    return () => {
      waiting = false;
      stop();
    };
  }, [waitingForPermission, resumeAfterPermission]);

  const openSettings = useCallback(() => {
    void updater.openInstallPermissionSettings().catch(() => undefined);
  }, [updater]);

  const busy = phase.step === 'downloading' || phase.step === 'installing';

  return { phase, busy, blocked, pending, start, openSettings };
};

export const UpdatePhaseLine = ({ phase }: { phase: UpdatePhase }) => {
  const message = phaseMessage(phase);

  return message === null ? null : (
    <p className={`update-phase update-phase--${message.tone}`}>{message.text}</p>
  );
};
