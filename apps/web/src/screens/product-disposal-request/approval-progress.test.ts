import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { toProgressRows } from './approval-progress';

type ApprovalRequest = components['schemas']['ApprovalRequest'];
type ApprovalStep = components['schemas']['ApprovalStep'];

const t = messages.productDisposalRequest.approval;

const request = (over: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  approvalRequestId: 5001,
  approvalRequestNo: 'AR-2026-000051',
  approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
  requestedBy: 12,
  requestedByName: '김물류',
  requestedAt: '2026-09-09T10:00:00+09:00',
  statusCode: 'PENDING',
  reason: '재작업 불가',
  target: {
    targetTypeCode: 'GOODS_ISSUE',
    targetId: 4001,
    displayName: 'GI-2026-000401',
    openable: true,
  },
  currentStepNo: 1,
  totalStepNo: 2,
  isMyTurn: false,
  ...over,
});

const step = (over: Partial<ApprovalStep> = {}): ApprovalStep => ({
  stepNo: 1,
  approverId: 21,
  approverName: '김품질',
  isMine: false,
  isCurrent: true,
  ...over,
});

describe('toProgressRows — 결재 내역', () => {
  it('승인과 반려를 서로 다른 상태로 가른다', () => {
    const steps = toProgressRows({
      request: request({ currentStepNo: null }),
      steps: [
        step({ stepNo: 1, decisionCode: 'APPROVED' }),
        step({ stepNo: 2, decisionCode: 'REJECTED', approverName: '이관리' }),
      ],
    });

    expect(steps[0]?.status).toBe('complete');
    expect(steps[1]?.status).toBe('rejected');
    expect(steps[0]?.decision).toBe(t.approved);
    expect(steps[1]?.decision).toBe(t.rejected);
  });

  it('판정이 비었으면 지금 차례만 진행 중이고 나머지는 대기다', () => {
    const steps = toProgressRows({
      request: request({ currentStepNo: 2 }),
      steps: [
        step({ stepNo: 1, decisionCode: 'APPROVED' }),
        step({ stepNo: 2, approverName: '이관리' }),
        step({ stepNo: 3, approverName: '박대표' }),
      ],
    });

    expect(steps[1]?.status).toBe('current');
    expect(steps[2]?.status).toBe('pending');
    expect(steps[2]?.decision).toBe(t.waiting);
  });

  it('응답이 뒤섞여 와도 단계 번호로 세운다', () => {
    const steps = toProgressRows({
      request: request(),
      steps: [step({ stepNo: 3, approverName: '박대표' }), step({ stepNo: 1 })],
    });

    expect(steps.map((one) => one.stepNo)).toEqual([1, 3]);
  });

  it('승인자 이름이 비어 오면 그 사실을 적는다', () => {
    const steps = toProgressRows({ request: request(), steps: [step({ approverName: '  ' })] });

    expect(steps[0]?.approver).toBe(t.unknownApprover);
  });

  it('내 차례 여부를 화면 값으로 나르지 않는다', () => {
    const steps = toProgressRows({
      request: request(),
      steps: [step({ isMine: true, isCurrent: true })],
    });

    expect(JSON.stringify(steps)).not.toContain('isMine');
    expect(JSON.stringify(steps)).not.toContain('isMyTurn');
  });
});
