/**
 * Electron 메인 진입점 — 배선만 한다.
 *
 * 판단이 들어가는 로직은 전부 옆 모듈에 있고 거기서 감지기로 잰다:
 * `window-options` · `renderer-path` · `file-blob-store` · `secure-store` · `local-db` · `print`.
 * 이 파일이 얇아야 「Electron을 띄워야만 확인 가능한 부분」이 작아진다.
 */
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
  buildPrintScript,
  parseDefaultPrinterName,
  printScriptArgs,
} from './windows-print';
import { resolveRendererPath } from './renderer-path';
import {
  DEFAULT_PRINT_TIMEOUT_MS,
  type PrintPage,
  type PrinterChoice,
  createSilentPrinter,
  requestedPrinterName,
  resolveTerminalPrinter,
} from './silent-print';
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

// ⚠ `import.meta.url`을 쓰지 않는다 — 이 파일은 CJS로 번들되고(Electron preload가 ESM을
// 안정적으로 받지 않는다) CJS 출력에서 `import.meta`는 비어 있다. 비면 preload·renderer
// 경로가 조용히 어긋나 창이 빈 화면으로 뜬다.
const RENDERER_DIR = join(__dirname, '../renderer');
const PRELOAD_PATH = join(__dirname, '../preload/index.cjs');
/** 어디를 띄울지. 주면 개발 서버를 물고, 없으면 번들된 렌더러를 띄운다. */
const DEV_SERVER_URL = process.env.POP_DEV_SERVER_URL;

/**
 * 어떤 빌드인지. **「개발 서버를 물었는가」와 축이 다르다.**
 *
 * 한 값에 묶었더니 `pnpm dev`(개발 서버 없이 번들을 띄우는 정상 사용법)가 배포본으로
 * 판정돼, 개발 PC에 자동 실행 항목을 등록하고 개발자도구는 잠갔다 — 의도와 정반대였다.
 *
 * ⚠ `app.isPackaged`는 **실행 파일 이름**이 `electron`/`electron.exe`인지로 판정한다.
 *   `package.json`의 `productName`·`executableName`을 `electron`으로 두면 **배포본이
 *   개발본으로 판정돼 현장 단말의 개발자도구가 열린다.** 배포본을 띄워야만 드러나는
 *   축이라 감지기로 잡히지 않는다 — 그 이름을 바꿀 때 이 주석을 함께 본다.
 */
const IS_DEV = !app.isPackaged;

/**
 * 가상 라벨 프린터를 켰는가 — **개발본에서 `POP_MOCK_PRINTER` 를 줄 때만**(`mock-printer` 머리말).
 * 켜면 OS 프린터 목록 대신 가상 프린터 한 대를 보이고, 라벨 바이트는 파일로만 받는다.
 */
const MOCK_PRINTER = isMockPrinterEnabled({ isDev: IS_DEV, flag: process.env.POP_MOCK_PRINTER });

/**
 * 렌더러를 `file://`이 아니라 자체 스킴으로 띄운다.
 *
 * 웹 빌드의 자산 참조가 `/assets/...` 절대 경로다. `file://`에서 그 경로는 **디스크 루트**를
 * 가리켜 스크립트가 조용히 로드되지 않는다 — 창은 뜨고 `did-fail-load`도 안 나는데 화면만
 * 빈 채로 남는다(실측). 오리진이 있는 스킴으로 띄우면 절대 경로가 렌더러 폴더 기준으로 풀린다.
 *
 * ⛔ 대안이었던 「apps/web의 vite `base`를 상대 경로로 바꾸기」는 쓰지 않는다 — 그 빌드는
 *    관리웹도 함께 쓰므로 POP 사정으로 남의 산출물을 바꾸게 된다.
 */
const APP_SCHEME = 'pop';
const RENDERER_ORIGIN = `${APP_SCHEME}://app`;

// 스킴 특권은 앱이 준비되기 **전에** 등록해야 한다. 늦으면 fetch·모듈 로딩이 막힌다.
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/**
 * 백엔드 원점 — 셸이 `/api` 요청을 대신 보낼 곳(`api-relay`).
 *
 * ⚠ **기본은 꺼짐이다.** 값이 없으면 중계가 서지 않고, 화면이 절대 주소를 그대로 부르던
 *   지금까지의 동작이 남는다. 값은 굽는 사람이 `POP_API_TARGET` 으로 준다.
 */
const BUILD_API_TARGET = normalizeTarget(process.env.POP_API_TARGET);

/**
 * 지금 중계가 보내는 원점 — 처음 값은 굽는 값이고, 설정 탭에서 바꾼 주소가 있으면 켤 때 그것으로 바꾼다
 * (`server-target` · 사용자 지시 2026-12-04). 요청마다 읽으므로 켜는 중에 바뀌어도 다음 요청부터 따른다.
 */
let apiTarget = BUILD_API_TARGET;
let serverTargetPath: string | null = null;
/** 검증용 실행 옵션(`launch-profile`). `start()` 가 창을 띄우기 전에 정한다. */
let launch: LaunchProfile = { windowed: false };

