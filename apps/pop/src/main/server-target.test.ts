import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  normalizeServerTarget,
  readServerTarget,
  serverTargetState,
  testServerTarget,
  writeServerTarget,
} from './server-target';

const BUILD = 'http://10.0.0.1';
const dirs: string[] = [];
const tempFile = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'pop-server-target-'));
  dirs.push(dir);
  return join(dir, 'server-target.json');
};

afterEach(() => {
  dirs.splice(0).forEach((dir) => {
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('서버 주소 다듬기', () => {
  it('원점만 받는다 — 끝 슬래시는 턴다', () => {
    expect(normalizeServerTarget('http://10.0.0.5:3110/')).toBe('http://10.0.0.5:3110');
    expect(normalizeServerTarget(' https://10.0.0.5 ')).toBe('https://10.0.0.5');
  });

  it.each([
    ['경로가 붙음', 'http://10.0.0.5/api'],
    ['http 아님', 'ftp://10.0.0.5'],
    ['주소 아님', '10.0.0.5:3110'],
    ['빈 글', '  '],
    ['글이 아님', 42],
  ])('⛔ %s → 받지 않는다', (_name, value) => {
    expect(normalizeServerTarget(value)).toBeNull();
  });
});

describe('저장 · 읽기', () => {
  it('저장한 주소를 다음에 켤 때 읽는다', () => {
    const path = tempFile();
    writeServerTarget(path, 'http://10.0.0.5:3110/', BUILD);

    expect(readServerTarget(path, BUILD)).toBe('http://10.0.0.5:3110');
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
      target: 'http://10.0.0.5:3110',
      buildTarget: BUILD,
    });
  });

  it('⭐ 새 주소로 구운 설치 파일을 깔면 옛 설정을 쓰지 않는다 — 굽는 주소가 이긴다', () => {
    const path = tempFile();
    writeServerTarget(path, 'http://10.0.0.5:3110', BUILD);

    expect(readServerTarget(path, 'http://10.0.0.99')).toBeNull();
  });

  it('null 을 저장하면 지운 것과 같다 — 설치 파일 주소로 켜진다', () => {
    const path = tempFile();
    writeServerTarget(path, 'http://10.0.0.5:3110', BUILD);
    writeServerTarget(path, null, BUILD);

    expect(readServerTarget(path, BUILD)).toBeNull();
  });

  it('⛔ 원점이 아닌 값은 쓰지 않는다', () => {
    expect(() => {
      writeServerTarget(tempFile(), 'http://10.0.0.5/api', BUILD);
    }).toThrow();
  });

  it('파일이 없으면 null', () => {
    expect(readServerTarget(tempFile(), BUILD)).toBeNull();
  });
});

describe('지금 주소', () => {
  it('저장한 주소가 있으면 그것, 없으면 설치 파일 주소', () => {
    expect(serverTargetState('http://10.0.0.1', 'http://10.0.0.5:3110')).toEqual({
      target: 'http://10.0.0.5:3110',
      source: 'saved',
      buildTarget: 'http://10.0.0.1',
      editable: true,
    });
    expect(serverTargetState('http://10.0.0.1', null).source).toBe('build');
  });

  it('⛔ 중계가 꺼진 설치본은 저장한 주소를 쓰지 않고 바꿀 수도 없다', () => {
    expect(serverTargetState('', 'http://10.0.0.5:3110')).toEqual({
      target: '',
      source: 'build',
      buildTarget: '',
      editable: false,
    });
  });
});

describe('연결 시험', () => {
  it('헬스 경로가 2xx 로 답하면 통과', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));

    await expect(testServerTarget(fetcher, 'http://10.0.0.5:3110')).resolves.toMatchObject({
      ok: true,
      status: 200,
      reason: null,
    });
    expect(fetcher.mock.calls[0]?.[0]).toBe('http://10.0.0.5:3110/api/health');
  });

  it('2xx 가 아니면 상태 코드를 사유로', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 502 }));

    await expect(testServerTarget(fetcher, 'http://10.0.0.5')).resolves.toMatchObject({
      ok: false,
      status: 502,
      reason: 'HTTP 502',
    });
  });

  it('닿지 못하면 status 없이 사유를 낸다', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(testServerTarget(fetcher, 'http://10.0.0.5')).resolves.toMatchObject({
      ok: false,
      status: null,
      reason: 'ECONNREFUSED',
    });
  });

  it('⛔ 주소 형식이 아니면 부르지 않는다', async () => {
    const fetcher = vi.fn();

    await expect(testServerTarget(fetcher, 'not a url')).resolves.toMatchObject({ ok: false });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
