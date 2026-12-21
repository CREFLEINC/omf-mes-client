import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  APPROVED_APPROVAL_STATUS_CODES,
  hasCancelRequest,
  isApproved,
  isCancelRequested,
  readSubmission,
  REJECTION_DECISION_CODES,
  toReasonLines,
  toRequestProgressView,
  toStepProgressViews,
} from './approval-progress';
import { approvalRequestDetail, approvalStep, approvalStepFixtures } from './fixtures';

const t = messages.documentProgress;

describe('결재 코드 두 벌', () => {
  it('승인 완료 코드는 APPROVED 하나다', () => {
    expect(APPROVED_APPROVAL_STATUS_CODES).toEqual(['APPROVED']);
  });

  it('고정 OpenAPI의 반려 결과 코드를 쓴다', () => {
    expect(REJECTION_DECISION_CODES).toEqual(['REJECTED']);
  });
});

describe('readSubmission — 세 갈래 · C4-1 · C4-2', () => {
  it('값이 아예 없으면 요청이 없다', () => {
    expect(readSubmission(null)).toEqual({ kind: 'notSubmitted' });
    expect(readSubmission(undefined)).toEqual({ kind: 'notSubmitted' });
  });

  it('쓸 수 있는 값이면 그대로 나른다', () => {
    expect(readSubmission(9501)).toEqual({ kind: 'submitted', approvalRequestId: 9501 });
  });

  it.each([0, -1, 1.5, Number.NaN])('조회 조각으로 쓸 수 없는 값은 쓸 수 없다고 판정한다', (id) => {
    expect(readSubmission(id)).toEqual({ kind: 'unusable' });
  });
});

describe('hasCancelRequest — 실행 버튼의 근거 · C4-7', () => {
  it('요청이 없으면 거짓이다', () => {
    expect(hasCancelRequest({ kind: 'notSubmitted' })).toBe(false);
  });

  it('요청이 있으면 참이다', () => {
    expect(hasCancelRequest({ kind: 'submitted', approvalRequestId: 9501 })).toBe(true);
  });

  it('조회할 수 없는 값이 와도 요청은 있었던 것으로 본다', () => {
    expect(hasCancelRequest({ kind: 'unusable' })).toBe(true);
  });
});

describe('승인 완료 판정 — C4-6', () => {
  it('APPROVED만 승인이다', () => {
    expect(isApproved('APPROVED', APPROVED_APPROVAL_STATUS_CODES)).toBe(true);
    expect(isApproved('PENDING', APPROVED_APPROVAL_STATUS_CODES)).toBe(false);
    expect(isApproved('REJECTED', APPROVED_APPROVAL_STATUS_CODES)).toBe(false);
    expect(isApproved('WITHDRAWN', APPROVED_APPROVAL_STATUS_CODES)).toBe(false);
  });
});

describe('취소 요청 상태 판정', () => {
  it('전표 상태가 CANCEL_REQUESTED일 때만 취소 요청 중이다', () => {
    expect(isCancelRequested('CANCEL_REQUESTED')).toBe(true);
    expect(isCancelRequested('POSTED')).toBe(false);
    expect(isCancelRequested('REGISTERED')).toBe(false);
    expect(isCancelRequested('CANCELLED')).toBe(false);
  });
});

describe('toReasonLines', () => {
  it('줄바꿈을 줄로 가른다', () => {
    expect(toReasonLines('첫 줄\n둘째 줄')).toEqual(['첫 줄', '둘째 줄']);
  });

  it('캐리지 리턴이 섞여도 줄만 가른다', () => {
    expect(toReasonLines('첫 줄\r\n둘째 줄')).toEqual(['첫 줄', '둘째 줄']);
  });

  it('빈 줄을 버리지 않는다', () => {
    expect(toReasonLines('첫 줄\n\n셋째 줄')).toEqual(['첫 줄', '', '셋째 줄']);
  });
});

