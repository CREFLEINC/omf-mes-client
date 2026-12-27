import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  createPrintHost,
  buildPrintHostScript,
  PrintHostDownError,
  type PrintHost,
} from './print-host';

import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  net,
  protocol,
  safeStorage,
  screen,
} from 'electron';
import initSqlJs from 'sql.js';

import { normalizeTarget, relayToApi, shouldRelay } from './api-relay';
import {
  normalizeServerTarget,
  readServerTarget,
  serverTargetState,
  testServerTarget,
  writeServerTarget,
} from './server-target';
import { createFileBlobStore } from './file-blob-store';
import {
  isAllowedNavigation,
  isBlockedKey,
  isMaintenanceExit,
  shouldLockKiosk,
} from './kiosk-lock';
import { type LaunchProfile, parseLaunchProfile, profileFolderName } from './launch-profile';
import { LocalDb, type SqlDatabase } from './local-db';
import { sendWithLp } from './mac-raw-print';
import {
  MOCK_PRINTER_NAME,
  createMockRawPrinter,
  isMockPrinterEnabled,
  mockPrinters,
} from './mock-printer';
import {
  type FileWriter,
  PrinterUnavailableError,
  RenditionPrinter,
  UnknownFormatError,
  isRenditionFormat,
  toRenditionFileName,
} from './print';
import { type LoggedPrinter, appendPrintLog, formatPrintLog, reasonOf } from './print-log';
import { PRINT_PAGE_FILE, labelFileName, renderPrintPage } from './print-page';
import {
  type LabelCommand,
  LabelCommandError,
  buildLabelFromFields,
  parseHandWrittenJson,
  parseLabelCommand,
  sampleLabel,
} from './label-command';
import {
  type RawPrinter,
  RawPrinterUnavailableError,
  buildListPrintersScript,
  buildRawPrintScript,
  rawPrintScriptArgs,
} from './raw-print';
import {
  buildDefaultPrinterScript,
  buildSetDefaultPrinterScript,
  buildPrintScript,
  parseDefaultPrinterName,
  printScriptArgs,
} from './windows-print';
import { resolveRendererPath } from './renderer-path';
import { createRendererRecovery } from './renderer-recovery';
import {
  DEFAULT_PRINT_TIMEOUT_MS,
  type PrintPage,
  type PrinterChoice,
  createSilentPrinter,
  requestedPrinterName,
  resolveTerminalPrinter,
} from './silent-print';
import { createPopUpdater, type LaunchCommand } from './pop-update';
import { SecureStore } from './secure-store';
import {
  applyLabelMedia,
  buildMediaProbeScript,
  calibrationCommands,
  parseMediaProbe,
  createMediaMemory,
  declaredLabelSize,
  isLabelSizePinned,
  type LabelMedia,
  readLabelMedia,
} from './label-media';
import {
  type LabelSettings,
  type LabelSize,
  type LabelSizeSource,
  needsDriverSize,
  parseLabelSettings,
  readLabelSettings,
  resolveLabelMedia,
  writeLabelSettings,
} from './label-settings';
import { createKioskWindowOptions } from './window-options';

const RENDERER_DIR = join(__dirname, '../renderer');
const PRELOAD_PATH = join(__dirname, '../preload/index.cjs');
const DEV_SERVER_URL = process.env.POP_DEV_SERVER_URL;

const IS_DEV = !app.isPackaged;

const MOCK_PRINTER = isMockPrinterEnabled({ isDev: IS_DEV, flag: process.env.POP_MOCK_PRINTER });

const APP_SCHEME = 'pop';
const RENDERER_ORIGIN = `${APP_SCHEME}://app`;

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const BUILD_API_TARGET = normalizeTarget(process.env.POP_API_TARGET);
const BUILD_ID = process.env.POP_BUILD_ID ?? '';
const VERSION_NAME = process.env.POP_VERSION_NAME ?? '';

let apiTarget = BUILD_API_TARGET;
let serverTargetPath: string | null = null;
let launch: LaunchProfile = { windowed: false };

