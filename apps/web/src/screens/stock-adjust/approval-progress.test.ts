import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  APPROVED_APPROVAL_STATUS_CODES,
  REJECTION_DECISION_CODES,
  isApprovalJudgePending,
  isApproved,
  readPosting,
  readSubmission,
  toRequestProgressView,
  toStepProgressViews,
} from './approval-progress';
import {
  SAMPLE_APPROVED_STATUS,
  SAMPLE_REJECTION_DECISION,
  approvalRequestDetailBody,
  approvalStep,
} from './fixtures';

const t = messages.stockAdjust;

describe('자리표시 배열', () => {
  it('승인 완료 상태는 운영 목록을 기다리고 반려는 고정 OpenAPI 값을 쓴다', () => {
    expect(APPROVED_APPROVAL_STATUS_CODES).toEqual([]);
    expect(REJECTION_DECISION_CODES).toEqual(['REJECTED']);
  });

  it('비어 있는 동안 어떤 코드도 승인이 아니다', () => {
    expect(isApprovalJudgePending(APPROVED_APPROVAL_STATUS_CODES)).toBe(true);
    expect(isApproved(SAMPLE_APPROVED_STATUS, APPROVED_APPROVAL_STATUS_CODES)).toBe(false);
  });

  it('채우면 그 코드가 승인이 된다', () => {
    expect(isApprovalJudgePending([SAMPLE_APPROVED_STATUS])).toBe(false);
    expect(isApproved(SAMPLE_APPROVED_STATUS, [SAMPLE_APPROVED_STATUS])).toBe(true);
  });

  it('채워도 목록에 없는 코드는 승인이 아니다', () => {
    expect(isApproved('SAMPLE_AP_STATUS_B', [SAMPLE_APPROVED_STATUS])).toBe(false);
  });
});

describe('readSubmission', () => {
  it('값이 없으면 아직 상신되지 않은 것이다', () => {
    expect(readSubmission(null)).toEqual({ kind: 'notSubmitted' });
    expect(readSubmission(undefined)).toEqual({ kind: 'notSubmitted' });
  });

  it('쓸 수 있는 값이면 그대로 나른다 — 가공하지 않는다', () => {
    expect(readSubmission(9801)).toEqual({ kind: 'submitted', approvalRequestId: 9801 });
  });

  it.each([0, -3, 1.5, Number.NaN])('조회 조각으로 쓸 수 없는 값 %o은 부르지 않는다', (raw) => {
    expect(readSubmission(raw)).toEqual({ kind: 'unusable' });
  });
});

describe('readPosting', () => {
  it('전기 응답을 받은 적이 없으면 전기되지 않은 것이다', () => {
    expect(readPosting(null)).toEqual({ kind: 'notPosted' });
  });

  it('전기 시각이 오면 그 시각을 읽어 보인다', () => {
    expect(
      readPosting({ adjustedAt: '2026-08-18T14:05:00+09:00', statusCode: 'SAMPLE_IA_STATUS_B' }),
    ).toEqual({
      kind: 'posted',
      at: { kind: 'known', text: '2026-08-18 12:05' },
      statusCode: 'SAMPLE_IA_STATUS_B',
    });
  });

  it.each([null, '', '   '])('전기 시각이 %o으로 오면 전기됐되 시각을 모른다', (raw) => {
    expect(readPosting({ adjustedAt: raw, statusCode: 'SAMPLE_IA_STATUS_B' })).toEqual({
      kind: 'posted',
      at: { kind: 'unknown' },
      statusCode: 'SAMPLE_IA_STATUS_B',
    });
  });

  it.each(['SAMPLE_IA_STATUS_A', 'SAMPLE_IA_STATUS_B', '', 'POSTED'])(
    '상태 코드가 %o이어도 전기 판정이 달라지지 않는다',
    (statusCode) => {
      expect(readPosting({ adjustedAt: '2026-08-18T14:05:00+09:00', statusCode }).kind).toBe(
        'posted',
      );
      expect(readPosting(null).kind).toBe('notPosted');
    },
  );

  it('알아보지 못하는 시각은 원문 그대로 낸다', () => {
    expect(readPosting({ adjustedAt: '어제 오후', statusCode: 'SAMPLE_IA_STATUS_B' })).toEqual({
      kind: 'posted',
      at: { kind: 'known', text: '어제 오후' },
      statusCode: 'SAMPLE_IA_STATUS_B',
    });
  });
});