function registerRendererProtocol(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const { pathname, search } = new URL(request.url);

    /*
     * ⛔ **중계 실패를 «응답»으로 바꾸지 않는다.** 아래 `catch` 는 무엇이든 500 으로 만드는데,
     *    백엔드가 꺼져 있어 중계가 던진 것까지 500 이 되면 화면은 **서버가 답한 것으로** 읽고
     *    「이 토큰은 더 이상 쓸 수 없습니다」를 말한다 — 닿지 못한 것과 거절당한 것을 가르려고
     *    만든 갈래가 바로 이 자리에서 무너진다(리뷰 2회차 지적).
     *
     * ⭐ 던진 채로 두면 화면의 fetch 가 실패하고 「서버에 연결하지 못했습니다」로 간다.
     *    그래서 이 분기는 `try` **밖**에 있다 — 옮기면 그 구분이 조용히 사라진다.
     */
    if (shouldRelay(pathname, apiTarget)) {
      return await relayToApi(net.fetch, apiTarget, request, pathname, search);
    }

    try {
      const resolved = resolveRendererPath({ rendererDir: RENDERER_DIR, pathname, existsSync });

      if (resolved.kind === 'forbidden') return new Response('forbidden', { status: 403 });
      if (resolved.kind === 'not-found') return new Response('not found', { status: 404 });
      return await net.fetch(pathToFileURL(resolved.path).toString());
    } catch (error) {
      // 핸들러가 rejection으로 끝나면 렌더러에는 정체 불명의 로드 실패로만 보인다.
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

/**
 * 인쇄용 숨은 창. **작업마다 새로 열고 끝나면 닫는다** — 하나를 계속 쓰면 앞 출력물이 남아
 * 다음 인쇄에 섞인다.
 *
 * ⛔ 키오스크 창의 옵션을 물려받지 않는다. 이 창은 사람에게 보이지 않고 우리가 방금 떨어뜨린
 *    임시 파일 하나만 띄운다 — 통로를 더 열 이유가 없다.
 */
/**
 * 인쇄용 창을 놓는 자리 — **화면 밖.**
 *
 * ⛔ **`show: false` 로만 두지 않는다.** 창을 한 번도 보여 주지 않으면 Windows 에서 인쇄 결과가
 *    **백지로 나간다** — 파일로 뜨는 경로(`printToPDF`)는 멀쩡한데 인쇄 경로만 빈다. 둘이 쓰는
 *    그림이 다르기 때문이다(실측 — 라벨이 급지는 되는데 아무것도 찍히지 않았고, 앱은 인쇄를
 *    성공으로 끝냈다).
 *
 * ⚠ 그래서 **보여 주되 화면 밖에 둔다.** 작업자 눈에는 아무것도 보이지 않고, 엔진에는
 *   「보이는 창」이라 제대로 그린다. 키오스크 창을 가리지 않도록 초점도 가져가지 않는다.
 */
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
    /*
     * ⛔ **숨은 창도 그리게 둔다.** 이 값을 끄면 창은 뜨는데 화면을 한 번도 그리지 않는다.
     *    사람에게 안 보이는 것과 그리지 않는 것은 다른 축이다.
     */
    paintWhenInitiallyHidden: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
      /* 보이지 않는 창은 기본으로 그리기를 늦춘다 — 인쇄 직전에 그것이 백지가 된다. */
      backgroundThrottling: false,
    },
  });

  /*
   * ⛔ 이 창은 우리가 방금 떨어뜨린 파일 하나만 띄운다. 서버가 보낸 바이트를 그리는 자리라,
   *    키오스크 창과 같은 두 빗장을 여기에도 건다 — 새 창을 열지 못하게 하고 다른 곳으로
   *    옮겨 가지 못하게 한다.
   */
  page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  return {
    load: async (url) => {
      page.webContents.on('will-navigate', (event, target) => {
        if (target !== url) event.preventDefault();
      });
      await page.loadURL(url);

      /*
       * ⭐ **인쇄 전에 창을 화면에 올린다.** 초점은 가져가지 않는다(`showInactive`) — 작업자가
       *    보던 화면이 뺏기면 안 된다. 자리는 화면 밖이라 보이지 않는다.
       */
      page.showInactive();

      /*
       * ⭐ **다 그려진 것을 확인하고 나서 인쇄한다.** 문서 로딩이 끝난 것과 그림이 화면에
       *    올라간 것은 다르다 — 로딩만 보고 인쇄하면 종이가 백지로 나온다. 그림의 디코딩이
       *    끝나기를 기다리고, 화면 갱신을 두 번 넘긴 뒤에 넘어간다.
       */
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
            /* ⭐ 지정이 없으면 **항목 자체를 싣지 않는다** — 그래야 OS 기본으로 간다. */
            ...(deviceName === undefined ? {} : { deviceName }),
            /*
             * ⚠ **여백을 두지 않는다.** 라벨은 대지 크기가 곧 인쇄 영역이라, 기본 여백이
             *   들어가면 그림이 줄어 바코드 폭이 규격을 벗어난다.
             * ⛔ 배경은 찍지 않는다 — 브라우저 엔진이 이미지 문서에 깔아 주는 바탕색이
             *   라벨 전면을 덮는다.
             */
            margins: { marginType: 'none' },
            printBackground: false,
          },
          (success, reason) => {
            /* 취소도 실패로 다룬다 — 종이가 안 나온 것을 성공으로 두지 않는다(공유계약 F-6). */
            if (success) resolve();
            else reject(new Error(reason === '' ? '인쇄가 완료되지 않았다' : reason));
          },
        );
      }),
    close: () => page.destroy(),
  };
}

/**
 * 스크립트를 파일로 두고 PowerShell 로 부른다. 그림 인쇄와 라벨 인쇄가 같은 방식을 쓴다.
 *
 * ⛔ **자식에게도 같은 상한을 건다.** 바깥 상한은 약속만 끊고 프로세스는 계속 산다 — 인쇄가
 *    매달릴 때마다 하나씩 남고, 남은 것이 임시 파일을 잡아 정리도 실패한다. 며칠씩 켜 두는
 *    단말에서 쌓인다.
 */
