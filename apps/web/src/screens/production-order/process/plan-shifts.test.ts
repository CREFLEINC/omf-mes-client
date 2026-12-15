import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { shiftLabel } from './plan-shifts';

describe('shiftLabel — 교대 이름(omf-all-around#501)', () => {
  afterEach(() => setLocale('ko'));

  it('한국어 화면은 등록 이름 그대로다', () => {
    expect(shiftLabel({ shiftCode: 'DAY', shiftName: '주간' })).toBe('주간');
  });

  it('베트남어 화면은 표준 코드만 번역하고 나머지는 등록 이름을 쓴다', () => {
    setLocale('vi');
    expect(shiftLabel({ shiftCode: 'DAY', shiftName: '주간' })).toBe('Ca ngày');
    expect(shiftLabel({ shiftCode: 'NIGHT', shiftName: '야간' })).toBe('Ca đêm');
    expect(shiftLabel({ shiftCode: 'SWING', shiftName: '중간조' })).toBe('중간조');
  });
});