function registerRendererProtocol(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const { pathname, search } = new URL(request.url);

    if (shouldRelay(pathname, apiTarget)) {
      return await relayToApi(net.fetch, apiTarget, request, pathname, search);
    }

    try {
      const resolved = resolveRendererPath({ rendererDir: RENDERER_DIR, pathname, existsSync });

      if (resolved.kind === 'forbidden') return new Response('forbidden', { status: 403 });
      if (resolved.kind === 'not-found') return new Response('not found', { status: 404 });
      return await net.fetch(pathToFileURL(resolved.path).toString());
    } catch (error) {
      return new Response(`renderer protocol error: ${String(error)}`, { status: 500 });
    }
  });
}

const fileWriter: FileWriter = {
  write: async (filePath, bytes) => {
    mkdirSync(join(filePath, '..'), { recursive: true });
    writeFileSync(filePath, bytes);
  },
};

const PRINT_WINDOW_OFFSCREEN = -20000;

function openPrintPage(): PrintPage {
  const page = new BrowserWindow({
    show: false,
    x: PRINT_WINDOW_OFFSCREEN,
    y: PRINT_WINDOW_OFFSCREEN,
    width: 1000,
    height: 700,
    frame: false,
    skipTaskbar: true,
    focusable: false,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
      backgroundThrottling: false,
    },
  });

  page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  return {
    load: async (url) => {
      page.webContents.on('will-navigate', (event, target) => {
        if (target !== url) event.preventDefault();
      });
      await page.loadURL(url);

      page.showInactive();

      await page.webContents.executeJavaScript(
        `new Promise((done) => {
           const images = Array.from(document.images ?? []);
           Promise.all(images.map((image) => image.decode().catch(() => undefined)))
             .then(() => requestAnimationFrame(() => requestAnimationFrame(() => { done(true); })));
         })`,
      );
    },
    print: async (deviceName, jobName) =>
      new Promise((resolve, reject) => {
        page.webContents.print(
          {
            silent: true,
            ...(deviceName === undefined ? {} : { deviceName }),
            margins: { marginType: 'none' },
            printBackground: false,
          },
          (success, reason) => {
            if (success) resolve();
            else reject(new Error(reason === '' ? '인쇄가 완료되지 않았다' : reason));
          },
        );
      }),
    close: () => page.destroy(),
  };
}

async function runPrintScript(
  scriptPath: string,
  script: string,
  args: (path: string) => string[],
): Promise<string> {
  mkdirSync(join(scriptPath, '..'), { recursive: true });
  writeFileSync(scriptPath, `\ufeff${script}`, 'utf8');

  return new Promise<string>((resolve, reject) => {
    execFile(
      'powershell.exe',
      args(scriptPath),
      { windowsHide: true, timeout: DEFAULT_PRINT_TIMEOUT_MS, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve(stdout);
          return;
        }

        const spoken =
          stderr.trim() !== ''
            ? stderr.trim()
            : error.killed === true
              ? '프린터가 응답하지 않아 인쇄를 끊었다'
              : error.message;

        reject(new Error(spoken));
      },
    );
  });
}

const readJsonFile = (path: string): unknown => parseHandWrittenJson(readFileSync(path, 'utf8'));

async function probeMedia(
  deviceName: string | undefined,
  jobDir: string,
  host?: PrintHost,
): Promise<{ widthMm: number; heightMm: number } | null> {
  if (process.platform !== 'win32') return null;

  try {
    if (host !== undefined) {
      try {
        return parseMediaProbe(await host.probe(deviceName));
      } catch (cause) {
        if (!(cause instanceof PrintHostDownError)) return null;
      }
    }
    const output = await runPrintScript(
      join(jobDir, 'media-probe.ps1'),
      buildMediaProbeScript(deviceName),
      rawPrintScriptArgs,
    );

    return parseMediaProbe(output);
  } catch {
    return null;
  }
}

