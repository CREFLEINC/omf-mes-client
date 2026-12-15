import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  INSTALLER_PATH,
  createPopUpdater,
  downloadInstaller,
  elevatedInstallCommand,
  noticeLocaleOf,
  progressReporter,
  parseExpectedInstaller,
  sha256OfEtag,
} from './pop-update';

const BODY = Buffer.from('MZ-installer-bytes');
const SHA = createHash('sha256').update(BODY).digest('hex');
const EXPECTED = { buildId: 'main-01234567-261215', sha256: SHA, sizeBytes: BODY.length };

const installerResponse = (
  body: Buffer = BODY,
  headers: Record<string, string> = { ETag: `"${SHA}"`, 'Content-Length': String(BODY.length) },
  status = 200,
): Response => new Response(new Uint8Array(body), { status, headers });

let dir = '';

beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'pop-update-')), 'updates');
});

afterEach(() => {
  rmSync(join(dir, '..'), { recursive: true, force: true });
});

describe('parseExpectedInstaller', () => {
  it('buildId · sha256 · sizeBytes 를 서버 꼴대로 받는다', () => {
    expect(parseExpectedInstaller({ ...EXPECTED, versionName: '0.1.0' })).toEqual(EXPECTED);
  });

  it('꼴이 틀린 값은 버린다', () => {
    expect(parseExpectedInstaller(null)).toBeNull();
    expect(parseExpectedInstaller({ ...EXPECTED, buildId: 'a b' })).toBeNull();
    expect(parseExpectedInstaller({ ...EXPECTED, sha256: SHA.toUpperCase() })).toBeNull();
    expect(parseExpectedInstaller({ ...EXPECTED, sizeBytes: 0 })).toBeNull();
  });
});

describe('sha256OfEtag', () => {
  it('따옴표와 약한 표시를 벗긴다', () => {
    expect(sha256OfEtag(`"${SHA}"`)).toBe(SHA);
    expect(sha256OfEtag(`W/"${SHA.toUpperCase()}"`)).toBe(SHA);
    expect(sha256OfEtag(null)).toBeNull();
    expect(sha256OfEtag('"abc"')).toBeNull();
  });
});

describe('elevatedInstallCommand', () => {
  it('관리자 권한으로 조용히 설치하고 다시 켠다', () => {
    const { file, args } = elevatedInstallCommand("C:\\Temp\\O'Neil\\setup.exe");

    expect(file).toBe('powershell.exe');
    expect(args.at(-1)).toBe(
      "Start-Process -FilePath 'C:\\Temp\\O''Neil\\setup.exe' -ArgumentList '/S','--force-run' -Verb RunAs",
    );
  });

  it('화면 언어를 알면 안내창 언어로 넘긴다', () => {
    expect(elevatedInstallCommand('C:\\Temp\\setup.exe', 'vi').args.at(-1)).toBe(
      "Start-Process -FilePath 'C:\\Temp\\setup.exe' -ArgumentList '/S','--force-run','--notice-lang=vi' -Verb RunAs",
    );
  });
});

describe('noticeLocaleOf', () => {
  it('안내창이 아는 언어만 받는다', () => {
    expect(noticeLocaleOf({ ...EXPECTED, locale: 'ko' })).toBe('ko');
    expect(noticeLocaleOf({ ...EXPECTED, locale: 'vi' })).toBe('vi');
    expect(noticeLocaleOf({ ...EXPECTED, locale: "vi' -Verb" })).toBeNull();
    expect(noticeLocaleOf(EXPECTED)).toBeNull();
    expect(noticeLocaleOf(null)).toBeNull();
  });
});

describe('downloadInstaller', () => {
  it('토큰을 실어 받고 sha256 이 맞으면 파일로 둔다', async () => {
    const fetchImpl = vi.fn(async () => installerResponse());

    const result = await downloadInstaller({
      fetchImpl,
      target: 'http://server.test',
      token: 'tok',
      expected: EXPECTED,
      dir,
    });

    expect(fetchImpl).toHaveBeenCalledWith(`http://server.test${INSTALLER_PATH}`, {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    });
    expect(result.kind).toBe('saved');
    if (result.kind === 'saved') expect(readFileSync(result.path)).toEqual(BODY);
  });

  it('ETag 가 다른 판이면 받지 않는다', async () => {
    const result = await downloadInstaller({
      fetchImpl: async () => installerResponse(BODY, { ETag: `"${'0'.repeat(64)}"` }),
      target: 'http://server.test',
      token: 'tok',
      expected: EXPECTED,
      dir,
    });

    expect(result).toEqual({ kind: 'failed', reason: 'changed' });
    expect(existsSync(dir)).toBe(false);
  });

  it('받은 바이트의 해시가 틀리면 파일을 지운다', async () => {
    const tampered = Buffer.from('MZ-installer-bytez');

    const result = await downloadInstaller({
      fetchImpl: async () => installerResponse(tampered, { ETag: `"${SHA}"` }),
      target: 'http://server.test',
      token: 'tok',
      expected: EXPECTED,
      dir,
    });

    expect(result).toEqual({ kind: 'failed', reason: 'corrupt' });
    expect(readdirSync(dir)).toEqual([]);
  });

  it('서버 오류 · 연결 실패는 받기 실패다', async () => {
    const base = { target: 'http://server.test', token: 'tok', expected: EXPECTED, dir };

    await expect(
      downloadInstaller({ ...base, fetchImpl: async () => installerResponse(BODY, {}, 404) }),
    ).resolves.toEqual({ kind: 'failed', reason: 'download-failed' });
    await expect(
      downloadInstaller({
        ...base,
        fetchImpl: async () => {
          throw new TypeError('fetch failed');
        },
      }),
    ).resolves.toEqual({ kind: 'failed', reason: 'download-failed' });
  });
});

