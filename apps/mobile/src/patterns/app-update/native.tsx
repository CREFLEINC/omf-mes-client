import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { MobileRelease } from '@omf-mes/api-client';
import { createContext, use, type ReactNode } from 'react';

export type DownloadFailure =
  'HASH_MISMATCH' | 'SIZE_MISMATCH' | 'NETWORK' | 'BUSY' | `HTTP_${number}`;

export type InstallStatus = 'pending-user-action' | 'success' | 'failure';

export interface AppUpdater {
  currentVersionCode(): Promise<number | null>;
  currentVersionName(): Promise<string | null>;
  download(
    release: MobileRelease,
    url: string,
    token: string,
    onProgress: (ratio: number) => void,
  ): Promise<{ path: string }>;
  canInstall(): Promise<boolean>;
  openInstallPermissionSettings(): Promise<void>;
  install(
    path: string,
    onStatus: (status: InstallStatus) => void,
    proceed?: () => boolean,
  ): Promise<void>;
}

export const INSTALL_CANCELLED = 'CANCELLED';

export type DownloadError = Error & { code: DownloadFailure };

interface AppUpdatePlugin {
  download(options: {
    url: string;
    token: string;
    sha256: string;
    sizeBytes: number;
  }): Promise<{ path: string }>;
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<void>;
  install(options: { path: string }): Promise<{ sessionId?: number } | undefined>;
  addListener(
    event: 'downloadProgress',
    handler: (event: { receivedBytes: number; totalBytes: number }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    event: 'installStatus',
    handler: (event: { sessionId?: number; status: InstallStatus; message?: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const AppUpdate = registerPlugin<AppUpdatePlugin>('AppUpdate');

const NATIVE_FAILURES = new Set<string>(['HASH_MISMATCH', 'SIZE_MISMATCH', 'NETWORK']);

const toDownloadFailure = (code: unknown): DownloadFailure => {
  if (typeof code !== 'string') return 'NETWORK';
  if (NATIVE_FAILURES.has(code)) return code as DownloadFailure;
  return /^HTTP_\d+$/.test(code) ? (code as DownloadFailure) : 'NETWORK';
};

const toDownloadError = (cause: unknown): DownloadError => {
  const source = cause as { code?: unknown; message?: unknown } | null;
  const message = typeof source?.message === 'string' ? source.message : 'download failed';
  const error = new Error(message) as DownloadError;
  error.code = toDownloadFailure(source?.code);

  return error;
};

const clampRatio = (ratio: number): number => Math.min(1, Math.max(0, ratio));

export const createAppUpdater = (): AppUpdater => {
  let inFlight: { sha256: string; running: Promise<{ path: string }> } | null = null;
  let installInFlight: Promise<void> | null = null;
  let lastDownloadedPath: string | null = null;
  let installListener: Promise<PluginListenerHandle> | null = null;

  const dropInstallListener = async () => {
    const previous = installListener;
    installListener = null;
    if (previous) await (await previous).remove();
  };

  const runDownload = async (
    release: MobileRelease,
    url: string,
    token: string,
    onProgress: (ratio: number) => void,
  ): Promise<{ path: string }> => {
    const handle = await AppUpdate.addListener('downloadProgress', (event) => {
      const total = event.totalBytes > 0 ? event.totalBytes : release.sizeBytes;
      if (total > 0) onProgress(clampRatio(event.receivedBytes / total));
    }).catch(() => null);

    try {
      const result = await AppUpdate.download({
        url,
        token,
        sha256: release.sha256,
        sizeBytes: release.sizeBytes,
      });
      lastDownloadedPath = result.path;

      return result;
    } catch (cause) {
      throw toDownloadError(cause);
    } finally {
      await handle?.remove().catch(() => undefined);
    }
  };

  const runInstall = async (
    path: string,
    onStatus: (status: InstallStatus) => void,
    proceed: () => boolean,
  ) => {
    await dropInstallListener();
    let session: number | null | undefined;
    const early: { sessionId?: number; status: InstallStatus }[] = [];

    const deliver = (event: { sessionId?: number; status: InstallStatus }) => {
      if (session !== null && event.sessionId !== session) return;
      onStatus(event.status);
      if (event.status !== 'pending-user-action' && installListener === listener) {
        void dropInstallListener();
      }
    };

    const listener = AppUpdate.addListener('installStatus', (event) => {
      if (session === undefined) {
        early.push(event);
        return;
      }
      deliver(event);
    });
    installListener = listener;

    try {
      await listener;
      if (!proceed()) {
        const error = new Error('install cancelled') as Error & { code: string };
        error.code = INSTALL_CANCELLED;
        throw error;
      }
      const result = await AppUpdate.install({ path });
      session = typeof result?.sessionId === 'number' ? result.sessionId : null;
      early.splice(0).forEach(deliver);
    } catch (cause) {
      if (installListener === listener) await dropInstallListener();
      throw cause;
    }
  };

  return {
    currentVersionCode: async () => {
      if (!Capacitor.isNativePlatform()) return null;

      const info = await App.getInfo();
      const code = Number(info.build);

      return Number.isInteger(code) ? code : null;
    },
    currentVersionName: async () => {
      if (!Capacitor.isNativePlatform()) return null;

      const { version } = await App.getInfo();

      return version === '' ? null : version;
    },
    download: (release, url, token, onProgress) => {
      if (inFlight) {
        if (inFlight.sha256 === release.sha256) return inFlight.running;

        const error = new Error('another release is downloading') as DownloadError;
        error.code = 'BUSY';

        return Promise.reject(error);
      }

      const running = runDownload(release, url, token, onProgress).finally(() => {
        inFlight = null;
      });
      inFlight = { sha256: release.sha256, running };

      return running;
    },
    canInstall: async () => (await AppUpdate.canInstall()).allowed,
    openInstallPermissionSettings: () => AppUpdate.openInstallPermissionSettings(),
    install: (path, onStatus, proceed = () => true) => {
      if (path !== lastDownloadedPath) {
        const error = new Error('path was not downloaded in this run') as Error & { code: string };
        error.code = 'NOT_DOWNLOADED';

        return Promise.reject(error);
      }

      if (installInFlight) return installInFlight;

      const running = runInstall(path, onStatus, proceed).finally(() => {
        installInFlight = null;
      });
      installInFlight = running;

      return running;
    },
  };
};

export const onAppResumed = (listener: () => void): (() => void) => {
  const onVisibility = () => {
    if (document.visibilityState === 'visible') listener();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const handle = Capacitor.isNativePlatform()
    ? App.addListener('resume', listener).catch(() => null)
    : null;

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    void handle?.then((registered) => registered?.remove()).catch(() => undefined);
  };
};

let sharedUpdater: AppUpdater | null = null;

const AppUpdaterContext = createContext<AppUpdater | null>(null);

interface AppUpdaterProviderProps {
  updater?: AppUpdater;
  children: ReactNode;
}

export const AppUpdaterProvider = ({ updater, children }: AppUpdaterProviderProps) => {
  sharedUpdater ??= createAppUpdater();

  return <AppUpdaterContext value={updater ?? sharedUpdater}>{children}</AppUpdaterContext>;
};

export const useProvidedAppUpdater = (): AppUpdater | null => use(AppUpdaterContext);

export const useAppUpdater = (): AppUpdater => {
  const updater = use(AppUpdaterContext);
  if (!updater) throw new Error('AppUpdaterProvider is missing');

  return updater;
};