describe('toStepProgressViews', () => {
  it('결재 기록이 있으면 완료다', () => {
    const [view] = toStepProgressViews([approvalStep()], REJECTION_DECISION_CODES);

    expect(view?.status).toBe('complete');
    expect(view?.decisionCode).toBe('APPROVED');
  });

  it('결재된 단계는 지금 차례로 와도 완료다', () => {
    const [view] = toStepProgressViews(
      [approvalStep({ isCurrent: true })],
      REJECTION_DECISION_CODES,
    );

    expect(view?.status).toBe('complete');
  });

  it('결재 전이고 지금 차례면 진행 중이다', () => {
    const [view] = toStepProgressViews(
      [approvalStep({ decisionCode: null, isCurrent: true })],
      REJECTION_DECISION_CODES,
    );

    expect(view?.status).toBe('current');
    expect(view?.waitingText).toBe(t.progress.waitingCurrent);
  });

  it('결재 전이고 차례가 아니면 대기다', () => {
    const [view] = toStepProgressViews(
      [approvalStep({ decisionCode: null, isCurrent: false })],
      REJECTION_DECISION_CODES,
    );

    expect(view?.status).toBe('pending');
    expect(view?.waitingText).toBe(t.progress.waitingPending);
  });

  it('고정 반려 코드는 반려로 그린다', () => {
    const [view] = toStepProgressViews(
      [approvalStep({ decisionCode: SAMPLE_REJECTION_DECISION })],
      REJECTION_DECISION_CODES,
    );

    expect(view?.status).toBe('rejected');
  });

  it('반려 자리표시를 채우면 그 코드가 반려가 된다', () => {
    const [view] = toStepProgressViews(
      [approvalStep({ decisionCode: SAMPLE_REJECTION_DECISION })],
      [SAMPLE_REJECTION_DECISION],
    );

    expect(view?.status).toBe('rejected');
  });

  it('단계 번호를 다시 매기지 않는다', () => {
    const views = toStepProgressViews(approvalRequestDetailBody().steps, REJECTION_DECISION_CODES);

    expect(views.map((view) => view.stepNo)).toEqual([1, 4]);
  });

  it('승인자 이름이 비어 오면 그 사실을 적는다', () => {
    const [view] = toStepProgressViews(
      [approvalStep({ approverName: '' })],
      REJECTION_DECISION_CODES,
    );

    expect(view?.approverLabel).toBe(t.values.unknownApprover);
    expect(view?.approverLabel).not.toContain('9811');
  });

  it('결재된 단계에는 기다림 문구가 없다', () => {
    const [view] = toStepProgressViews([approvalStep()], REJECTION_DECISION_CODES);

    expect(view?.waitingText).toBeNull();
    expect(view?.decisionAtText).toBe('2026-08-18 13:02');
  });
});

describe('toRequestProgressView', () => {
  it('업무 번호와 요청 정보를 옮긴다', () => {
    const view = toRequestProgressView(
      approvalRequestDetailBody(),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.requestNo).toBe('SAMPLE-AP-0001');
    expect(view.approvalTypeCode).toBe('INVENTORY_ADJUSTMENT');
    expect(view.statusCode).toBe('SAMPLE_AP_STATUS_A');
    expect(view.requesterLabel).toBe('합성 상신자 가');
    expect(view.requestedAtText).toBe('2026-08-18 12:35');
  });

  it('내 차례 표기를 나르지 않는다', () => {
    const view = toRequestProgressView(
      approvalRequestDetailBody(),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.requestNo).toBe('SAMPLE-AP-0001');
    expect(view).not.toHaveProperty('isMyTurn');
    for (const step of view.steps) expect(step).not.toHaveProperty('isMine');
  });

  it('사유 전문을 줄로 나눠 옮긴다', () => {
    const view = toRequestProgressView(
      approvalRequestDetailBody(),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.reasonLines).toEqual(['합성 조정 사유 첫 줄', '', '둘째 문단 — 근거를 적는 자리']);
  });

  it.each(['', '   '])('사유가 %j이면 그 사실을 한 줄로 적는다', (reason) => {
    const view = toRequestProgressView(
      approvalRequestDetailBody({ reason }),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.reasonLines).toEqual([t.progress.emptyReason]);
  });

  it('위치를 서버가 준 두 수로 말한다', () => {
    const view = toRequestProgressView(
      approvalRequestDetailBody({ currentStepNo: 2, totalStepNo: 3 }),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.positionText).toBe(t.progress.position(2, 3));
  });

  it('결재가 끝났으면 종료로 말한다', () => {
    const view = toRequestProgressView(
      approvalRequestDetailBody({ currentStepNo: null, totalStepNo: 3 }),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.positionText).toBe(t.progress.finished(3));
  });

  it('결재가 끝났어도 자리표시가 비어 있으면 승인으로 읽지 않는다', () => {
    const view = toRequestProgressView(
      approvalRequestDetailBody({ currentStepNo: null }),
      REJECTION_DECISION_CODES,
      APPROVED_APPROVAL_STATUS_CODES,
    );

    expect(view.isApproved).toBe(false);
  });

  it('자리표시를 채우면 그 상태가 승인이 된다', () => {
    const approved = toRequestProgressView(approvalRequestDetailBody(), REJECTION_DECISION_CODES, [
      SAMPLE_APPROVED_STATUS,
    ]);
    const other = toRequestProgressView(
      approvalRequestDetailBody({ statusCode: 'SAMPLE_AP_STATUS_B' }),
      REJECTION_DECISION_CODES,
      [SAMPLE_APPROVED_STATUS],
    );

    expect(approved.isApproved).toBe(true);
    expect(other.isApproved).toBe(false);
  });
});