describe('progressReporter', () => {
  it('1% 가 넘을 때만 알려 화면에 101번을 넘게 보내지 않는다', () => {
    const seen: number[] = [];
    const report = progressReporter(1000, ({ received }) => seen.push(received));

    for (let received = 0; received <= 1000; received += 1) report(received);

    expect(seen).toHaveLength(101);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(1000);
  });
});

describe('downloadInstaller 진행률', () => {
  it('받은 바이트를 0 부터 전체 크기까지 알린다', async () => {
    const progress = vi.fn();

    await downloadInstaller({
      fetchImpl: async () => installerResponse(),
      target: 'http://server.test',
      token: 'tok',
      expected: EXPECTED,
      dir,
      onProgress: progress,
    });

    expect(progress).toHaveBeenNthCalledWith(1, { received: 0, total: BODY.length });
    expect(progress).toHaveBeenLastCalledWith({ received: BODY.length, total: BODY.length });
  });
});

describe('createPopUpdater', () => {
  const updater = (overrides: Partial<Parameters<typeof createPopUpdater>[0]> = {}) =>
    createPopUpdater({
      platform: 'win32',
      fetchImpl: async () => installerResponse(),
      target: () => 'http://server.test',
      token: async () => 'tok',
      dir,
      launch: async () => undefined,
      ...overrides,
    });

  it('받은 설치 파일을 관리자 권한 실행으로 넘긴다', async () => {
    const launch = vi.fn(async () => undefined);
    const log = vi.fn();
    const progress = vi.fn();

    await expect(updater({ launch, log }).install(EXPECTED, progress)).resolves.toEqual({
      ok: true,
    });
    expect(progress).toHaveBeenLastCalledWith({ received: BODY.length, total: BODY.length });
    expect(launch).toHaveBeenCalledWith(
      elevatedInstallCommand(join(dir, 'OMF-MES-POP-main-01234567-261215.exe')),
    );
    expect(log.mock.calls[0]?.[0]).toMatch(/install main-01234567-261215 started$/);
  });

  it('화면 언어를 설치 명령에 싣는다', async () => {
    const launch = vi.fn(async () => undefined);

    await updater({ launch }).install({ ...EXPECTED, locale: 'vi' });

    expect(launch).toHaveBeenCalledWith(
      elevatedInstallCommand(join(dir, 'OMF-MES-POP-main-01234567-261215.exe'), 'vi'),
    );
  });

  it('관리자 확인을 거절하면 POP 을 그대로 두고 알린다', async () => {
    const launch = async () => {
      throw new Error('The operation was canceled by the user.');
    };

    await expect(updater({ launch }).install(EXPECTED)).resolves.toEqual({
      ok: false,
      reason: 'not-started',
    });
  });

  it('Windows 가 아니거나 토큰 · 서버 주소가 없으면 받지 않는다', async () => {
    const fetchImpl = vi.fn(async () => installerResponse());

    await expect(updater({ platform: 'darwin', fetchImpl }).install(EXPECTED)).resolves.toEqual({
      ok: false,
      reason: 'unsupported',
    });
    await expect(
      updater({ token: async () => undefined, fetchImpl }).install(EXPECTED),
    ).resolves.toEqual({ ok: false, reason: 'no-token' });
    await expect(updater({ target: () => '', fetchImpl }).install(EXPECTED)).resolves.toEqual({
      ok: false,
      reason: 'no-server',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('받는 중에 또 누르면 겹쳐 받지 않는다', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const subject = updater({
      fetchImpl: async () => {
        await gate;

        return installerResponse();
      },
    });

    const first = subject.install(EXPECTED);
    await expect(subject.install(EXPECTED)).resolves.toEqual({ ok: false, reason: 'busy' });
    release();
    await expect(first).resolves.toEqual({ ok: true });
  });
});
