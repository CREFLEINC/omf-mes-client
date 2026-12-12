import { describe, expect, it } from 'vitest';

import { statusWords } from './status-words';

describe('statusWords', () => {
  it('서버 코드를 띄어 쓴 영어 단어로 바꾼다', () => {
    expect(statusWords('IN_PROGRESS')).toBe('In Progress');
    expect(statusWords('RELEASED')).toBe('Released');
    expect(statusWords('ON_HOLD')).toBe('On Hold');
  });

  it('화면이 쓰는 camelCase 키도 단어로 나눈다', () => {
    expect(statusWords('beforeReceipt')).toBe('Before Receipt');
    expect(statusWords('overdue')).toBe('Overdue');
  });

  it('약어는 대문자로 둔다', () => {
    expect(statusWords('NG')).toBe('NG');
    expect(statusWords('ERP_FAILED')).toBe('ERP Failed');
  });

  it('값이 없으면 빈 글자를 낸다', () => {
    expect(statusWords(null)).toBe('');
    expect(statusWords(undefined)).toBe('');
  });
});
