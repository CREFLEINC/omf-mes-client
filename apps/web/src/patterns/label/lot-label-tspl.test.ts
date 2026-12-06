import { describe, expect, it } from 'vitest';

import { LABEL_MARGIN, escapeTspl, qrModules } from './lot-label-tspl';

describe('LABEL_MARGIN', () => {
  it('HT800 실기에서 맞춘 여백 — 좌우 4 mm · 위 2 mm · 아래 6 mm(203 dpi)', () => {
    expect(LABEL_MARGIN).toEqual({ left: 32, right: 32, top: 16, bottom: 48 });
  });
});

describe('qrModules', () => {
  it('오류 정정 M 기준으로 내용 길이에서 버전을 어림한다 — 큰 쪽으로 기운다', () => {
    expect(qrModules('A'.repeat(14))).toBe(21);
    expect(qrModules('A'.repeat(26))).toBe(25);
    expect(qrModules('A'.repeat(42))).toBe(29);
    expect(qrModules('A'.repeat(62))).toBe(33);
    expect(qrModules('A'.repeat(63))).toBe(37);
  });
});

describe('escapeTspl', () => {
  it('⛔ 따옴표·역슬래시가 명령을 가르지 못하게 하고 찍을 수 없는 글자는 ? 로 바꾼다', () => {
    expect(escapeTspl('A"B\\C한')).toBe('A\\"B\\\\C?');
  });
});