function createWindowsPrintHost(dir: string): PrintHost {
  return createPrintHost({
    timeoutMs: DEFAULT_PRINT_TIMEOUT_MS,
    start: () => {
      const scriptPath = join(dir, 'print-host.ps1');
      mkdirSync(dir, { recursive: true });
      writeFileSync(scriptPath, `\ufeff${buildPrintHostScript()}`, 'utf8');

      return spawn('powershell.exe', rawPrintScriptArgs(scriptPath), {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    },
  });
}

const driverMediaMemory = createMediaMemory(60_000);

let labelSettingsPath: string | null = null;

async function driverSizeOf(
  device: string | undefined,
  jobDir: string,
  host: PrintHost | undefined,
  fresh = false,
): Promise<LabelSize | null> {
  const key = device ?? '';
  const remembered = fresh ? undefined : driverMediaMemory.recall(key);

  if (remembered !== undefined) return remembered;

  const asked = await probeMedia(device, jobDir, host);
  driverMediaMemory.remember(key, asked);

  return asked;
}

async function currentLabelMedia({
  device,
  jobDir,
  host,
  commands,
  fresh = false,
}: {
  device: string | undefined;
  jobDir: string;
  host: PrintHost | undefined;
  commands?: string;
  fresh?: boolean;
}): Promise<{
  media: LabelMedia;
  sizeSource: LabelSizeSource;
  driver: LabelSize | null;
  saved: LabelSettings | null;
  envPinned: boolean;
}> {
  const saved = labelSettingsPath === null ? null : readLabelSettings(labelSettingsPath);
  const envPinned = isLabelSizePinned();
  const driver =
    fresh || needsDriverSize(saved, envPinned)
      ? await driverSizeOf(device, jobDir, host, fresh)
      : null;
  const declared = commands === undefined ? null : declaredLabelSize(commands);
  const resolved = resolveLabelMedia({
    saved,
    envMedia: readLabelMedia(),
    envPinned,
    driver,
    declared,
  });

  return { ...resolved, driver, saved, envPinned };
}

function createRawPrinter(fallbackName?: string, host?: PrintHost): RawPrinter | undefined {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return undefined;

  return {
    print: async ({
      dataPath,
      jobName,
      deviceName,
    }: {
      dataPath: string;
      jobName: string;
      deviceName?: string;
    }): Promise<void> => {
      const commands = readFileSync(dataPath, 'latin1');
      const { media } = await currentLabelMedia({
        device: deviceName ?? fallbackName,
        jobDir: join(dataPath, '..'),
        host,
        commands,
      });
      const sent = applyLabelMedia(commands, media);
      writeFileSync(dataPath, sent, 'latin1');

      try {
        if (process.platform === 'darwin') {
          await sendWithLp({ dataPath, jobName, deviceName: deviceName ?? fallbackName });
          return;
        }

        if (host !== undefined) {
          try {
            await host.print({ path: dataPath, name: jobName, device: deviceName ?? fallbackName });
            return;
          } catch (cause) {
            if (!(cause instanceof PrintHostDownError)) throw cause;
          }
        }

        await runPrintScript(
          join(dataPath, '..', 'raw-print.ps1'),
          buildRawPrintScript({ dataPath, deviceName: deviceName ?? fallbackName, jobName }),
          rawPrintScriptArgs,
        );
      } catch (cause) {
        driverMediaMemory.forget();
        throw cause;
      }
    },
  };
}

async function readDefaultPrinterName(
  scratchDir: string,
  host?: PrintHost,
): Promise<string | null> {
  if (process.platform !== 'win32') return null;

  if (host !== undefined) {
    try {
      return parseDefaultPrinterName(await host.defaultPrinter());
    } catch (cause) {
      if (!(cause instanceof PrintHostDownError)) return null;
    }
  }

  try {
    const output = await runPrintScript(
      join(scratchDir, 'default-printer.ps1'),
      buildDefaultPrinterScript(),
      printScriptArgs,
    );

    return parseDefaultPrinterName(output);
  } catch {
    return null;
  }
}

const filePrinter =
  process.platform === 'win32'
    ? {
        print: async ({
          imagePath,
          deviceName,
          jobName,
        }: {
          imagePath: string;
          deviceName?: string;
          jobName: string;
        }): Promise<void> => {
          await runPrintScript(
            join(imagePath, '..', 'print.ps1'),
            buildPrintScript({ imagePath, deviceName, jobName }),
            printScriptArgs,
          );
        },
      }
    : undefined;

async function openLocalDb(dbPath: string): Promise<LocalDb> {
  const SQL = await initSqlJs();
  const existing = existsSync(dbPath) ? readFileSync(dbPath) : undefined;
  try {
    const db = existing ? new SQL.Database(existing) : new SQL.Database();
    return new LocalDb(db as unknown as SqlDatabase);
  } catch (error) {
    if (existing !== undefined) renameSync(dbPath, `${dbPath}.corrupt-${process.pid}`);
    console.error('로컬 저장소를 열 수 없어 새로 만든다:', error);
    return new LocalDb(new SQL.Database() as unknown as SqlDatabase);
  }
}

function persist(db: LocalDb, dbPath: string): void {
  const temporary = `${dbPath}.tmp`;
  writeFileSync(temporary, db.export());
  renameSync(temporary, dbPath);
}

async function main(): Promise<void> {
  await app.whenReady();
  registerRendererProtocol();

  if (!IS_DEV && launch.profile === undefined && !launch.windowed) {
    app.setLoginItemSettings({ openAtLogin: true });
  }

  const userData = app.getPath('userData');
  labelSettingsPath = join(userData, 'label-settings.json');
  serverTargetPath = join(userData, 'server-target.json');
  apiTarget = serverTargetState(
    BUILD_API_TARGET,
    readServerTarget(serverTargetPath, BUILD_API_TARGET),
  ).target;
  const secureStore = new SecureStore(safeStorage, createFileBlobStore(join(userData, 'secure')));
  const dbPath = join(userData, 'pop.sqlite');
  const localDb = await openLocalDb(dbPath);
  const renditionDir = join(userData, 'renditions');
  const logDir = join(userData, 'logs');
  const stagingDir = join(
    app.getPath('temp'),
    launch.profile === undefined ? 'omf-pop-print' : `omf-pop-print-${launch.profile}`,
  );
  const mockSpoolDir = join(userData, 'mock-printer');
  const labelPrintHost =
    !MOCK_PRINTER && process.platform === 'win32' ? createWindowsPrintHost(stagingDir) : undefined;
  labelPrintHost?.warm();
  app.on('will-quit', () => labelPrintHost?.dispose());
  const rawPrinter = MOCK_PRINTER
    ? createMockRawPrinter({ spoolDir: mockSpoolDir })
    : createRawPrinter(process.env.POP_PRINTER_NAME, labelPrintHost);

  if (MOCK_PRINTER) {
    console.warn(`가상 라벨 프린터 켜짐 — 라벨은 ${mockSpoolDir} 에 파일로만 남는다`);
  }
  const printer = new RenditionPrinter(
    fileWriter,
    createSilentPrinter({
      openPage: openPrintPage,
      stage: async (bytes, format) => {
        const jobDir = join(stagingDir, `${String(Date.now())}-${String(process.hrtime.bigint())}`);
        mkdirSync(jobDir, { recursive: true });
        writeFileSync(join(jobDir, labelFileName(format)), bytes);

        const filePath = join(jobDir, labelFileName(format));

        if (format === 'pdf') {
          return { path: jobDir, filePath, url: pathToFileURL(filePath).toString() };
        }

        const pagePath = join(jobDir, PRINT_PAGE_FILE);
        writeFileSync(pagePath, renderPrintPage(labelFileName(format)), 'utf8');

        return { path: jobDir, filePath, url: pathToFileURL(pagePath).toString() };
      },
      discard: async (path) => rmSync(path, { force: true, recursive: true }),
      printFile: filePrinter,
      printRaw: rawPrinter,
    }),
  );

  let printHost: BrowserWindow | null = null;
  const PRINTER_MEMORY_MS = 60_000;
  let printerMemory: {
    at: number;
    printers: Awaited<ReturnType<Electron.WebContents['getPrintersAsync']>>;
    defaultName: string | null;
  } | null = null;
  const forgetPrinters = (): void => {
    printerMemory = null;
  };

  const resolvePrinter = async (
    requested?: string,
    fresh = false,
  ): Promise<{
    choice: PrinterChoice;
    available: LoggedPrinter[];
  }> => {
    if (printHost === null) return { choice: { kind: 'none' }, available: [] };

    if (MOCK_PRINTER) {
      return resolveTerminalPrinter({
        printers: mockPrinters(),
        preferred: process.env.POP_PRINTER_NAME,
        requested,
        defaultName: MOCK_PRINTER_NAME,
      });
    }

    const remembered = printerMemory;
    const known =
      !fresh && remembered !== null && Date.now() - remembered.at < PRINTER_MEMORY_MS
        ? remembered
        : {
            at: Date.now(),
            printers: await printHost.webContents.getPrintersAsync(),
            defaultName: await readDefaultPrinterName(stagingDir, labelPrintHost),
          };
    printerMemory = known;

    return resolveTerminalPrinter({
      printers: known.printers,
      preferred: process.env.POP_PRINTER_NAME,
      requested,
      defaultName: known.defaultName,
    });
  };

  app.on('before-quit', () => persist(localDb, dbPath));

  ipcMain.handle('printers:list', async () => {
    const { choice, available } = await resolvePrinter(undefined, true);

    return {
      printers: available,
      target: choice.kind === 'named' ? choice.deviceName : null,
    };
  });

  ipcMain.handle('printers:set-default', async (_event, value: unknown) => {
    const name = requestedPrinterName(value);
    if (name === undefined) throw new Error('프린터 이름이 없다');
    if (MOCK_PRINTER || process.platform !== 'win32') return { applied: false };

    const { available } = await resolvePrinter(undefined, true);
    if (!available.some((printer) => printer.name === name)) {
      throw new Error(`이 단말에 없는 프린터다: ${name}`);
    }

    await runPrintScript(
      join(stagingDir, 'set-default-printer.ps1'),
      buildSetDefaultPrinterScript(name),
      printScriptArgs,
    );
    forgetPrinters();

    return { applied: true };
  });

  ipcMain.handle('printers:capabilities', () => ({
    raw: rawPrinter !== undefined,
    selectable: true,
  }));

  ipcMain.handle('app:quit', () => {
    app.quit();
  });

  ipcMain.handle('diag:append', (_event, line: unknown) => {
    if (typeof line !== 'string' || line.length === 0) return;
    try {
      mkdirSync(logDir, { recursive: true });
      appendPrintLog(join(logDir, 'flow.log'), `${line.slice(0, 2000)}\n`);
    } catch {}
  });

  const currentServerTarget = () =>
    serverTargetState(
      BUILD_API_TARGET,
      serverTargetPath === null ? null : readServerTarget(serverTargetPath, BUILD_API_TARGET),
    );
  ipcMain.handle('server-target:read', () => ({ ...currentServerTarget(), target: apiTarget }));
  ipcMain.handle('server-target:test', (_e, value: unknown) =>
    testServerTarget((input, init) => net.fetch(input, init), value),
  );
  ipcMain.handle('server-target:save', (_e, value: unknown) => {
    if (!currentServerTarget().editable || serverTargetPath === null) {
      throw new Error('이 설치본은 서버 주소를 바꿀 수 없다');
    }
    const target = value === null ? null : normalizeServerTarget(value);
    if (value !== null && target === null) throw new Error('서버 주소가 원점이 아니다');
    writeServerTarget(
      serverTargetPath,
      target === BUILD_API_TARGET ? null : target,
      BUILD_API_TARGET,
    );
    app.relaunch();
    app.quit();
  });

  const updater = createPopUpdater({
    platform: process.platform,
    fetchImpl: (input, init) => net.fetch(input, init),
    target: () => apiTarget,
    token: async () => secureStore.get(),
    dir: join(app.getPath('temp'), 'omf-pop-update'),
    launch: launchDetached,
    log: (line) => {
      try {
        mkdirSync(logDir, { recursive: true });
        appendPrintLog(join(logDir, 'update.log'), `${line}\n`);
      } catch {}
    },
  });
  ipcMain.handle('app:build-id', () => BUILD_ID);
  ipcMain.handle('app:version-name', () => VERSION_NAME);
  ipcMain.handle('update:install', (event, value: unknown) =>
    updater.install(value, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('update:progress', progress);
    }),
  );

  ipcMain.handle('device-token:get', () => secureStore.get());
  ipcMain.handle('device-token:set', (_e, value: string) => secureStore.set(value));
  ipcMain.handle('cache:get', (_e, key: string) => localDb.getCache(key));
  ipcMain.handle('cache:put', (_e, key: string, value: string, at: string) =>
    localDb.putCache(key, value, at),
  );
  ipcMain.handle('outbox:enqueue', (_e, endpoint: string, payload: string, at: string) => {
    localDb.enqueue(endpoint, payload, at);
    persist(localDb, dbPath);
  });
  ipcMain.handle('outbox:peek', (_e, limit?: number) => localDb.peekQueue(limit));
  ipcMain.handle('outbox:size', () => localDb.queueSize());
  ipcMain.handle('outbox:dequeue', (_e, id: number) => {
    localDb.dequeue(id);
    persist(localDb, dbPath);
  });

  ipcMain.handle(
    'rendition:keep',
    async (_e, bytes: Uint8Array, label: string, now: string, format: unknown) => {
      if (!isRenditionFormat(format)) throw new UnknownFormatError(format);

      const filePath = join(renditionDir, toRenditionFileName(label, now, format));
      await printer.print({ bytes, label, format }, { kind: 'file', filePath });

      return filePath;
    },
  );

  ipcMain.handle(
    'rendition:save',
    async (
      _e,
      bytes: Uint8Array,
      label: string,
      now: string,
      format: unknown,
      printerName?: unknown,
    ) => {
      if (!isRenditionFormat(format)) throw new UnknownFormatError(format);

      const rendition = { bytes, label, format };
      const filePath = join(renditionDir, toRenditionFileName(label, now, format));

      const noteOutcome = (
        available: readonly LoggedPrinter[],
        deviceName: string | null,
        reason: string,
      ) => {
        try {
          mkdirSync(logDir, { recursive: true });
          appendPrintLog(
            join(logDir, 'print.log'),
            formatPrintLog({
              at: new Date().toISOString(),
              label,
              available,
              deviceName,
              preferred: process.env.POP_PRINTER_NAME,
              reason,
            }),
          );
        } catch {}
      };

      const noteFailure = (
        available: readonly LoggedPrinter[],
        deviceName: string | null,
        cause: unknown,
      ) => {
        try {
          mkdirSync(logDir, { recursive: true });
          appendPrintLog(
            join(logDir, 'print.log'),
            formatPrintLog({
              at: new Date().toISOString(),
              label,
              available,
              deviceName,
              preferred: process.env.POP_PRINTER_NAME,
              reason: reasonOf(cause),
            }),
          );
        } catch {}
      };

      await printer.print(rendition, { kind: 'file', filePath });

      const { choice, available } = await resolvePrinter(requestedPrinterName(printerName));

      if (choice.kind === 'none') {
        const error = new PrinterUnavailableError(
          available.map((printer) => printer.displayName ?? printer.name),
        );
        noteFailure(available, null, error);
        forgetPrinters();
        throw error;
      }

      const deviceName = choice.kind === 'named' ? choice.deviceName : undefined;

      try {
        await printer.print(rendition, { kind: 'printer', deviceName });
        noteOutcome(available, deviceName ?? '(OS 기본)', `보냄(${rendition.format})`);
      } catch (cause) {
        noteFailure(available, deviceName ?? '(OS 기본)', cause);
        forgetPrinters();
        throw cause;
      }

      return filePath;
    },
  );

  const labelMediaState = async (printerName: unknown) => {
    const { choice } = await resolvePrinter(requestedPrinterName(printerName));
    const device = choice.kind === 'named' ? choice.deviceName : undefined;
    const jobDir = join(stagingDir, `media-${String(Date.now())}`);
    mkdirSync(jobDir, { recursive: true });

    try {
      const state = await currentLabelMedia({
        device: device ?? process.env.POP_PRINTER_NAME,
        jobDir,
        host: labelPrintHost,
        fresh: true,
      });

      return {
        printer: choice.kind === 'none' ? null : (device ?? '(OS 기본)'),
        hasPrinter: choice.kind !== 'none' && rawPrinter !== undefined,
        ...state,
      };
    } finally {
      rmSync(jobDir, { force: true, recursive: true });
    }
  };

  ipcMain.handle('label-media:read', (_e, printerName?: unknown) => labelMediaState(printerName));

  ipcMain.handle('label-media:save', async (_e, value: unknown, printerName?: unknown) => {
    const settings = value === null ? null : parseLabelSettings(value);

    if (value !== null && settings === null)
      throw new Error('라벨지 설정 값이 범위를 벗어났습니다.');

    if (labelSettingsPath !== null) writeLabelSettings(labelSettingsPath, settings);
    driverMediaMemory.forget();

    return labelMediaState(printerName);
  });

  ipcMain.handle('label-media:calibrate', async (_e, printerName?: unknown) => {
    if (rawPrinter === undefined) throw new RawPrinterUnavailableError();

    const { choice } = await resolvePrinter(requestedPrinterName(printerName));

    if (choice.kind === 'none') throw new PrinterUnavailableError([]);

    const deviceName = choice.kind === 'named' ? choice.deviceName : undefined;
    const jobDir = join(stagingDir, `calibrate-${String(Date.now())}`);
    mkdirSync(jobDir, { recursive: true });

    try {
      const { media } = await currentLabelMedia({
        device: deviceName ?? process.env.POP_PRINTER_NAME,
        jobDir,
        host: labelPrintHost,
      });
      const dataPath = join(jobDir, 'calibrate.tspl');
      writeFileSync(dataPath, calibrationCommands(media), 'ascii');
      await rawPrinter.print({ dataPath, jobName: 'OMF 라벨지 보정', deviceName });
    } catch (cause) {
      forgetPrinters();
      throw cause;
    } finally {
      rmSync(jobDir, { force: true, recursive: true });
    }
  });

  const window = new BrowserWindow(
    createKioskWindowOptions({
      preloadPath: PRELOAD_PATH,
      isDev: IS_DEV,
      windowed: launch.windowed,
      workArea: screen.getPrimaryDisplay().workAreaSize,
    }),
  );
  printHost = window;

  if (launch.profile !== undefined) {
    const title = `${app.getName()} (${launch.profile})`;
    window.setTitle(title);
    window.on('page-title-updated', (event) => {
      event.preventDefault();
      window.setTitle(title);
    });
  }

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url, DEV_SERVER_URL ?? RENDERER_ORIGIN)) event.preventDefault();
  });

  await window.loadURL(DEV_SERVER_URL ?? RENDERER_ORIGIN);

  watchRenderer(window, (text) => {
    try {
      mkdirSync(logDir, { recursive: true });
      appendPrintLog(join(logDir, 'flow.log'), `${new Date().toISOString()} ${text}\n`);
    } catch {}
  });

  lockKiosk(window);
}

