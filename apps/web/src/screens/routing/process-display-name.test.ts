import { describe, expect, it } from 'vitest';

import { processDisplayName, processSelectOptions } from './queries';

describe('라우팅 화면의 공정 이름', () => {
  it('공정명 뒤에 공정 코드를 괄호로 붙인다', () => {
    expect(processDisplayName({ processName: '사출', processCode: 'OP-INJ' })).toBe(
      '사출 (OP-INJ)',
    );
  });

  it('공정 코드가 비어 있으면 괄호 없이 이름만', () => {
    expect(processDisplayName({ processName: '사출', processCode: '' })).toBe('사출');
    expect(processDisplayName({ processName: '사출', processCode: '  ' })).toBe('사출');
    expect(processDisplayName({ processName: '사출', processCode: null })).toBe('사출');
  });

  it('미사용 공정은 이름 앞에 표식을 두고 괄호는 코드에만 쓴다', () => {
    expect(
      processDisplayName({ processName: '사출', processCode: 'OP-INJ', isActive: false }),
    ).toBe('[미사용] 사출 (OP-INJ)');
    expect(processDisplayName({ processName: '사출', processCode: '', isActive: false })).toBe(
      '[미사용] 사출',
    );
  });

  it('선택지는 사용 중인 것과 지금 고른 미사용 하나뿐이고 접미를 더 붙이지 않는다', () => {
    const source = {
      entries: [
        { value: '1', label: '사출 (OP-INJ)', isActive: true },
        { value: '2', label: '[미사용] 도장 (OP-PNT)', isActive: false },
        { value: '3', label: '[미사용] 조립 (OP-ASM)', isActive: false },
      ],
      truncated: false,
      isError: false,
      isLoading: false,
    };
    expect(processSelectOptions(source, '2')).toEqual([
      { value: '1', label: '사출 (OP-INJ)' },
      { value: '2', label: '[미사용] 도장 (OP-PNT)' },
    ]);
    expect(processSelectOptions(source, '')).toEqual([{ value: '1', label: '사출 (OP-INJ)' }]);
  });
});
