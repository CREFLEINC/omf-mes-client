import { describe, expect, it } from 'vitest';

import { codeLabel, defaultChannelFilters } from './options';

describe('코드에 이름 붙이기', () => {
  it('아는 코드에는 이름을 붙인다', () => {
    expect(codeLabel('11', [{ value: '11', label: '가상 1공장' }])).toBe('가상 1공장');
  });

  it('모르는 코드는 코드 그대로 둔다', () => {
    expect(codeLabel('99', [{ value: '11', label: '가상 1공장' }])).toBe('99');
  });
});

describe('채널 조건 기본값', () => {
  it('미매핑을 기본으로 감추지 않는다', () => {
    expect(defaultChannelFilters.unmappedOnly).toBe(false);
  });

  it('미사용은 기본으로 빼고 본다', () => {
    expect(defaultChannelFilters.includeInactive).toBe(false);
  });
});
