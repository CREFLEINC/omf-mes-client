import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  APPROVED_APPROVAL_STATUS_CODES,
  hasPostedLine,
  isApprovalJudgePending,
  isApproved,
  isLinePosted,
  readPostApproval,
  readSubmission,
  REJECTION_DECISION_CODES,
  toRequestProgressView,
  toStepProgressViews,
} from './approval-progress';
import {
  approvalRequestDetailFixture,
  contradictoryApprovalDetailFixture,
  goodsIssueLineFixtures,
  SAMPLE_APPROVED_STATUS,
  SAMPLE_REJECTION_DECISION,
} from './fixtures';
import type { ApprovalStepResponse, IssueLineView } from './types';

const t = messages.disposalIssue;

const step = (overrides: Partial<ApprovalStepResponse> = {}): ApprovalStepResponse => ({
  stepNo: 1,
  approverId: 9551,
  approverName: '합성 승인자 가',
  decisionCode: null,
  decisionAt: null,
  decisionComment: null,
  isMine: false,
  isCurrent: false,
  ...overrides,
});

const line = (overrides: Partial<IssueLineView> = {}): IssueLineView =>
  ({
    ...goodsIssueLineFixtures[0],
    ...overrides,
  }) as IssueLineView;

describe('자리표시 — 지금은 비어 있다', () => {
  it('승인 완료 상태는 운영 목록을 기다리고 반려는 고정 OpenAPI 값을 쓴다', () => {
    expect(APPROVED_APPROVAL_STATUS_CODES).toEqual([]);
    expect(REJECTION_DECISION_CODES).toEqual(['REJECTED']);
  });

  it('비어 있으면 승인 판정을 할 수 없다고 말한다', () => {
    expect(isApprovalJudgePending([])).toBe(true);
    expect(isApprovalJudgePending([SAMPLE_APPROVED_STATUS])).toBe(false);
  });

  it('자리표시가 비어 있는 동안 어떤 상태 코드도 승인으로 읽히지 않는다', () => {
    expect(isApproved(SAMPLE_APPROVED_STATUS, [])).toBe(false);
    expect(isApproved('SAMPLE_AP_STATUS_B', [])).toBe(false);
  });

  it('자리표시를 채우면 그 코드만 승인이 된다', () => {
    expect(isApproved(SAMPLE_APPROVED_STATUS, [SAMPLE_APPROVED_STATUS])).toBe(true);
    expect(isApproved('SAMPLE_AP_STATUS_B', [SAMPLE_APPROVED_STATUS])).toBe(false);
  });
});

describe('readPostApproval — 처리를 잠글 근거가 있는가', () => {
  it('자리표시가 비면 읽은 진행이 무엇이든 판정을 미룬다', () => {
    expect(readPostApproval([], { isApproved: false })).toEqual({ kind: 'judgePending' });
    expect(readPostApproval([], { isApproved: true })).toEqual({ kind: 'judgePending' });
    expect(readPostApproval([], null)).toEqual({ kind: 'judgePending' });
  });

  it('자리표시를 채우면 승인 여부로 갈린다', () => {
    expect(readPostApproval([SAMPLE_APPROVED_STATUS], { isApproved: true })).toEqual({
      kind: 'approved',
    });
    expect(readPostApproval([SAMPLE_APPROVED_STATUS], { isApproved: false })).toEqual({
      kind: 'notApproved',
    });
  });

  it('자리표시가 찼어도 진행을 못 읽었으면 잠그지 않는다', () => {
    expect(readPostApproval([SAMPLE_APPROVED_STATUS], null)).toEqual({ kind: 'unread' });
  });
});

