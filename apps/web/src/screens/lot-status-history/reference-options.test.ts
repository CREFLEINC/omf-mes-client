import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { systemLocationLabel } from './reference-options';

describe('systemLocationLabel — 시스템 위치 이름(omf-all-around#501)', () => {
  afterEach(() => setLocale('ko'));
  const whole = {
    locationCode: 'WH01',
    locationName: '창고 전체',
    systemRoleCode: 'WAREHOUSE_WHOLE',
  };

  it('한국어 화면은 종전 표기 그대로다', () => {
    expect(systemLocationLabel(whole)).toBe('WH01 · 창고 전체');
  });

  it('베트남어 화면은 시스템 위치만 번역하고 일반 위치는 등록 이름을 쓴다', () => {
    setLocale('vi');
    expect(systemLocationLabel(whole)).toBe('WH01 · Toàn kho');
    expect(systemLocationLabel({ locationCode: 'A-01', locationName: '선반 1' })).toBe(
      'A-01 · 선반 1',
    );
  });
});