function watchRenderer(window: BrowserWindow, log: (text: string) => void): void {
  const contents = window.webContents;
  const recovery = createRendererRecovery({
    reload: () => {
      contents.reload();
    },
    loadHome: () => {
      void contents.loadURL(DEV_SERVER_URL ?? RENDERER_ORIGIN).catch(() => undefined);
    },
    killRenderer: () => {
      contents.forcefullyCrashRenderer();
    },
    isLeaving: () => leavingOnPurpose || window.isDestroyed(),
    log,
    killsHungRenderer: !IS_DEV,
  });

  contents.on('render-process-gone', (_event, details) => {
    recovery.processGone(details);
  });
  contents.on('unresponsive', recovery.hung);
  contents.on('responsive', recovery.responsive);
  contents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
    recovery.loadFailed({ errorCode, errorDescription, isMainFrame });
  });
  window.on('closed', recovery.stop);

  app.on('child-process-gone', (_event, details) => {
    log(
      `pop-shell event=child-process-gone type=${details.type} reason=${details.reason} exitCode=${String(details.exitCode)}`,
    );
  });
  process.on('uncaughtException', (error) => {
    console.error(error);
    log(`pop-shell event=main-uncaught-exception reason=${reasonOf(error)}`);
  });
  process.on('unhandledRejection', (cause) => {
    console.error(cause);
    log(`pop-shell event=main-unhandled-rejection reason=${reasonOf(cause)}`);
  });
}

