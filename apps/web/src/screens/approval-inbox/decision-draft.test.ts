import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  DECISION_COMMENT_FIELD,
  DECISION_KNOWN_FIELDS,
  decisionBlockedReason,
  toApproveBody,
  toRejectBody,
} from './decision-draft';

const t = messages.approvalInbox;

describe('toApproveBody', () => {
  it('의견이 비면 comment 키 자체를 두지 않는다', () => {
    expect(toApproveBody('')).toEqual({});
    expect('comment' in toApproveBody('')).toBe(false);
  });

  it('공백만인 의견도 키를 두지 않는다', () => {
    expect(toApproveBody('   ')).toEqual({});
    expect(toApproveBody('\n\t ')).toEqual({});
  });

  it('의견이 차 있으면 다듬은 값을 싣는다', () => {
    expect(toApproveBody('합성 승인 의견')).toEqual({ comment: '합성 승인 의견' });
  });

  it('앞뒤 공백을 걷어 낸다', () => {
    expect(toApproveBody('  합성 승인 의견  ')).toEqual({ comment: '합성 승인 의견' });
  });

  it('의견 가운데의 공백과 줄바꿈은 건드리지 않는다', () => {
    expect(toApproveBody(' 앞줄\n  뒷줄 ')).toEqual({ comment: '앞줄\n  뒷줄' });
  });
});

describe('toRejectBody', () => {
  it('의견이 공백만이면 보낼 본문을 만들지 않는다', () => {
    expect(toRejectBody('   ')).toBeNull();
    expect(toRejectBody('\n\t')).toBeNull();
  });

  it('의견이 비면 보낼 본문을 만들지 않는다', () => {
    expect(toRejectBody('')).toBeNull();
  });

  it('의견이 차 있으면 다듬은 값을 필수 필드로 싣는다', () => {
    expect(toRejectBody('합성 반려 사유')).toEqual({ comment: '합성 반려 사유' });
  });

  it('앞뒤 공백을 걷어 낸 값을 싣는다', () => {
    expect(toRejectBody('  합성 반려 사유\n')).toEqual({ comment: '합성 반려 사유' });
  });
});

describe('decisionBlockedReason', () => {
  it('내 차례가 아니면 승인과 반려가 모두 막히고 사유가 컨트롤 이름으로 시작한다', () => {
    expect(decisionBlockedReason('approve', { isMyTurn: false, comment: '합성 의견' })).toBe(
      t.decision.blockedNotMyTurn(t.decision.approve),
    );
    expect(decisionBlockedReason('reject', { isMyTurn: false, comment: '합성 의견' })).toBe(
      t.decision.blockedNotMyTurn(t.decision.reject),
    );
  });

  it('내 차례가 아니고 의견도 비면 차례 사유를 낸다', () => {
    expect(decisionBlockedReason('reject', { isMyTurn: false, comment: '' })).toBe(
      t.decision.blockedNotMyTurn(t.decision.reject),
    );
  });

  it('내 차례면 승인은 의견이 비어도 열린다', () => {
    expect(decisionBlockedReason('approve', { isMyTurn: true, comment: '' })).toBeNull();
    expect(decisionBlockedReason('approve', { isMyTurn: true, comment: '   ' })).toBeNull();
  });

  it('내 차례여도 반려는 의견이 비면 막히고 사유가 다르다', () => {
    const reason = decisionBlockedReason('reject', { isMyTurn: true, comment: '' });

    expect(reason).toBe(t.decision.blockedNoComment(t.decision.reject));
    expect(reason).not.toBe(t.decision.blockedNotMyTurn(t.decision.reject));
  });

  it('공백만인 의견은 적지 않은 것과 같다', () => {
    expect(decisionBlockedReason('reject', { isMyTurn: true, comment: ' \n ' })).toBe(
      t.decision.blockedNoComment(t.decision.reject),
    );
  });

  it('내 차례이고 의견이 차 있으면 반려가 열린다', () => {
    expect(
      decisionBlockedReason('reject', { isMyTurn: true, comment: '합성 반려 사유' }),
    ).toBeNull();
  });
});

describe('DECISION_KNOWN_FIELDS', () => {
  it('의견 하나뿐이다', () => {
    expect(DECISION_KNOWN_FIELDS).toEqual([DECISION_COMMENT_FIELD]);
  });

  it('계약이 두 본문에 쓰는 이름과 같다', () => {
    expect(toRejectBody('합성 반려 사유')).toHaveProperty(DECISION_COMMENT_FIELD);
    expect(toApproveBody('합성 승인 의견')).toHaveProperty(DECISION_COMMENT_FIELD);
  });
});