async function runPrintScript(
  scriptPath: string,
  script: string,
  args: (path: string) => string[],
): Promise<string> {
  mkdirSync(join(scriptPath, '..'), { recursive: true });
  /*
   * ⚠ **BOM 을 붙여 쓴다.** PowerShell 5.1 은 표식이 없는 `.ps1` 을 ANSI 로 읽어 한글이
   *   깨진다 — 작업 이름이 한글이라 대기열에 깨진 이름이 남고, 사유 문장도 못 읽게 된다.
   */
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

        /* 상한에 걸려 끊긴 것은 사유가 비어 온다 — 무슨 일이었는지 말해 준다. */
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

/** 사람이 손으로 적은 값 파일. BOM 처리는 `label-command` 가 안다. */
const readJsonFile = (path: string): unknown => parseHandWrittenJson(readFileSync(path, 'utf8'));

/**
 * 대기열의 RAW 자리로 제어 명령을 보내는 길(#831).
 *
 * ⚠ **이름을 주지 않으면 OS 기본 프린터로 간다.** 어느 것이 기본인지는 윈도가 알고, 우리가
 *   목록에서 알아내려다 있지도 않은 항목을 읽어 전부 막은 적이 있다(`silent-print.ts` 실측).
 * ⚠ 개발 기계(mac 등)에는 PowerShell 도 이 대기열도 없다.
 */
/**
 * 드라이버에 설정된 용지 크기를 읽어 온다. **못 읽으면 `null`** — 부르는 쪽이 물러선다.
 *
 * ⚠ 한 장 뽑을 때마다 묻는다. 현장에서 라벨지를 갈고 프린터 설정만 바꾼 뒤 앱을 다시 켜지
 *   않는 일이 잦아, 기동 시 한 번만 읽어 두면 그때부터 어긋난다.
 */
async function probeMedia(
  deviceName: string | undefined,
  jobDir: string,
  host?: PrintHost,
): Promise<{ widthMm: number; heightMm: number } | null> {
  if (process.platform !== 'win32') return null;

  try {
    /* 떠 있는 도우미가 있으면 그쪽에 묻는다 — 장마다 PowerShell 을 띄우지 않는다. */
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
    /* 못 물어본 것이 인쇄를 막지 않는다 — 설정값·기본값으로 간다. */
    return null;
  }
}

/**
 * 라벨 인쇄 도우미(계속 떠 있는 PowerShell) — 단말에 하나. 스크립트는 처음 띄울 때 `dir` 에 쓴다.
 * ⚠ BOM 을 붙여 쓴다 — `runPrintScript` 와 같은 까닭(PowerShell 5.1 의 ANSI 읽기).
 */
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

/**
 * 드라이버가 알려 준 용지 크기 기억 — 인쇄와 라벨지 설정 창이 함께 쓴다(프린터마다 1분).
 * 묻는 데 작업마다 1초 남짓 걸렸다(현장 실측 2026-11-23).
 */
const driverMediaMemory = createMediaMemory(60_000);

/** 라벨지 설정 파일(`label-settings`). `main()` 이 정한다 — 명령줄 인쇄처럼 정하기 전이면 저장한 값 없이 간다. */
let labelSettingsPath: string | null = null;

/** 드라이버 용지 크기. `fresh` 면 기억을 쓰지 않고 새로 묻는다(라벨지 설정 창을 열 때). */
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

/**
 * 지금 쓸 용지 설정 — 라벨지 설정 창 저장값 → 단말 환경값 → 드라이버 → 라벨이 적은 `SIZE` → 기본(`label-settings`).
 *
 * ⚠ **라벨이 적은 크기를 드라이버보다 앞세우지 않는다.** 그렇게 바꿨더니 현장에서 그리는 자리가 전부 틀어졌다
 *   (2026-11-24) — 좌표는 드라이버 크기를 `SIZE` 로 보낸 채 실기에서 맞췄다.
 */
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
  /** 보낼 라벨 명령 — 있으면 그 `SIZE` 를 마지막 대안으로 쓴다. */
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
  /* 맥은 CUPS 의 `lp -o raw` 로 보낸다(`mac-raw-print`) — 검증용. 현장 단말은 Windows 길이다. */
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
      /*
       * ⭐ **보내기 «직전»에 용지 설정을 이 단말의 것으로 갈아 끼운다**(`label-media`).
       *
       * 서버는 그 단말에 무엇이 걸려 있는지 모른다 — 대지·갭이 어긋나면 프린터가 다음 장의
       * 경계를 못 찾아 **용지를 밀다가 선다**(실기 실측 2026-09-08). 글자·바코드는 손대지
       * 않는다 — 바꾸는 것은 용지 줄뿐이다.
       */
      /*
       * ⭐ **용지 설정은 인쇄할 때마다 새로 정한다**(`currentLabelMedia`) — 라벨지 설정 창에서 저장하면 다음 장부터
       *    바로 따른다(사용자 지시 2026-11-24 「런타임 중에 설정을 변경」).
       */
      const commands = readFileSync(dataPath, 'latin1');
      const { media } = await currentLabelMedia({
        device: deviceName ?? fallbackName,
        jobDir: join(dataPath, '..'),
        host,
        commands,
      });
      /*
       * ⛔ **`ascii` 로 읽고 쓰지 않는다.** Node 의 `ascii` 는 바이트마다 최상위 비트를
       *    떨어뜨린다 — 서버가 보낸 명령에 한글이나 코드페이지 바이트가 한 자라도 섞이면
       *    프린터로 나가는 파일에서 그 자리가 «다른 글자»가 된다(리뷰 지적 2026-09-08).
       *    `latin1` 은 바이트를 그대로 옮긴다. 지금은 목이 ASCII 만 내려 드러나지 않지만,
       *    실제 서버가 명령형 렌디션을 내려 주는 순간 재현된다.
       */
      const sent = applyLabelMedia(commands, media);
      writeFileSync(dataPath, sent, 'latin1');

      /*
       * ⭐ 떠 있는 도우미로 보낸다 — 장마다 PowerShell 을 띄우고 C# 을 컴파일하던 것이 느린 까닭이었다.
       * 도우미가 죽었거나 없을 때만(`PrintHostDownError`) 종전 길로 물러선다. 작업이 실패한 것은 그대로 실패다 —
       * 다른 길로 다시 보내면 라벨이 두 장 나올 수 있다.
       */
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
          /* 작업이 준 이름이 먼저다. 없으면 기동 시 지정값, 그것도 없으면 OS 기본이다. */
          buildRawPrintScript({ dataPath, deviceName: deviceName ?? fallbackName, jobName }),
          rawPrintScriptArgs,
        );
      } catch (cause) {
        /* 기억한 용지 크기가 틀렸을 수 있다 — 다음 작업은 드라이버에 새로 묻는다. */
        driverMediaMemory.forget();
        throw cause;
      }
    },
  };
}

