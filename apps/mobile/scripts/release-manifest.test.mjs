import { describe, expect, it } from 'vitest';

import { parseBadging } from './release-manifest.mjs';

describe('parseBadging', () => {
  it('package 줄에서 versionCode 와 versionName 을 읽는다', () => {
    const text = [
      "package: name='com.crefle.omfmes.mobile' versionCode='12' versionName='1.2' compileSdkVersion='37'",
      "sdkVersion:'33'",
    ].join('\n');

    expect(parseBadging(text)).toEqual({ versionCode: 12, versionName: '1.2' });
  });

  it('versionCode 가 없으면 던진다', () => {
    expect(() =>
      parseBadging("package: name='com.crefle.omfmes.mobile' versionName='1.2'"),
    ).toThrow();
  });
});
