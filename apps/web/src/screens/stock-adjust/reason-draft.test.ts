import { describe, expect, it } from 'vitest';

import {
  NO_BREAK_SPACE,
  firstLineOf,
  readReason,
  toApprovalRequest,
  toReasonLines,
  toVisibleLine,
} from './reason-draft';

describe('readReason', () => {
  it.each(['', ' ', '   ', '\n', '\r\n', '\t\n '])('빈 값과 공백만(%j)은 보낼 수 없다', (raw) => {
    expect(readReason(raw)).toEqual({ kind: 'empty' });
  });

  it('앞뒤 공백을 떼고 보낼 값을 만든다', () => {
    expect(readReason('  실사 차이분 조정  ')).toEqual({
      kind: 'ready',
      reason: '실사 차이분 조정',
      firstLine: '실사 차이분 조정',
    });
  });

  it('가운데 줄바꿈을 유지한다', () => {
    expect(readReason('첫 줄 요약\n\n둘째 문단 — 근거')).toEqual({
      kind: 'ready',
      reason: '첫 줄 요약\n\n둘째 문단 — 근거',
      firstLine: '첫 줄 요약',
    });
  });

  it('짧은 사유도 보낼 수 있다', () => {
    expect(readReason('실사')).toEqual({ kind: 'ready', reason: '실사', firstLine: '실사' });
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
  it('본문이 사유 하나이고 키가 그것뿐이다', () => {
    const body = toApprovalRequest('  두 줄\n사유  ');

    expect(body).toEqual({ reason: '두 줄\n사유' });
    expect(Object.keys(body ?? {})).toEqual(['reason']);
  });

  it('공백만이면 본문을 만들지 않는다', () => {
    expect(toApprovalRequest('   ')).toBeNull();
  });

  it('본문에 조정 사유 코드가 실릴 자리가 없다', () => {
    expect(Object.keys(toApprovalRequest('실사 차이분 조정') ?? {})).not.toContain('reasonCode');
  });
});

describe('toReasonLines · toVisibleLine', () => {
  it('줄바꿈 없는 공백이 정말 U+00A0이다 — 보통 공백이 아니다', () => {
    expect(NO_BREAK_SPACE).toBe('\u00a0');
    expect(NO_BREAK_SPACE).not.toBe(' ');
    expect(NO_BREAK_SPACE.codePointAt(0)).toBe(0x00a0);
  });

  it('줄바꿈으로 가르고 CRLF도 같이 다룬다', () => {
    expect(toReasonLines('첫 줄\r\n둘째 줄\n\n넷째 줄')).toEqual([
      '첫 줄',
      '둘째 줄',
      '',
      '넷째 줄',
    ]);
  });

  it('빈 줄을 보이는 글자로 바꾼다', () => {
    expect(toVisibleLine('')).toBe(NO_BREAK_SPACE);
  });

  it('들여쓴 만큼만 보이는 공백으로 바꾼다', () => {
    expect(toVisibleLine('  들여쓴 줄')).toBe(`${NO_BREAK_SPACE.repeat(2)}들여쓴 줄`);
  });

  it('가운데 공백은 그대로 둔다', () => {
    expect(toVisibleLine('앞 뒤 사이')).toBe('앞 뒤 사이');
  });
});