/**
 * **이 단말의 기본 프린터 이름**. 알아내지 못하면 `null` 이다(#1098).
 *
 * ⭐ **알아낸 이름은 기록에 남기려고 쓴다.** 이름을 싣지 않아도 인쇄는 같은 곳으로 가지만,
 *    그때 기록에는 「(OS 기본)」만 남아 **어느 장치로 갔는지 나중에 알 수 없다** — 라벨이 안
 *    나온 날 그 줄이 유일한 단서다.
 *
 * ⚠ **오래 들고 있지 않는다.** 현장에서 기본 프린터를 바꾸는 일이 있다 — 부르는 쪽(`resolvePrinter`)이
 *    1분만 기억하고, 인쇄가 실패하면 바로 버린다(사용자 지시 2026-11-23).
 *
 * ⚠ Windows 밖에서는 묻지 않는다 — 개발 기계에는 이 길이 없고, 엔진 경로가 알아서 간다.
 */
async function readDefaultPrinterName(
  scratchDir: string,
  host?: PrintHost,
): Promise<string | null> {
  if (process.platform !== 'win32') return null;

  /* 떠 있는 도우미가 있으면 그쪽에 묻는다 — 작업마다 PowerShell 을 새로 띄우지 않는다(현장 실측 2026-11-23). */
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
    /* 못 물어본 것이 인쇄를 막지 않는다 — 이름 없이 보내면 OS 가 같은 곳으로 보낸다. */
    return null;
  }
}

/**
 * Windows 단말의 인쇄 — **OS 의 그림 인쇄에 맡긴다**(`windows-print` 머리말).
 *
 * ⚠ 개발 기계(mac 등)에는 이 길이 없다. 거기서는 엔진 경로를 그대로 쓴다.
 */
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
    // 쓰다 만 파일이면 열기가 던진다. 여기서 멈추면 창이 아예 뜨지 않아 현장에서 복구할
    // 방법이 없다 — 손상본을 옆에 남기고 빈 DB로 계속 간다.
    if (existing !== undefined) renameSync(dbPath, `${dbPath}.corrupt-${process.pid}`);
    console.error('로컬 저장소를 열 수 없어 새로 만든다:', error);
    return new LocalDb(new SQL.Database() as unknown as SqlDatabase);
  }
}

/** 원자적으로 내린다 — 쓰는 도중 전원이 끊겨도 이전 파일이 남는다. */
function persist(db: LocalDb, dbPath: string): void {
  const temporary = `${dbPath}.tmp`;
  writeFileSync(temporary, db.export());
  renameSync(temporary, dbPath);
}

