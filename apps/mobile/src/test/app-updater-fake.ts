import type { MobileRelease } from '@omf-mes/api-client';
import { vi } from 'vitest';

import type { AppUpdater, DownloadError, DownloadFailure } from '../patterns/app-update/native';

export const sampleRelease = (over: Partial<MobileRelease> = {}): MobileRelease => ({
  versionCode: 2,
  versionName: '1.0.1',
  sha256: 'a'.repeat(64),
  sizeBytes: 1000,
  required: false,
  minRequiredVersionCode: 1,
  publishedAt: '2026-12-14T00:00:00Z',
  ...over,
});

export const downloadError = (code: DownloadFailure): DownloadError => {
  const error = new Error(code) as DownloadError;
  error.code = code;

  return error;
};

export const installCancelled = (): Error & { code: string } => {
  const error = new Error('install cancelled') as Error & { code: string };
  error.code = 'CANCELLED';

  return error;
};

export const fakeUpdater = (over: Partial<AppUpdater> = {}) => {
  const updater = {
    currentVersionCode: vi.fn<AppUpdater['currentVersionCode']>(() => Promise.resolve(1)),
    currentVersionName: vi.fn<AppUpdater['currentVersionName']>(() => Promise.resolve(null)),
    download: vi.fn<AppUpdater['download']>((_release, _url, _token, onProgress) => {
      onProgress(1);

      return Promise.resolve({ path: '/cache/update.apk' });
    }),
    canInstall: vi.fn<AppUpdater['canInstall']>(() => Promise.resolve(true)),
    openInstallPermissionSettings: vi.fn<AppUpdater['openInstallPermissionSettings']>(() =>
      Promise.resolve(),
    ),
    install: vi.fn<AppUpdater['install']>((_path, onStatus, proceed) => {
      if (proceed !== undefined && !proceed()) return Promise.reject(installCancelled());

      onStatus('pending-user-action');

      return Promise.resolve();
    }),
    ...over,
  };

  return updater;
};
