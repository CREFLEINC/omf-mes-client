import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  BUILD_ID_PATTERN,
  checkBuildId,
  checkVersionName,
  composeBuildId,
  releaseManifest,
} from './release-id.mjs';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

describe('composeBuildId', () => {
  it('브랜치 · 커밋 8자 · 날짜를 잇는다', () => {
    expect(composeBuildId({ branch: 'main', commit: COMMIT, date: '261215' })).toBe(
      'main-01234567-261215',
    );
  });

  it('커밋하지 않은 변경이 있으면 시각을 붙인 -dirty 꼬리를 단다', () => {
    expect(
      composeBuildId({ branch: 'main', commit: COMMIT, date: '261215', dirtyStamp: '1432' }),
    ).toBe('main-01234567-261215-dirty1432');
  });

  it('브랜치의 / 같은 글자를 - 로 바꾸고 줄여 서버 꼴 안에 둔다', () => {
    const id = composeBuildId({
      branch: 'feat/pop-auto-update-with-a-very-long-branch-name',
      commit: COMMIT,
      date: '261215',
      dirtyStamp: '0905',
    });

    expect(id).toBe('feat-pop-auto-update-wit-01234567-261215-dirty0905');
    expect(BUILD_ID_PATTERN.test(id)).toBe(true);
  });

  it('브랜치가 없으면 detached 로 적는다', () => {
    expect(composeBuildId({ branch: '', commit: COMMIT, date: '261215' })).toBe(
      'detached-01234567-261215',
    );
  });

  it('커밋 · 날짜 꼴이 틀리면 멈춘다', () => {
    expect(() => composeBuildId({ branch: 'main', commit: 'zz', date: '261215' })).toThrow(/커밋/);
    expect(() => composeBuildId({ branch: 'main', commit: COMMIT, date: '2612' })).toThrow(
      /YYMMDD/,
    );
  });
});

describe('checkBuildId', () => {
  it('릴리스에서 비면 멈추고 개발 빌드는 빈 값을 둔다', () => {
    expect(() => checkBuildId('', true)).toThrow(/비어 있다/);
    expect(checkBuildId(undefined, false)).toBe('');
  });

  it('서버 꼴 밖의 값을 거절한다', () => {
    expect(() => checkBuildId('main 0123', true)).toThrow(/꼴이 틀렸다/);
    expect(() => checkBuildId('a'.repeat(65), true)).toThrow(/꼴이 틀렸다/);
    expect(checkBuildId(' main-01234567-261215 ', true)).toBe('main-01234567-261215');
  });
});

describe('checkVersionName', () => {
  it('PDA 처럼 숫자와 점으로 된 이름을 받는다', () => {
    expect(checkVersionName('1.0')).toBe('1.0');
    expect(checkVersionName(' 1.2.3 ')).toBe('1.2.3');
  });

  it('비었거나 숫자 꼴이 아니면 멈춘다', () => {
    expect(() => checkVersionName(undefined)).toThrow(/versionName/);
    expect(() => checkVersionName('v1.0')).toThrow(/versionName/);
    expect(() => checkVersionName('1.0-beta')).toThrow(/versionName/);
  });
});

describe('releaseManifest', () => {
  let dir = '';

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('설치 파일의 sha256 소문자 64자와 바이트 수를 적는다', async () => {
    dir = mkdtempSync(join(tmpdir(), 'pop-release-'));
    const installerPath = join(dir, 'setup.exe');
    writeFileSync(installerPath, 'abc');

    await expect(
      releaseManifest({ buildId: 'main-01234567-261215', versionName: '0.1.0', installerPath }),
    ).resolves.toEqual({
      buildId: 'main-01234567-261215',
      versionName: '0.1.0',
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      sizeBytes: 3,
    });
  });
});