async function main(): Promise<void> {
  await app.whenReady();
  registerRendererProtocol();

  // 현장 단말은 켜면 바로 이 앱이어야 한다(#441 「OS 부팅 시 자동 실행」).
  // 개발 중에는 걸지 않는다 — 개발 PC의 로그인 항목을 건드리지 않기 위해서다.
  // 검증용으로 띄운 것(`--profile` · `--window`)은 로그인 항목을 건드리지 않는다.
  if (!IS_DEV && launch.profile === undefined && !launch.windowed) {
    app.setLoginItemSettings({ openAtLogin: true });
  }

  const userData = app.getPath('userData');
  /* 라벨지 설정 창이 저장하는 값 — 인쇄할 때마다 읽는다(`label-settings`). */
  labelSettingsPath = join(userData, 'label-settings.json');
  /* 설정 탭에서 바꾼 서버 주소 — 있으면 굽는 값 대신 쓴다(`server-target`). */
  serverTargetPath = join(userData, 'server-target.json');
  apiTarget = serverTargetState(
    BUILD_API_TARGET,
    readServerTarget(serverTargetPath, BUILD_API_TARGET),
  ).target;
  const secureStore = new SecureStore(safeStorage, createFileBlobStore(join(userData, 'secure')));
  const dbPath = join(userData, 'pop.sqlite');
  const localDb = await openLocalDb(dbPath);
  const renditionDir = join(userData, 'renditions');
  /** 인쇄 진단 기록이 앉는 자리. 사람이 파일로 읽는다. */
  const logDir = join(userData, 'logs');
  /* 프로필마다 인쇄 작업 자리를 나눈다 — 한 PC 에 두 대를 띄워도 서로의 파일을 치우지 않게. */
  const stagingDir = join(
    app.getPath('temp'),
    launch.profile === undefined ? 'omf-pop-print' : `omf-pop-print-${launch.profile}`,
  );
  const mockSpoolDir = join(userData, 'mock-printer');
  /* 라벨 인쇄 도우미는 Windows 에서만 — 미리 띄워 첫 장도 빠르게, 끝날 때 닫는다. */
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
        /*
         * 작업마다 **폴더 하나**를 쓴다 — 감싸는 문서와 그림이 같은 자리에 있어야 상대 경로로
         * 이어진다. 이름은 겹치지 않기만 하면 된다(사람이 읽는 이름은 `renditions/` 쪽이 갖는다).
         */
        const jobDir = join(stagingDir, `${String(Date.now())}-${String(process.hrtime.bigint())}`);
        mkdirSync(jobDir, { recursive: true });
        writeFileSync(join(jobDir, labelFileName(format)), bytes);

        /*
         * ⚠ **PDF 는 감싸지 않는다.** 성적서·보고서는 이미 쪽이 나뉜 문서이고, 그것을 이미지처럼
         *   대지에 채우면 첫 쪽만 늘어난다. 그 형식은 엔진의 문서 보기에 그대로 맡긴다.
         */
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

  /**
   * 어느 프린터로 보내는가. **창이 선 뒤에야 물어볼 수 있다** — 프린터 목록은 `webContents`
   * 가 준다. 인쇄는 사람이 화면을 조작한 뒤에 일어나므로 그때는 이미 서 있다.
   *
   * ⚠ 매번 다시 묻는다. 현장에서 프린터를 갈아 끼우거나 껐다 켜는 일이 있어, 기동 시점의
   *   목록을 들고 있으면 사라진 장치로 계속 보낸다.
   */
  let printHost: BrowserWindow | null = null;
  /*
   * 프린터 목록 · 기본 프린터 기억(사용자 지시 2026-11-23) — 작업마다 묻던 것이 1.3초씩 걸렸다(현장 실측).
   * ⚠ 1분만 들고, 인쇄가 실패하면 바로 버린다 — 현장에서 프린터를 갈아 끼우거나 기본을 바꿔도 따라간다.
   * 머리의 프린터 고르기 창(`printers:list`)은 늘 새로 묻는다.
   */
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

    /*
     * ⭐ **여기서 하는 일은 «구해 넘기는 것» 뿐이다.** 어디로 보낼지의 판정은 전부
     *    `resolveTerminalPrinter` 가 갖는다 — 이 자리에 판정을 조금이라도 남기면 시험이 닿지
     *    않는 틈이 다시 생긴다(독립 검증 지적 2026-09-12).
     *
     * ⚠ **매번 다시 묻는다.** 현장에서 프린터를 갈아 끼우거나 기본 프린터를 바꾸는 일이 있어,
     *   기동 시점의 값을 들고 있으면 사라진 장치로 계속 보낸다.
     */
    if (MOCK_PRINTER) {
      /* 가상 프린터를 켰으면 OS 목록을 읽지 않는다 — 진짜 장치가 골라질 길을 닫는다. */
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

  // 대기열이 사라지면 현장 실적이 사라진다. 창을 만들기 **전에** 등록한다 —
  // 창 생성이나 로드가 실패해도 이미 걸려 있어야 그 세션의 기록이 남는다.
  app.on('before-quit', () => persist(localDb, dbPath));

  // 통로는 contextBridge 하나뿐이다(preload 참조). 여기 등록한 채널 밖으로는 아무것도 열지 않는다.
  /*
   * 이 단말에 붙어 있는 프린터. **화면 머리에 실제 이름을 보이려고 연다**(사용자 지시
   * 2026-09-08).
   *
   * ⚠ **계약은 이 목록을 서버가 갖는 것으로 적고 있다**(`/app/printers`). 그런데 그 경로가
   *   아직 서버에 없어, 화면이 계약 예시의 「샘플 라벨 프린터 A」를 그대로 보였다 — 단말에
   *   프린터가 하나도 없어도 「대기 중」이라 말하고, 눌러도 아무 데서도 나오지 않았다.
   *
   * ⛔ **여기서 상태를 지어내지 않는다.** 우리가 아는 것은 「등록돼 있다」와 「어디로 보낼
   *    것인가」뿐이다. 프린터가 켜졌는지 종이가 있는지는 모른다 — 화면이 그 이상을 말하지
   *    않게 아는 것만 넘긴다.
   */
  ipcMain.handle('printers:list', async () => {
    const { choice, available } = await resolvePrinter(undefined, true);

    return {
      printers: available,
      target: choice.kind === 'named' ? choice.deviceName : null,
    };
  });

  /*
   * 화면이 **어떤 형식을 받아야 찍을 수 있는지** 고르는 근거. 명령형(RAW) 길이 없는 셸에
   * `tspl` 을 받아 두면 인쇄 단계에서 멎고 라벨을 붙일 수 없다(WIP-CHAIN-01 D6).
   *
   * ⭐ 판정은 **인쇄가 실제로 쓰는 것과 같은 값**을 본다 — 같은 `rawPrinter` 가 없으면 없는 것이다.
   *   플랫폼 이름을 화면이 따로 따지지 않게 해, 조건이 바뀌어도 여기 한 곳만 움직인다.
   */
  /* `selectable` — `rendition:save` 가 작업마다 고른 프린터를 받는다(2단계 검증 2026-10-16). 옛 설치본에는 없다. */
  ipcMain.handle('printers:capabilities', () => ({
    raw: rawPrinter !== undefined,
    selectable: true,
  }));

  /*
   * 화면 맨 위 줄 [종료](POP 통일 시안 #295 규칙 17) — 확인 창을 거친 뒤 앱을 끝낸다. `app.quit()` 은
   * `before-quit` 을 거치므로 대기열 저장(persist)과 키오스크 빗장 풀기가 정상 종료와 같다.
   */
  ipcMain.handle('app:quit', () => {
    app.quit();
  });

  /*
   * 생산 작업 진단 기록 — 화면이 본 작업지시 진척을 LOT 이 바뀔 때마다 한 줄씩 남긴다(마감 버튼이 늦게 선 버그 추적).
   * 키오스크에는 개발자도구가 없어 이 파일이 화면이 무엇을 보고 있었는지 아는 자리다. 크기 상한은 인쇄 기록과 같다.
   */
  ipcMain.handle('diag:append', (_event, line: unknown) => {
    if (typeof line !== 'string' || line.length === 0) return;
    try {
      mkdirSync(logDir, { recursive: true });
      appendPrintLog(join(logDir, 'flow.log'), `${line.slice(0, 2000)}\n`);
    } catch {
      /* 기록을 남기지 못한 것이 작업을 막지 않는다. */
    }
  });

  /*
   * 설정 탭 › 서버 연결(사용자 지시 2026-12-04). 저장하면 앱을 다시 띄운다 — 단말 등록 확인부터 새 서버로
   * 다시 시작해야 옛 서버의 화면 자료가 남지 않는다.
   */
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

  ipcMain.handle('device-token:get', () => secureStore.get());
  ipcMain.handle('device-token:set', (_e, value: string) => secureStore.set(value));
  ipcMain.handle('cache:get', (_e, key: string) => localDb.getCache(key));
  ipcMain.handle('cache:put', (_e, key: string, value: string, at: string) =>
    localDb.putCache(key, value, at),
  );
  // 대기열은 쓰는 시점마다 내린다. 현장의 현실적 실패는 정상 종료가 아니라 전원 차단이고,
  // `before-quit` 하나에만 걸어 두면 그 순간의 실적이 통째로 사라진다.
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

  // ⛔ 출력 경로는 **메인이 소유한다.** 렌더러가 준 경로에 그대로 쓰면 임의 위치에
  //    파일을 만들 수 있다. 렌더러는 이름과 형식만 넘긴다.
  //
  // ⛔ **형식은 서버가 정한다** — `rendition?format=png|pdf`(라벨은 이미지, 성적서는 문서).
  //    셸은 받은 것을 그대로 쓰고 확장자만 맞춘다. 내용을 다시 만들지 않는다(설계 결정 18 —
  //    클라이언트가 레이아웃을 그리면 단말마다 출력물이 달라진다).
  // 인쇄 없이 **파일로만** 남긴다(사용자 지시 2026-09-17). 종이는 TSPL 로 나가는 라벨의
  // 그림을 단말에 함께 남겨, 무엇이 찍혔어야 하는지 사람이 열어 볼 수 있게 한다.
  //
  // ⛔ 경로는 `rendition:save` 와 같이 메인이 정한다. 형식·내용 검사도 같은 `printer.print` 를 탄다.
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
      // 형식은 파일 경로 계산에 들어간다 — 아는 값인지 경계에서 막는다.
      if (!isRenditionFormat(format)) throw new UnknownFormatError(format);

      const rendition = { bytes, label, format };
      const filePath = join(renditionDir, toRenditionFileName(label, now, format));

      /*
       * ⛔ 화면에는 기술 사유를 보이지 않는다(사용자 지시). 그래도 사유를 버리지는 않는다 —
       *    키오스크에는 개발자도구가 없어 이 파일이 무슨 일이 났는지 아는 유일한 자리다.
       */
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
        } catch {
          /* 기록을 남기지 못한 것이 인쇄를 막지 않는다. */
        }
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
        } catch {
          /* 기록을 남기지 못한 것이 인쇄 실패를 덮지 않는다 — 원인은 아래에서 그대로 던진다. */
        }
      };

      /*
       * ⭐ **기록을 먼저 남기고 인쇄한다.** 인쇄가 실패해도 서버가 그려 준 것은 단말에 남아,
       *    현장에서 무엇이 나왔어야 하는지 확인할 수 있다. 순서를 뒤집으면 프린터가 죽은 날의
       *    출력물이 아무 데도 남지 않는다.
       */
      await printer.print(rendition, { kind: 'file', filePath });

      /* 화면이 고른 프린터가 있으면 그것이 먼저다. 없으면 지금까지와 같다(기동 시 지정값 → OS 기본). */
      const { choice, available } = await resolvePrinter(requestedPrinterName(printerName));

      /* ⛔ 보낼 곳이 없는 것을 성공으로 두지 않는다(공유계약 F-6) — 화면이 인쇄 실패로 낸다. */
      if (choice.kind === 'none') {
        const error = new PrinterUnavailableError(
          available.map((printer) => printer.displayName ?? printer.name),
        );
        noteFailure(available, null, error);
        /* 기억한 프린터가 틀렸을 수 있다 — 다음 작업은 새로 묻는다. */
        forgetPrinters();
        throw error;
      }

      /* 지정이 없으면 장치를 싣지 않는다 — 받는 쪽이 OS 기본으로 보낸다. */
      const deviceName = choice.kind === 'named' ? choice.deviceName : undefined;

      try {
        await printer.print(rendition, { kind: 'printer', deviceName });
        /*
         * ⭐ **성공도 남긴다**(사용자 지시 2026-09-08). 「아무 일도 안 일어난다」를 가리려면
         *    «보내기는 했는가»부터 알아야 하는데, 실패만 남기면 그 줄이 아예 없는 것과
         *    보낸 적 없는 것이 구분되지 않는다. 키오스크에는 개발자도구가 없다.
         */
        noteOutcome(available, deviceName ?? '(OS 기본)', `보냄(${rendition.format})`);
      } catch (cause) {
        noteFailure(available, deviceName ?? '(OS 기본)', cause);
        /* 기억한 프린터가 틀렸을 수 있다 — 다음 작업은 새로 묻는다. */
        forgetPrinters();
        throw cause;
      }

      return filePath;
    },
  );

  /*
   * 라벨지 설정 창(톱니 설정 → 라벨지 설정) — 숨은 단축키(Ctrl+Alt+G 보정 · Ctrl+Alt+P 견본)를 대신한다
   * (사용자 지시 2026-11-24). ⛔ 서버를 부르지 않는다 — 단말에 걸린 라벨지의 일이다.
   *
   * 화면이 고른 프린터 이름(`printerName`)을 받아, 실제 인쇄와 같은 프린터의 드라이버에 묻는다.
   */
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

    /* ⛔ 범위를 벗어난 값으로 프린터를 설정하지 않는다 — 화면이 먼저 막지만 경계에서 한 번 더 본다. */
    if (value !== null && settings === null)
      throw new Error('라벨지 설정 값이 범위를 벗어났습니다.');

    if (labelSettingsPath !== null) writeLabelSettings(labelSettingsPath, settings);
    /* 라벨지를 갈아 끼운 참이다 — 드라이버 크기도 새로 묻는다. */
    driverMediaMemory.forget();

    return labelMediaState(printerName);
  });

  /*
   * 라벨지 보정 — 프린터가 걸린 라벨지를 스스로 재고 그 값을 기억한다. 라벨지를 갈아 끼운 뒤 한 번 돌린다 —
   * 라벨 한두 장이 빈 채로 밀려 나오는 것이 정상이다. 대지는 실제 인쇄와 같은 값(`currentLabelMedia`)이다.
   */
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

  /* 프로필로 띄운 창은 제목에 이름을 달아 두 대를 구분한다 — 화면 제목이 덮어쓰지 않게 막는다. */
  if (launch.profile !== undefined) {
    const title = `${app.getName()} (${launch.profile})`;
    window.setTitle(title);
    window.on('page-title-updated', (event) => {
      event.preventDefault();
      window.setTitle(title);
    });
  }

  // 새 창은 키오스크 옵션을 물려받지 않는다 — 프레임 있는 일반 창에 개발자도구가 열린 채
  // 뜬다. 작업자가 셸 밖으로 빠져나갈 통로라 아예 막는다.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url, DEV_SERVER_URL ?? RENDERER_ORIGIN)) event.preventDefault();
  });

  await window.loadURL(DEV_SERVER_URL ?? RENDERER_ORIGIN);

  /*
   * ⛔ **화면이 뜬 뒤에 잠근다.** 앞에서 잠그면 로드가 실패했을 때 빠져나올 수 없다 — 창은
   *    맨 앞에 못 박힌 채 닫히지 않고, 기동 실패를 알리는 상자는 그 뒤에 깔려 누를 수 없으며,
   *    그 상자가 응답을 기다리느라 종료 호출에도 닿지 못한다. 남는 수단이 전원 차단뿐인데
   *    그것이 이 잠금이 피하려던 상태다(`docs/decisions.md` 15).
   */
  lockKiosk(window);
}

