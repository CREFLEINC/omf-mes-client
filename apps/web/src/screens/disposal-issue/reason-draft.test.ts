import { describe, expect, it } from 'vitest';

import { firstLineOf, readReason, toApprovalRequest } from './reason-draft';

describe('readReason', () => {
  it.each(['', ' ', '   ', '\n', '\t\n '])('빈 값과 공백만(%j)은 보낼 수 없다', (raw) => {
    expect(readReason(raw)).toEqual({ kind: 'empty' });
  });

  it('앞뒤 공백을 떼고 보낼 값을 만든다', () => {
    expect(readReason('  불량 판정분 폐기  ')).toEqual({
      kind: 'ready',
      reason: '불량 판정분 폐기',
      firstLine: '불량 판정분 폐기',
    });
  });

  it('가운데 줄바꿈을 유지한다', () => {
    const state = readReason('첫 줄 요약\n\n둘째 문단 — 근거');

    expect(state).toEqual({
      kind: 'ready',
      reason: '첫 줄 요약\n\n둘째 문단 — 근거',
      firstLine: '첫 줄 요약',
    });
  });

  it('짧은 사유도 보낼 수 있다', () => {
    expect(readReason('폐기')).toEqual({ kind: 'ready', reason: '폐기', firstLine: '폐기' });
  });
});

describe('firstLineOf', () => {
  it('첫 줄만 뽑는다', () => {
    expect(firstLineOf('첫 줄\n둘째 줄')).toBe('첫 줄');
  });

  it('다듬은 값에서 첫 줄을 뽑는다', () => {
    expect(firstLineOf(' \n 실제 첫 줄 \n 둘째 ')).toBe('실제 첫 줄');
  });

  it('CRLF에서도 첫 줄만 뽑는다', () => {
    expect(firstLineOf('첫 줄\r\n둘째 줄')).toBe('첫 줄');
  });
});

describe('toApprovalRequest', () => {
  it('본문이 사유 하나다', () => {
    expect(toApprovalRequest('  두 줄\n사유  ')).toEqual({ reason: '두 줄\n사유' });
  });

  it('공백만이면 본문을 만들지 않는다', () => {
    expect(toApprovalRequest('   ')).toBeNull();
  });
});
