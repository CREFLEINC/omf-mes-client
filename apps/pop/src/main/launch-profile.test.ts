import { describe, expect, it } from 'vitest';

import { InvalidProfileError, parseLaunchProfile, profileFolderName } from './launch-profile';

const exe = 'C:\\OMF-MES POP\\OMF-MES POP.exe';

describe('검증용 실행 옵션', () => {
  it('옵션이 없으면 원래 자리 · 키오스크 그대로다', () => {
    expect(parseLaunchProfile([exe])).toEqual({ windowed: false });
  });

  it('--profile=이름 과 --profile 이름 둘 다 읽는다', () => {
    expect(parseLaunchProfile([exe, '--profile=2'])).toEqual({ profile: '2', windowed: false });
    expect(parseLaunchProfile([exe, '--profile', 'line-B'])).toEqual({
      profile: 'line-B',
      windowed: false,
    });
  });

  it('--window 는 따로 켠다', () => {
    expect(parseLaunchProfile([exe, '--window'])).toEqual({ windowed: true });
    expect(parseLaunchProfile([exe, '--window', '--profile=2'])).toEqual({
      profile: '2',
      windowed: true,
    });
  });

  it('폴더를 벗어나는 이름 · 빈 이름은 거절한다', () => {
    for (const bad of ['--profile=..\\x', '--profile=a/b', '--profile=', '--profile=가']) {
      expect(() => parseLaunchProfile([exe, bad])).toThrow(InvalidProfileError);
    }
    expect(() => parseLaunchProfile([exe, '--profile'])).toThrow(InvalidProfileError);
    expect(() => parseLaunchProfile([exe, `--profile=${'a'.repeat(21)}`])).toThrow(
      InvalidProfileError,
    );
  });

  it('폴더 이름은 원래 자리 옆에 이름을 붙인다', () => {
    expect(profileFolderName('OMF-MES POP', '2')).toBe('OMF-MES POP (2)');
  });
});