let leavingOnPurpose = false;

app.on('before-quit', () => {
  leavingOnPurpose = true;
});

function lockKiosk(window: BrowserWindow): void {
  if (launch.windowed) return;
  if (!shouldLockKiosk({ isDev: IS_DEV, override: process.env.POP_KIOSK_LOCK })) return;

  window.webContents.on('before-input-event', (event, input) => {
    if (isMaintenanceExit(input)) {
      app.quit();

      return;
    }

    if (isBlockedKey(input)) event.preventDefault();
  });

  Menu.setApplicationMenu(null);

  window.on('close', (event) => {
    if (!leavingOnPurpose) event.preventDefault();
  });

  window.on('session-end', () => {
    leavingOnPurpose = true;
  });

  window.setFullScreen(true);
  window.setKiosk(true);

  window.on('leave-full-screen', () => {
    if (window.isDestroyed()) return;
    if (leavingOnPurpose) return;

    window.setFullScreen(true);
    window.setKiosk(true);
  });

  window.setAlwaysOnTop(true, 'screen-saver');
  window.on('blur', () => {
    if (leavingOnPurpose) return;
    if (window.isDestroyed()) return;

    window.focus();
  });
}

app.on('window-all-closed', () => app.quit());

async function runLabelCommand(command: LabelCommand): Promise<string> {
  if (process.platform !== 'win32') throw new RawPrinterUnavailableError();

  const jobDir = join(app.getPath('temp'), 'omf-pop-print', `label-${String(Date.now())}`);
  mkdirSync(jobDir, { recursive: true });

  if (command.source.kind === 'list') {
    const listed = await runPrintScript(
      join(jobDir, 'list-printers.ps1'),
      buildListPrintersScript(),
      rawPrintScriptArgs,
    );
    rmSync(jobDir, { force: true, recursive: true });

    return `이 단말의 프린터\n${listed.trim()}`;
  }

  const target = command.printerName ?? process.env.POP_PRINTER_NAME;
  const printer = createRawPrinter(target);

  if (printer === undefined) throw new RawPrinterUnavailableError();

  const tspl =
    command.source.kind === 'sample'
      ? sampleLabel(command.source.label)
      : buildLabelFromFields(readJsonFile(command.source.path));

  const dataPath = join(jobDir, 'label.prn');
  writeFileSync(dataPath, tspl, 'ascii');

  try {
    await printer.print({ dataPath, jobName: 'POP 라벨' });
  } finally {
    rmSync(jobDir, { force: true, recursive: true });
  }

  return `라벨을 보냈습니다 → ${target ?? 'OS 기본 프린터'}`;
}

