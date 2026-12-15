import { createHash } from 'node:crypto';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

export const INSTALLER_PATH = '/api/app/pop-releases/latest/installer';

const BUILD_ID = /^[0-9A-Za-z._-]{1,64}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export interface ExpectedInstaller {
  buildId: string;
  sha256: string;
  sizeBytes: number;
}

export type InstallFailure =
  | 'busy'
  | 'unsupported'
  | 'invalid'
  | 'no-server'
  | 'no-token'
  | 'download-failed'
  | 'changed'
  | 'corrupt'
  | 'not-started';

export type InstallOutcome = { ok: true } | { ok: false; reason: InstallFailure };

export interface LaunchCommand {
  file: string;
  args: string[];
}

type FetchImpl = (input: string, init: RequestInit) => Promise<Response>;

export interface DownloadProgress {
  received: number;
  total: number;
}

export type ProgressListener = (progress: DownloadProgress) => void;

const PROGRESS_STEPS = 100;

export const progressReporter = (total: number, listener: ProgressListener) => {
  let lastStep = -1;

  return (received: number): void => {
    const step = Math.min(PROGRESS_STEPS, Math.floor((received / total) * PROGRESS_STEPS));

    if (step === lastStep) return;

    lastStep = step;
    listener({ received: Math.min(received, total), total });
  };
};

export const parseExpectedInstaller = (value: unknown): ExpectedInstaller | null => {
  if (typeof value !== 'object' || value === null) return null;

  const { buildId, sha256, sizeBytes } = value as Record<string, unknown>;

  if (typeof buildId !== 'string' || !BUILD_ID.test(buildId)) return null;
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) return null;
  if (typeof sizeBytes !== 'number' || !Number.isInteger(sizeBytes) || sizeBytes <= 0) return null;

  return { buildId, sha256, sizeBytes };
};

export const sha256OfEtag = (etag: string | null): string | null => {
  if (etag === null) return null;

  const bare = etag
    .trim()
    .replace(/^W\//, '')
    .replace(/^"(.*)"$/, '$1')
    .toLowerCase();

  return SHA256.test(bare) ? bare : null;
};

export const installerFileName = (buildId: string): string => `OMF-MES-POP-${buildId}.exe`;

const NOTICE_LOCALES = ['ko', 'vi'] as const;

export type NoticeLocale = (typeof NOTICE_LOCALES)[number];

export const noticeLocaleOf = (value: unknown): NoticeLocale | null => {
  if (typeof value !== 'object' || value === null) return null;

  const { locale } = value as Record<string, unknown>;

  return NOTICE_LOCALES.find((known) => known === locale) ?? null;
};

export const elevatedInstallCommand = (
  installerPath: string,
  locale: NoticeLocale | null = null,
): LaunchCommand => {
  const quoted = `'${installerPath.replace(/'/g, "''")}'`;
  const options = [
    "'/S'",
    "'--force-run'",
    ...(locale === null ? [] : [`'--notice-lang=${locale}'`]),
  ];

  return {
    file: 'powershell.exe',
    args: [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Start-Process -FilePath ${quoted} -ArgumentList ${options.join(',')} -Verb RunAs`,
    ],
  };
};

type DownloadResult = { kind: 'saved'; path: string } | { kind: 'failed'; reason: InstallFailure };

export const downloadInstaller = async ({
  fetchImpl,
  target,
  token,
  expected,
  dir,
  onProgress = () => undefined,
}: {
  fetchImpl: FetchImpl;
  target: string;
  token: string;
  expected: ExpectedInstaller;
  dir: string;
  onProgress?: ProgressListener;
}): Promise<DownloadResult> => {
  let response: Response;

  try {
    response = await fetchImpl(`${target}${INSTALLER_PATH}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    return { kind: 'failed', reason: 'download-failed' };
  }

  const declaredLength = response.headers.get('content-length');
  const isOtherRelease =
    sha256OfEtag(response.headers.get('etag')) !== expected.sha256 ||
    (declaredLength !== null && Number(declaredLength) !== expected.sizeBytes);

  if (!response.ok || response.body === null || isOtherRelease) {
    await response.body?.cancel().catch(() => undefined);

    return { kind: 'failed', reason: response.ok ? 'changed' : 'download-failed' };
  }

  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const path = join(dir, installerFileName(expected.buildId));
  const hash = createHash('sha256');
  const report = progressReporter(expected.sizeBytes, onProgress);
  let received = 0;

  report(0);

  try {
    await pipeline(
      Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>),
      new Transform({
        transform(chunk: Buffer, _encoding, done) {
          received += chunk.length;
          hash.update(chunk);
          report(received);
          done(null, chunk);
        },
      }),
      createWriteStream(path),
    );
  } catch {
    rmSync(path, { force: true });

    return { kind: 'failed', reason: 'download-failed' };
  }

  if (received !== expected.sizeBytes || hash.digest('hex') !== expected.sha256) {
    rmSync(path, { force: true });

    return { kind: 'failed', reason: 'corrupt' };
  }

  return { kind: 'saved', path };
};

export const createPopUpdater = ({
  platform,
  fetchImpl,
  target,
  token,
  dir,
  launch,
  log = () => undefined,
}: {
  platform: NodeJS.Platform;
  fetchImpl: FetchImpl;
  target: () => string;
  token: () => Promise<string | undefined>;
  dir: string;
  launch: (command: LaunchCommand) => Promise<void>;
  log?: (line: string) => void;
}) => {
  let running = false;

  const run = async (value: unknown, onProgress?: ProgressListener): Promise<InstallOutcome> => {
    const expected = parseExpectedInstaller(value);

    if (expected === null) return { ok: false, reason: 'invalid' };
    if (platform !== 'win32') return { ok: false, reason: 'unsupported' };

    const server = target();

    if (server === '') return { ok: false, reason: 'no-server' };

    const bearer = await token();

    if (bearer === undefined || bearer === '') return { ok: false, reason: 'no-token' };

    const download = await downloadInstaller({
      fetchImpl,
      target: server,
      token: bearer,
      expected,
      dir,
      onProgress,
    });

    if (download.kind === 'failed') return { ok: false, reason: download.reason };

    try {
      await launch(elevatedInstallCommand(download.path, noticeLocaleOf(value)));
    } catch {
      return { ok: false, reason: 'not-started' };
    }

    return { ok: true };
  };

  return {
    install: async (value: unknown, onProgress?: ProgressListener): Promise<InstallOutcome> => {
      if (running) return { ok: false, reason: 'busy' };

      running = true;

      try {
        const outcome = await run(value, onProgress);
        const buildId = parseExpectedInstaller(value)?.buildId ?? '?';

        log(
          `${new Date().toISOString()} install ${buildId} ${outcome.ok ? 'started' : outcome.reason}`,
        );

        return outcome;
      } finally {
        running = false;
      }
    },
  };
};