describe('toStepProgressViews', () => {
  it('단계 번호가 배열 차례가 아니라 응답의 값이다', () => {
    const views = toStepProgressViews(approvalStepFixtures, []);

    expect(views.map((view) => view.stepNo)).toEqual([11, 12, 13]);
  });

  it('차례를 바꾸지 않는다', () => {
    const views = toStepProgressViews(approvalStepFixtures, []);

    expect(views.map((view) => view.approverLabel)).toEqual([
      '김승인',
      '박검토',
      t.values.unknownApprover,
    ]);
  });

  it('반려 목록을 비워 주입하면 결재된 단계가 완료로 그려진다', () => {
    const [first] = toStepProgressViews([approvalStep({ decisionCode: 'REJECTED' })], []);

    expect(first?.status).toBe('complete');
  });

  it('자리표시를 채우면 그 코드의 단계가 반려가 된다', () => {
    const [first] = toStepProgressViews([approvalStep({ decisionCode: 'REJECTED' })], ['REJECTED']);

    expect(first?.status).toBe('rejected');
  });

  it('결재된 단계는 지금 차례라고 와도 완료다', () => {
    const [first] = toStepProgressViews([approvalStep({ isCurrent: true })], []);

    expect(first?.status).toBe('complete');
  });

  it('결재 전 단계는 차례 여부로 갈린다', () => {
    const views = toStepProgressViews(
      [
        approvalStep({ decisionCode: null, decisionAt: null, isCurrent: true }),
        approvalStep({ decisionCode: null, decisionAt: null, isCurrent: false }),
      ],
      [],
    );

    expect(views.map((view) => view.status)).toEqual(['current', 'pending']);
    expect(views.map((view) => view.waitingText)).toEqual([
      t.approval.waitingCurrent,
      t.approval.waitingPending,
    ]);
  });

  it('결재된 단계에는 기다리는 글자가 없다', () => {
    const [first] = toStepProgressViews([approvalStep()], []);

    expect(first?.waitingText).toBeNull();
    expect(first?.decisionCode).toBe('APPROVED');
  });

  it('빈 의견·빈 결과 코드를 값으로 세우지 않는다', () => {
    const [first] = toStepProgressViews(
      [
        approvalStep({
          decisionCode: '' as never,
          decisionAt: '',
          decisionComment: '',
        }),
      ],
      [],
    );

    expect(first?.decisionCode).toBeNull();
    expect(first?.decisionAtText).toBeNull();
    expect(first?.decisionComment).toBeNull();
  });

  it('결재 시각을 화면 표기로 옮긴다', () => {
    const [first] = toStepProgressViews([approvalStep()], []);

    expect(first?.decisionAtText).toBe('2026-08-06 13:02');
  });
});

describe('toRequestProgressView', () => {
  it('요청 정보를 응답 그대로 옮긴다', () => {
    const view = toRequestProgressView(approvalRequestDetail(), []);

    expect(view.requestNo).toBe('SYN-AP-2026-0001');
    expect(view.approvalTypeCode).toBe('GOODS_RECEIPT_CANCEL');
    expect(view.statusCode).toBe('SYN_APPROVAL_IN_PROGRESS');
    expect(view.requesterLabel).toBe('이상신');
    expect(view.requestedAtText).toBe('2026-08-06 12:20');
  });

  it('사유를 줄째 나른다', () => {
    const view = toRequestProgressView(approvalRequestDetail(), []);

    expect(view.reasonLines).toEqual(['수량 오기입으로 취소합니다', '실사 차이표 대조 완료']);
  });

  it('요청자 이름이 비면 그 사실을 적는다', () => {
    const view = toRequestProgressView(approvalRequestDetail({ requestedByName: '' }), []);

    expect(view.requesterLabel).toBe(t.values.unknownRequester);
    expect(view.requesterLabel).not.toContain('9701');
  });

  it('위치가 서버가 준 두 수로 그려진다', () => {
    const view = toRequestProgressView(approvalRequestDetail(), []);

    expect(view.positionText).toBe(t.approval.position(2, 3));
  });

  it('기다리는 단계가 없으면 종료 문면이 선다', () => {
    const view = toRequestProgressView(approvalRequestDetail({ currentStepNo: null }), []);

    expect(view.positionText).toBe(t.approval.finished(3));
  });

  it('자리표시가 비어 있으면 승인으로 판정하지 않는다', () => {
    const view = toRequestProgressView(
      approvalRequestDetail({ statusCode: 'SYN_APPROVED', currentStepNo: null }),
      [],
      [],
    );

    expect(view.isApproved).toBe(false);
  });

  it('자리표시를 채우면 그 상태가 승인이 된다', () => {
    const view = toRequestProgressView(
      approvalRequestDetail({ statusCode: 'SYN_APPROVED' }),
      [],
      ['SYN_APPROVED'],
    );

    expect(view.isApproved).toBe(true);
  });

  it('반려 자리표시를 채워도 승인 판정은 열리지 않는다', () => {
    const view = toRequestProgressView(
      approvalRequestDetail({ statusCode: 'SYN_APPROVED' }),
      ['REJECTED'],
      [],
    );

    expect(view.isApproved).toBe(false);
  });

  it('단계 배열을 함께 옮긴다', () => {
    const view = toRequestProgressView(approvalRequestDetail(), []);

    expect(view.steps).toHaveLength(3);
    expect(view.steps[0]?.stepNo).toBe(11);
  });
});
