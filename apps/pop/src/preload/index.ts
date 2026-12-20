import { contextBridge, ipcRenderer } from 'electron';
import type { LabelMedia } from '../main/label-media';
import type { LabelSettings, LabelSize, LabelSizeSource } from '../main/label-settings';
import type { DownloadProgress, InstallOutcome } from '../main/pop-update';
import type { ServerTargetState, ServerTestResult } from '../main/server-target';

interface LabelMediaState {
  printer: string | null;
  hasPrinter: boolean;
  media: LabelMedia;
  sizeSource: LabelSizeSource;
  driver: LabelSize | null;
  saved: LabelSettings | null;
  envPinned: boolean;
}

export interface QueuedRequest {
  id: number;
  endpoint: string;
  payload: string;
  createdAt: string;
}

const api = {
  app: {
    quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
    buildId: (): Promise<string> => ipcRenderer.invoke('app:build-id'),
    versionName: (): Promise<string> => ipcRenderer.invoke('app:version-name'),
  },
  update: {
    install: (release: {
      buildId: string;
      sha256: string;
      sizeBytes: number;
      locale?: string;
    }): Promise<InstallOutcome> => ipcRenderer.invoke('update:install', release),
    onProgress: (listener: (progress: DownloadProgress) => void): (() => void) => {
      const forward = (_event: unknown, progress: DownloadProgress): void => {
        listener(progress);
      };
      ipcRenderer.on('update:progress', forward);

      return () => {
        ipcRenderer.removeListener('update:progress', forward);
      };
    },
  },
  diag: {
    append: (line: string): Promise<void> => ipcRenderer.invoke('diag:append', line),
  },
  deviceToken: {
    get: (): Promise<string | undefined> => ipcRenderer.invoke('device-token:get'),
    set: (value: string): Promise<void> => ipcRenderer.invoke('device-token:set', value),
  },
  cache: {
    get: (key: string): Promise<string | undefined> => ipcRenderer.invoke('cache:get', key),
    put: (key: string, value: string, fetchedAt: string): Promise<void> =>
      ipcRenderer.invoke('cache:put', key, value, fetchedAt),
  },
  outbox: {
    enqueue: (endpoint: string, payload: string, createdAt: string): Promise<void> =>
      ipcRenderer.invoke('outbox:enqueue', endpoint, payload, createdAt),
    peek: (limit?: number): Promise<QueuedRequest[]> => ipcRenderer.invoke('outbox:peek', limit),
    size: (): Promise<number> => ipcRenderer.invoke('outbox:size'),
    dequeue: (id: number): Promise<void> => ipcRenderer.invoke('outbox:dequeue', id),
  },
  printers: {
    list: (): Promise<{
      printers: { name: string; displayName?: string }[];
      target: string | null;
    }> => ipcRenderer.invoke('printers:list'),
    capabilities: (): Promise<{ raw: boolean; selectable?: boolean }> =>
      ipcRenderer.invoke('printers:capabilities'),
    setDefault: (name: string): Promise<{ applied: boolean }> =>
      ipcRenderer.invoke('printers:set-default', name),
  },
  rendition: {
    save: (
      bytes: Uint8Array,
      label: string,
      now: string,
      format: 'png' | 'pdf' | 'tspl',
      printerName?: string,
    ): Promise<string> =>
      ipcRenderer.invoke('rendition:save', bytes, label, now, format, printerName),
    keep: (
      bytes: Uint8Array,
      label: string,
      now: string,
      format: 'png' | 'pdf' | 'tspl',
    ): Promise<string> => ipcRenderer.invoke('rendition:keep', bytes, label, now, format),
  },
  serverTarget: {
    read: (): Promise<ServerTargetState> => ipcRenderer.invoke('server-target:read'),
    test: (target: string): Promise<ServerTestResult> =>
      ipcRenderer.invoke('server-target:test', target),
    save: (target: string | null): Promise<void> =>
      ipcRenderer.invoke('server-target:save', target),
  },
  labelMedia: {
    read: (printerName?: string): Promise<LabelMediaState> =>
      ipcRenderer.invoke('label-media:read', printerName),
    save: (settings: LabelSettings | null, printerName?: string): Promise<LabelMediaState> =>
      ipcRenderer.invoke('label-media:save', settings, printerName),
    calibrate: (printerName?: string): Promise<void> =>
      ipcRenderer.invoke('label-media:calibrate', printerName),
  },
};

export type PopApi = typeof api;

contextBridge.exposeInMainWorld('pop', api);