/**
 * 앱이 정말로 끝나는 중인가. 이때만 창이 닫히는 것을 허용한다.
 *
 * ⚠ 창 안에서 판정하지 않고 모듈에 둔다 — `close` 는 종료 절차가 부른 것과 작업자가 `Alt+F4`
 *   로 부른 것을 구분해 주지 않는다. 구분은 이 깃발이 한다.
 *
 * ⛔ **직접 세우지 않는다.** 세우는 것은 아래 `before-quit` · `session-end` 둘뿐이다. 손으로
 *    세우면 「세워 놓고 종료가 안 끝난」 상태가 남고, 그때부터 Alt+F4 가 그냥 통한다 —
 *    실패했을 때 열리는 쪽으로 넘어가는 것은 키오스크가 원하는 방향과 반대다.
 */
let leavingOnPurpose = false;

/* 종료 절차가 실제로 시작될 때만 빗장을 푼다. */
app.on('before-quit', () => {
  leavingOnPurpose = true;
});

/**
 * 키오스크 잠금 배선 — 창 옵션이 못 막는 **입력과 창 수명**을 여기서 막는다(#901).
 *
 * ⭐ **왜 창 옵션만으로 부족한가.** `kiosk` · `frame:false` 는 창의 모양을 정할 뿐이라
 *   `Alt+F4` 로 닫히고 `F11` 로 전체 화면이 풀렸다. 실기에서 실제로 그랬다.
 *
 * ⛔ **개발본에서는 기본으로 걸지 않는다.** 개발 PC에서 창을 닫을 수 없게 되면 화면 작업이 막힌다.
 *    확인이 필요하면 `POP_KIOSK_LOCK=1` 로 켠다(`shouldLockKiosk` 머리말).
 *
 * ⚠ **Alt+Tab 은 완전히 막히지 않는다.** Windows 가 예약한 조합이라 앱까지 오지 않는다.
 *   여기서 하는 것은 최선 노력 둘 — 항상 맨 앞에 두는 것과, 초점을 잃으면 되찾는 것이다.
 *   완전 차단은 OS 정책(셸 대체 등) 몫이다.
 */
