import { describe, expect, it } from 'vitest';

import { processDisplayName } from './queries';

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
});
