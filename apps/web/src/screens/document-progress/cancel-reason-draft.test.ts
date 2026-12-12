import { describe, expect, it } from 'vitest';

import {
  CANCEL_FORM_FIELDS,
  CANCEL_REASON_FIELD,
  readCancelReason,
  toCancelRequest,
} from './cancel-reason-draft';

describe('readCancelReason', () => {
  it('친 글자가 있으면 보낼 수 있다', () => {
    expect(readCancelReason('수량을 잘못 올렸습니다')).toEqual({
      kind: 'ready',
      reason: '수량을 잘못 올렸습니다',
    });
  });

  it('빈 값은 보낼 수 없다', () => {
    expect(readCancelReason('')).toEqual({ kind: 'empty' });
  });

  it('공백만은 빈 값과 같다', () => {
    expect(readCancelReason('   \n\t ')).toEqual({ kind: 'empty' });
  });

  it('앞뒤 공백을 다듬어 보낸다', () => {
    expect(readCancelReason('  사유  ')).toEqual({ kind: 'ready', reason: '사유' });
  });

  it('가운데 줄바꿈은 그대로 둔다', () => {
    expect(readCancelReason(' 첫 줄\n둘째 줄 ')).toEqual({
      kind: 'ready',
      reason: '첫 줄\n둘째 줄',
    });
  });

  it('한 글자짜리 사유도 막지 않는다', () => {
    expect(readCancelReason('가')).toEqual({ kind: 'ready', reason: '가' });
  });
});

describe('toCancelRequest', () => {
  it('다듬은 사유 하나만 담는다', () => {
    expect(toCancelRequest('  잘못 등록했습니다  ')).toEqual({ reason: '잘못 등록했습니다' });
  });

  it('빈 사유로는 본문을 만들지 않는다', () => {
    expect(toCancelRequest('   ')).toBeNull();
  });
});

describe('필드 이름', () => {
  it('계약이 정한 이름과 같다', () => {
    expect(CANCEL_REASON_FIELD).toBe('reason');
  });

  it('아는 필드는 사유 하나뿐이다', () => {
    expect(CANCEL_FORM_FIELDS).toEqual([CANCEL_REASON_FIELD]);
  });
});