function launchDetached({ file, args }: LaunchCommand): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (error) => {
      if (error === null) resolve();
      else reject(error);
    });
  });
}

function start(): void {
  let command: LabelCommand | undefined;

  try {
    launch = parseLaunchProfile(process.argv);
  } catch (error: unknown) {
    sayAndExit(reasonOf(error), 2);

    return;
  }
  if (launch.profile !== undefined) {
    app.setPath(
      'userData',
      join(app.getPath('appData'), profileFolderName(app.getName(), launch.profile)),
    );
  }

  try {
    command = parseLabelCommand(process.argv);
  } catch (error: unknown) {
    sayAndExit(reasonOf(error), 2);

    return;
  }

  if (command === undefined) {
    main().catch((error: unknown) => {
      const detail =
        error instanceof Error ? `${error.message}\n\n${error.stack ?? ''}` : String(error);
      console.error('POP 셸 기동 실패:', error);
      if (app.isReady()) dialog.showErrorBox('POP 셸을 시작할 수 없습니다', detail);
      app.exit(1);
    });

    return;
  }

  runLabelCommand(command).then(
    (said) => {
      sayAndExit(said, 0);
    },
    (error: unknown) => {
      sayAndExit(reasonOf(error), 1);
    },
  );
}

const LABEL_LOG = 'omf-pop-label.log';

function sayAndExit(message: string, code: number): void {
  const path = join(app.getPath('temp'), LABEL_LOG);

  process.stdout.write(`${message}\n`);

  try {
    writeFileSync(path, `${new Date().toISOString()}  ${message}\n`, 'utf8');
  } catch {}

  app.exit(code);
}

start();
