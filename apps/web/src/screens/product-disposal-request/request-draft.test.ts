import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import type { RouteState } from './queries';
import {
  EMPTY_DRAFT,
  requestLockReason,
  toApprovalRequestCreate,
  toGoodsIssueCreate,
  withOccurrence,
  type DisposalDraft,
  type ResolvedPlacement,
} from './request-draft';
import type { DisposalTarget } from './types';

const lock = messages.productDisposalRequest.lock;

const NOW = new Date('2026-09-09T10:20:30+09:00');

const TARGET: DisposalTarget = {
  dispositionDecisionId: 7001,
  nonconformanceId: 3001,
  nonconformanceNo: 'NC-2026-0071',
  dispositionTypeCode: 'SCRAP',
  decisionQty: 40,
  uomId: 3,
  reason: '재작업 불가 — 변형 손상',
  decidedByName: '김품질',
  decidedAt: '2026-09-07T10:00:00+09:00',
  lotId: 9001,
  lotNo: 'FG-0288',
  itemId: 501,
};

const PLACEMENT: ResolvedPlacement = {
  warehouseId: 11,
  placements: [{ lotId: 9001, warehouseId: 11, locationId: 77, onHandQty: 100 }],
};

const DRAFT: DisposalDraft = {
  reason: '재작업 불가 — 변형 손상',
  isSelfDisposal: true,
  partnerId: '',
  issueReasonCode: 'DEFECT_AFTER_RECEIPT',
  issueTypeCode: 'OTHER',
};

const FOUND: RouteState = { kind: 'found' };

const gate = (over: Partial<Parameters<typeof requestLockReason>[0]> = {}) => ({
  targets: [TARGET],
  draft: DRAFT,
  route: FOUND,
  isSaving: false,
  ...over,
});

const payload = (over: Partial<DisposalDraft> = {}) =>
  toGoodsIssueCreate({
    ...gate({ draft: { ...DRAFT, ...over } }),
    placement: PLACEMENT,
  });

describe('requestLockReason — 「승인 요청」을 막는 사유', () => {
  it('다 갖추면 막지 않는다', () => {
    expect(requestLockReason(gate())).toBeUndefined();
  });

  it('대상이 없으면 대상 선택을 사유로 낸다', () => {
    expect(requestLockReason(gate({ targets: [] }))).toBe(lock.selectNone);
  });

  it('사유가 비면 사유 입력을 사유로 낸다', () => {
    expect(requestLockReason(gate({ draft: { ...DRAFT, reason: '  ' } }))).toBe(lock.reason);
  });

  it('결재선이 없으면 결재선을 사유로 낸다', () => {
    expect(requestLockReason(gate({ route: { kind: 'missing' } }))).toBe(lock.route);
  });

  it('폐기 사유가 비면 그것을 사유로 낸다', () => {
    const draft = { ...DRAFT, issueReasonCode: '  ' };

    expect(requestLockReason(gate({ draft }))).toBe(lock.issueReason);
  });

  it('자체 폐기도 거래처도 정하지 않았으면 도착지를 사유로 낸다', () => {
    const draft = { ...DRAFT, isSelfDisposal: false, partnerId: '' };

    expect(requestLockReason(gate({ draft }))).toBe(lock.destination);
  });

  it('막는 사유가 있으면 본문도 만들어지지 않는다', () => {
    const draft = { ...DRAFT, issueReasonCode: '' };

    expect(requestLockReason(gate({ draft }))).toBeDefined();
    expect(payload({ issueReasonCode: '' })).toBeNull();
  });

  it('기준값을 기다리며 잠기지 않는다', () => {
    expect(requestLockReason(gate())).not.toBe(lock.selectNone);
    expect(requestLockReason(gate())).toBeUndefined();
  });
});

