import { describe, expect, it } from 'vitest';

import { SERVER_STATUS_WORDS, statusWord } from './status-words';

describe('statusWord', () => {
  it('코드에 정한 영어 낱말이 있으면 그 낱말을 쓴다', () => {
    expect(statusWord(SERVER_STATUS_WORDS.WORK_ORDER_STATUS, 'IN_PROGRESS', '진행')).toBe('Active');
    expect(statusWord(SERVER_STATUS_WORDS.LOT_STATUS, 'DEFECTIVE', '불량')).toBe('NG');
  });

  it('정한 낱말이 없는 코드와 빈 코드는 받은 이름을 그대로 쓴다', () => {
    expect(statusWord(SERVER_STATUS_WORDS.WORK_ORDER_STATUS, 'ARCHIVED', '보관')).toBe('보관');
    expect(statusWord(SERVER_STATUS_WORDS.WORK_ORDER_STATUS, null, '—')).toBe('—');
  });

  it('낱말은 모두 8자 이하다', () => {
    const all = Object.values(SERVER_STATUS_WORDS).flatMap((words) => Object.values(words));

    expect(all.every((word) => word.length <= 8)).toBe(true);
  });
});