function lockKiosk(window: BrowserWindow): void {
  /* 검증용 일반 창(`--window`)은 잠그지 않는다 — 두 대가 서로 맨 앞 자리를 다투게 된다. */
  if (launch.windowed) return;
  if (!shouldLockKiosk({ isDev: IS_DEV, override: process.env.POP_KIOSK_LOCK })) return;

  window.webContents.on('before-input-event', (event, input) => {
    if (isMaintenanceExit(input)) {
      app.quit();

      return;
    }

    if (isBlockedKey(input)) event.preventDefault();
  });

  /* 기본 메뉴가 F11·Ctrl+W 같은 가속기를 들고 있다. 메뉴를 없애 그 출처를 끊는다. */
  Menu.setApplicationMenu(null);

  /* 종료 절차가 시작된 것이 아니면 창은 닫히지 않는다. */
  window.on('close', (event) => {
    if (!leavingOnPurpose) event.preventDefault();
  });

  /*
   * ⭐ **Windows 종료·로그오프도 통과시킨다.** 안 그러면 현장에서 단말을 정상 종료할 수 없고,
   *   OS 가 강제로 끊는 시점까지 `before-quit` 의 저장이 끝난다는 보장이 없다 — 대기열에 남은
   *   실적이 걸린 자리다. 이 이벤트는 되돌릴 수 없으므로 막으려 해도 소용이 없다.
   */
  window.on('session-end', () => {
    leavingOnPurpose = true;
  });

  /*
   * ⭐ **거는 순간 상태를 한 번 확정한다.** 아래 핸들러는 **앞으로의 전환**에만 반응한다 —
   *   창이 뜨고 잠기기 전 짧은 구간에 이미 풀려 버렸다면 되돌릴 사람이 없어, 프레임 없는
   *   축소 창이 맨 앞에 못 박힌 채 남는다.
   */
  window.setFullScreen(true);
  window.setKiosk(true);

  /* 어떤 경로로든 전체 화면이 풀리면 되돌린다 — 키 말고 다른 길로 풀릴 수도 있다. */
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

/**
 * 명령줄로 라벨 한 장을 찍는다 — **창을 띄우지 않는다**(`label-command` 머리말).
 *
 * ⚠ **결과를 종료 코드로 낸다.** 이 앱은 창 프로그램이라 콘솔에 글이 보이지 않을 수 있다 —
 *   부르는 쪽이 기댈 수 있는 것은 종료 코드다(`%ERRORLEVEL%`). 사유는 함께 흘려보낸다.
 */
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

  /* ⭐ 명령에 실린 이름이 먼저다. 없으면 환경값, 그것도 없으면 OS 기본 프린터로 간다. */
  const target = command.printerName ?? process.env.POP_PRINTER_NAME;
  const printer = createRawPrinter(target);

  if (printer === undefined) throw new RawPrinterUnavailableError();

  const tspl =
    command.source.kind === 'sample'
      ? sampleLabel(command.source.label)
      : buildLabelFromFields(readJsonFile(command.source.path));

  const dataPath = join(jobDir, 'label.prn');
  /* ⚠ TSPL 은 바이트 그대로 간다 — 인코딩을 붙이면 프린터가 명령을 못 읽는다. */
  writeFileSync(dataPath, tspl, 'ascii');

  try {
    await printer.print({ dataPath, jobName: 'POP 라벨' });
  } finally {
    rmSync(jobDir, { force: true, recursive: true });
  }

  /*
   * ⚠ **어디로 보냈는지 함께 말한다.** 「보냈다」만 남기면 종이가 안 나왔을 때 프린터가
   *   문제인지 엉뚱한 대기열로 간 것인지 가릴 수 없다 — 실측으로 여기서 한 번 막혔다.
   */
  return `라벨을 보냈습니다 → ${target ?? 'OS 기본 프린터'}`;
}