describe('toGoodsIssueCreate — 전표 본문', () => {
  it('원천이 처분 결정이고 그 식별자를 짝으로 싣는다', () => {
    expect(payload()?.sourceDocumentTypeCode).toBe('DISPOSITION_DECISION');
    expect(payload()?.sourceDocumentId).toBe(7001);
  });

  it('즉시 전기하지 않는다', () => {
    expect(payload()?.postImmediately).toBe(false);
  });

  it('시각 세 칸을 본문 조립이 싣지 않는다', () => {
    const body = payload();

    expect(body).not.toHaveProperty('issuedAt');
    expect(body).not.toHaveProperty('businessDate');
    expect(body).not.toHaveProperty('occurredAt');
  });

  it('출고 줄이 고른 대상의 품목·LOT·수량·단위와 푼 위치를 싣는다', () => {
    expect(payload()?.lines).toEqual([
      { itemId: 501, lotId: 9001, issueQty: 40, uomId: 3, sourceLocationId: 77 },
    ]);
    expect(payload()?.sourceWarehouseId).toBe(11);
  });

  it('자체 폐기면 도착지 두 칸을 함께 비운다', () => {
    const body = payload({ isSelfDisposal: true });

    expect(body?.destinationTypeCode).toBeNull();
    expect(body?.destinationId).toBeNull();
  });

  it('폐기 거래처를 고르면 도착지 짝을 함께 싣는다', () => {
    const body = payload({ isSelfDisposal: false, partnerId: '303' });

    expect(body?.destinationTypeCode).toBe('DISPOSAL_SITE');
    expect(body?.destinationId).toBe(303);
  });

  it('요청 사유를 전표 비고에 싣지 않는다', () => {
    const body = payload();

    expect(body?.remarks).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('재작업 불가 — 변형 손상');
  });

  it('푼 자리에 없는 LOT 이 섞이면 본문을 만들지 않는다', () => {
    const other: DisposalTarget = { ...TARGET, dispositionDecisionId: 7002, lotId: 9002 };

    const body = toGoodsIssueCreate({
      ...gate({ targets: [TARGET, other] }),
      placement: PLACEMENT,
    });

    expect(body).toBeNull();
  });

  it('막을 사유가 있으면 본문을 만들지 않는다', () => {
    const body = toGoodsIssueCreate({
      ...gate({ targets: [] }),
      placement: PLACEMENT,
    });

    expect(body).toBeNull();
  });
});

describe('withOccurrence — 보내는 순간의 시각', () => {
  const draft = payload();

  it('영업일이 누른 순간의 로컬 날짜다', () => {
    expect(draft).not.toBeNull();
    expect(withOccurrence(draft!, NOW).businessDate).toBe('2026-09-09');
  });

  it('발생 시각이 제출 순간이다', () => {
    expect(withOccurrence(draft!, NOW).occurredAt).toBe(NOW.toISOString());
  });

  it('같은 초안은 시각이 달라도 얹기 전 본문이 같다', () => {
    const later = new Date(NOW.getTime() + 5_000);

    expect(JSON.stringify(draft)).toBe(JSON.stringify(payload()));
    expect(withOccurrence(draft!, NOW).occurredAt).not.toBe(
      withOccurrence(draft!, later).occurredAt,
    );
  });
});

describe('toApprovalRequestCreate — 상신 본문', () => {
  it('사유만 싣는다', () => {
    expect(toApprovalRequestCreate(DRAFT)).toEqual({ reason: '재작업 불가 — 변형 손상' });
  });

  it('앞뒤 공백을 걷어 낸다', () => {
    expect(toApprovalRequestCreate({ ...DRAFT, reason: '  변형 손상  ' })).toEqual({
      reason: '변형 손상',
    });
  });

  it('사유가 비면 만들지 않는다', () => {
    expect(toApprovalRequestCreate(EMPTY_DRAFT)).toBeNull();
    expect(toApprovalRequestCreate({ ...DRAFT, reason: '   ' })).toBeNull();
  });
});