describe('readSubmission — 상신 여부 세 갈래', () => {
  it('값이 없으면 미상신이다', () => {
    expect(readSubmission(null)).toEqual({ kind: 'notSubmitted' });
    expect(readSubmission(undefined)).toEqual({ kind: 'notSubmitted' });
  });

  it('값이 있으면 그 값을 그대로 나른다', () => {
    expect(readSubmission(9521)).toEqual({ kind: 'submitted', approvalRequestId: 9521 });
  });

  it('조회 조각으로 쓸 수 없는 값은 미상신도 상신도 아니다', () => {
    expect(readSubmission(0)).toEqual({ kind: 'unusable' });
    expect(readSubmission(-1)).toEqual({ kind: 'unusable' });
    expect(readSubmission(1.5)).toEqual({ kind: 'unusable' });
    expect(readSubmission(Number.NaN)).toEqual({ kind: 'unusable' });
  });

  it('값을 바꾸지 않는다', () => {
    const submission = readSubmission(9521);

    expect(submission.kind === 'submitted' ? submission.approvalRequestId : null).toBe(9521);
  });
});

describe('전기 여부 — 원장 라인 유무로만 갈린다', () => {
  it('원장 라인이 있으면 전기된 줄이다', () => {
    expect(isLinePosted(line({ inventoryTransactionLineId: 9531 }))).toBe(true);
    expect(isLinePosted(line({ inventoryTransactionLineId: null }))).toBe(false);
  });

  it('한 줄이라도 전기됐으면 그 전표는 전기가 시작된 것이다', () => {
    expect(hasPostedLine(goodsIssueLineFixtures)).toBe(true);
    expect(
      hasPostedLine(
        goodsIssueLineFixtures.map((row) => ({ ...row, inventoryTransactionLineId: null })),
      ),
    ).toBe(false);
  });

  it('라인이 없으면 전기되지 않은 것으로 본다', () => {
    expect(hasPostedLine([])).toBe(false);
  });
});

describe('toStepProgressViews — 단계 배열을 그릴 값으로', () => {
  it('차례를 바꾸지 않는다', () => {
    const views = toStepProgressViews([step({ stepNo: 2 }), step({ stepNo: 1 })], []);

    expect(views.map((view) => view.stepNo)).toEqual([2, 1]);
  });

  it('단계 번호를 다시 매기지 않는다', () => {
    const views = toStepProgressViews([step({ stepNo: 7 })], []);

    expect(views[0]?.stepNo).toBe(7);
  });

  it('결재 기록이 없으면 차례인가로 갈린다', () => {
    expect(toStepProgressViews([step({ isCurrent: true })], [])[0]?.status).toBe('current');
    expect(toStepProgressViews([step({ isCurrent: false })], [])[0]?.status).toBe('pending');
  });

  it('결재 기록이 있으면 차례 표시보다 그것이 앞선다', () => {
    const views = toStepProgressViews([step({ decisionCode: 'APPROVED', isCurrent: true })], []);

    expect(views[0]?.status).toBe('complete');
  });

  it('반려 목록을 비워 주입하면 어떤 코드도 반려가 되지 않는다', () => {
    const views = toStepProgressViews([step({ decisionCode: SAMPLE_REJECTION_DECISION })], []);

    expect(views[0]?.status).toBe('complete');
  });

  it('반려 자리표시를 채우면 그 코드가 반려가 된다', () => {
    const views = toStepProgressViews(
      [step({ decisionCode: SAMPLE_REJECTION_DECISION })],
      [SAMPLE_REJECTION_DECISION],
    );

    expect(views[0]?.status).toBe('rejected');
  });

  it('결재 결과 코드를 그대로 낸다', () => {
    const views = toStepProgressViews([step({ decisionCode: 'APPROVED' })], []);

    expect(views[0]?.decisionCode).toBe('APPROVED');
  });

  it('빈 문자열로 온 값은 없음으로 읽는다', () => {
    const views = toStepProgressViews(
      [
        step({
          decisionCode:
            '' as never ,
          decisionAt: '',
          decisionComment: '',
        }),
      ],
      [],
    );

    expect(views[0]?.decisionCode).toBeNull();
    expect(views[0]?.decisionAtText).toBeNull();
    expect(views[0]?.decisionComment).toBeNull();
  });

  it('결재 시각을 읽을 수 있는 표기로 낸다', () => {
    const views = toStepProgressViews([step({ decisionAt: '2026-08-08T15:02:00+09:00' })], []);

    expect(views[0]?.decisionAtText).toBe('2026-08-08 13:02');
  });

  it('승인자 이름이 비면 그 사실을 적고 번호를 내지 않는다', () => {
    const views = toStepProgressViews([step({ approverName: '  ', approverId: 9552 })], []);

    expect(views[0]?.approverLabel).toBe(t.values.unknownApprover);
    expect(views[0]?.approverLabel).not.toContain('9552');
  });

  it('결재 전 단계에만 대기 글자가 붙는다', () => {
    expect(toStepProgressViews([step({ isCurrent: true })], [])[0]?.waitingText).toBe(
      t.progress.waitingCurrent,
    );
    expect(toStepProgressViews([step({ isCurrent: false })], [])[0]?.waitingText).toBe(
      t.progress.waitingPending,
    );
    expect(
      toStepProgressViews([step({ decisionCode: 'APPROVED' })], [])[0]?.waitingText,
    ).toBeNull();
  });

  it('내 단계 표식을 나르지 않는다', () => {
    const view: Record<string, unknown> = {
      ...toStepProgressViews([step({ isMine: true })], [])[0],
    };

    expect(view).not.toHaveProperty('isMine');
  });
});