/**
 * 창을 띄울지, 라벨 한 장만 찍고 끝낼지 여기서 갈린다.
 *
 * ⛔ **라벨 명령이 붙었으면 셸을 세우지 않는다.** 키오스크 창·DB·인쇄 대기까지 딸려 오면
 *    한 장 찍자고 단말 하나를 통째로 점유하고, 이미 켜져 있는 셸과 겹친다.
 */
function start(): void {
  let command: LabelCommand | undefined;

  /*
   * ⛔ **저장 자리는 앱이 준비되기 전에 바꾼다.** 준비된 뒤에는 Chromium 이 이미 원래 자리를
   *    잡아 토큰은 나뉘어도 화면 저장소는 겹친다.
   */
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
    /* 깃발을 잘못 적은 것과 인쇄가 실패한 것을 종료 코드로 가른다. */
    sayAndExit(reasonOf(error), 2);

    return;
  }

  if (command === undefined) {
    // 기동 실패를 조용히 삼키지 않는다. 프레임 없는 키오스크 창에 개발자도구도 없어,
    // 여기서 알리지 않으면 현장에서 무슨 일이 났는지 판별할 수단이 없다.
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

/** 명령 결과가 남는 자리. 창 프로그램이라 화면에 안 보이는 것을 여기서 읽는다. */
const LABEL_LOG = 'omf-pop-label.log';

/**
 * 결과를 말하고 끝낸다.
 *
 * ⚠ **파일에도 적는다.** 이 앱은 창 프로그램이라 명령 프롬프트에 글이 보이지 않는다 —
 *   종료 코드만으로는 「왜 실패했는가」를 알 수 없고, 현장에서 그것을 물어볼 곳이 없다.
 */
function sayAndExit(message: string, code: number): void {
  const path = join(app.getPath('temp'), LABEL_LOG);

  process.stdout.write(`${message}\n`);

  try {
    writeFileSync(path, `${new Date().toISOString()}  ${message}\n`, 'utf8');
  } catch {
    /* 기록을 남기지 못한 것이 결과를 뒤집지 않는다 — 종료 코드는 그대로 나간다. */
  }

  app.exit(code);
}

start();