describe('toRequestProgressView — 구획이 그리는 것 전부', () => {
  const view = toRequestProgressView(approvalRequestDetailFixture, []);

  it('요청번호·유형·상태를 서버 값 그대로 낸다', () => {
    expect(view.requestNo).toBe('AP-2026-800001');
    expect(view.approvalTypeCode).toBe('GOODS_ISSUE_DISPOSAL');
    expect(view.statusCode).toBe('SAMPLE_AP_STATUS_A');
  });

  it('상신자와 상신일을 낸다', () => {
    expect(view.requesterLabel).toBe('합성 상신자 가');
    expect(view.requestedAtText).toBe('2026-08-08 12:35');
  });

  it('사유 전문을 줄 단위로 낸다', () => {
    expect(view.reasonLines).toEqual(['합성 폐기 사유 첫 줄', '', '둘째 문단 — 근거를 적는 자리']);
  });

  it('위치를 서버가 준 두 수로 말한다', () => {
    expect(view.positionText).toBe(t.progress.position(4, 4));
  });

  it('모순되는 응답에서도 서버 값을 따른다', () => {
    const contradictory = toRequestProgressView(contradictoryApprovalDetailFixture, []);

    expect(contradictory.positionText).toBe(t.progress.position(3, 3));
    expect(contradictory.positionText).not.toBe(t.progress.position(1, 1));
  });

  it('종료된 요청은 그 사실을 말한다', () => {
    const finished = toRequestProgressView(
      {
        ...approvalRequestDetailFixture,
        request: { ...approvalRequestDetailFixture.request, currentStepNo: null },
      },
      [],
    );

    expect(finished.positionText).toBe(t.progress.finished(4));
  });

  it('종료 여부로 승인을 판정하지 않는다', () => {
    const finished = toRequestProgressView(
      {
        ...approvalRequestDetailFixture,
        request: { ...approvalRequestDetailFixture.request, currentStepNo: null },
      },
      [],
    );

    expect(finished.isApproved).toBe(false);
  });

  it('승인 자리표시를 채우면 그 요청이 승인으로 읽힌다', () => {
    expect(view.isApproved).toBe(false);
    expect(
      toRequestProgressView(approvalRequestDetailFixture, [], [SAMPLE_APPROVED_STATUS]).isApproved,
    ).toBe(true);
  });

  it('결재하는 화면의 표기를 나르지 않는다', () => {
    const plain: Record<string, unknown> = { ...view };

    expect(plain).not.toHaveProperty('turnText');
    expect(plain).not.toHaveProperty('isMyTurn');
  });

  it('단계가 없으면 빈 배열이다', () => {
    const noSteps = toRequestProgressView({ ...approvalRequestDetailFixture, steps: [] }, []);

    expect(noSteps.steps).toEqual([]);
  });

  it('내부 번호를 나르지 않는다', () => {
    const plain: Record<string, unknown> = { ...view };

    for (const key of ['approvalRequestId', 'requestedBy', 'targetId']) {
      expect(plain).not.toHaveProperty(key);
    }

    expect(JSON.stringify(view)).not.toContain('9521');
    expect(JSON.stringify(view)).not.toContain('9541');
  });
});
