import { describe, expect, it } from 'vitest';

import { documentProgress, toProgressResponse } from './fixtures';
import {
  toCancelExecutionView,
  toDocumentProgressDetailView,
  toDocumentProgressView,
  type CancelResultResponse,
  type DocumentProgressDetailResponse,
  type DocumentProgressResponse,
} from './types';

describe('toDocumentProgressView', () => {
  it('쓰는 값만 옮긴다 — 승인 요청 번호·화면 ID는 자리가 없다', () => {
    const response = toProgressResponse(documentProgress()) as DocumentProgressResponse;

    const view = toDocumentProgressView(response);

    expect(view).toEqual({
      documentTypeCode: 'GOODS_RECEIPT',
      documentId: 9001,
      documentNo: 'SYN-GR-2026-0001',
      documentDate: '2026-08-06',
      documentSubTypeCode: 'SYN_SUB_A',
      statusCode: 'SYN_STATUS_A',
      plannedQty: 1200,
      processedQty: 1200,
      remainingQty: 0,
      successorCount: 0,
      cancellable: true,
      cancelBlockedReasonCode: null,
      itemCode: 'SYN-ITEM-001',
      itemCount: 1,
    });
  });

  it('응답에 실려 온 승인 요청 번호와 화면 ID를 담지 않는다', () => {
    const response = toProgressResponse(documentProgress()) as DocumentProgressResponse;

    const view = toDocumentProgressView(response);

    expect(Object.keys(view)).not.toContain('cancelApprovalRequestId');
    expect(Object.keys(view)).not.toContain('screenId');
  });

  it('세부구분과 취소 불가 사유가 오지 않으면 null이다', () => {
    const view = toDocumentProgressView({
      documentTypeCode: 'GOODS_RECEIPT',
      documentId: 9004,
      documentNo: 'SYN-GR-2026-0004',
      documentDate: '2026-08-08',
      statusCode: 'SYN_STATUS_A',
      plannedQty: 10,
      processedQty: 0,
      remainingQty: 10,
      successorCount: 0,
      cancellable: false,
      itemCount: 0,
    });

    expect(view.documentSubTypeCode).toBeNull();
    expect(view.cancelBlockedReasonCode).toBeNull();
    expect(view.itemCode).toBeNull();
  });

  it('빈 문자열로 온 세부구분을 null로 바꾸지 않는다', () => {
    const view = toDocumentProgressView(
      toProgressResponse(documentProgress({ documentSubTypeCode: '' })) as DocumentProgressResponse,
    );

    expect(view.documentSubTypeCode).toBe('');
  });
});

describe('toDocumentProgressDetailView', () => {
  const response = (): DocumentProgressDetailResponse =>
    ({
      progress: toProgressResponse(documentProgress({ statusCode: 'SYN_STATUS_DETAIL' })),
      steps: [
        {
          stepCode: 'SYN_STEP_A',
          occurredAt: '2026-08-06T09:14:00+09:00',
          actorName: '홍길동',
          inventoryTransactionNo: 'SYN-TX-0001',
          businessDate: '2026-08-06',
        },
        { stepCode: 'SYN_STEP_B', occurredAt: '2026-08-06T10:00:00+09:00' },
      ],
      successors: [
        {
          successorTypeCode: 'GOODS_ISSUE',
          successorId: 9101,
          successorNo: 'SYN-GI-2026-0101',
          qty: 400,
          screenId: 'SYN-SCREEN-02',
        },
        {
          successorTypeCode: 'GOODS_ISSUE',
          successorId: 9102,
          successorNo: 'SYN-GI-2026-0102',
          qty: 100,
        },
      ],
      items: [
        {
          itemCode: 'SYN-ITEM-001',
          itemName: '합성 품목 A',
          plannedQty: 200,
          processedQty: 150,
          unitCode: 'KG',
        },
      ],
    }) as DocumentProgressDetailResponse;

  it('품목 줄을 그대로 옮긴다', () => {
    expect(toDocumentProgressDetailView(response()).items).toEqual([
      {
        itemCode: 'SYN-ITEM-001',
        itemName: '합성 품목 A',
        plannedQty: 200,
        processedQty: 150,
        unitCode: 'KG',
      },
    ]);
  });

  it('요약을 상세 응답의 progress에서 옮긴다', () => {
    const view = toDocumentProgressDetailView(response());

    expect(view.progress.statusCode).toBe('SYN_STATUS_DETAIL');
    expect(view.progress.documentNo).toBe('SYN-GR-2026-0001');
  });

  it('요약에는 화면 ID 자리가 없고 상세가 그 값을 든다', () => {
    const view = toDocumentProgressDetailView(response());

    expect(Object.keys(view.progress)).not.toContain('screenId');
    expect(view.screenId).toBe('SYN-SCREEN-01');
  });

  it('오지 않은 선택 필드를 null로 옮긴다', () => {
    const view = toDocumentProgressDetailView(response());

    expect(view.steps[1]).toEqual({
      stepCode: 'SYN_STEP_B',
      occurredAt: '2026-08-06T10:00:00+09:00',
      actorName: null,
      inventoryTransactionNo: null,
      businessDate: null,
    });
    expect(view.successors[1]?.screenId).toBeNull();
  });

  it('단계와 후속의 차례를 응답 그대로 둔다', () => {
    const view = toDocumentProgressDetailView(response());

    expect(view.steps.map((step) => step.stepCode)).toEqual(['SYN_STEP_A', 'SYN_STEP_B']);
    expect(view.successors.map((successor) => successor.successorNo)).toEqual([
      'SYN-GI-2026-0101',
      'SYN-GI-2026-0102',
    ]);
  });

  it('요약에는 승인 요청 번호 자리가 없고 상세가 그 값을 든다', () => {
    const view = toDocumentProgressDetailView(response());

    expect(Object.keys(view.progress)).not.toContain('cancelApprovalRequestId');
    expect(view.cancelApprovalRequestId).toBe(9501);
  });

  it.each([0, -1, 1.5])('조회할 수 없는 값도 그대로 나른다', (raw) => {
    const detail = response();
    const view = toDocumentProgressDetailView({
      ...detail,
      progress: { ...detail.progress, cancelApprovalRequestId: raw },
    });

    expect(view.cancelApprovalRequestId).toBe(raw);
  });

  it('승인 요청 번호가 오지 않으면 null이다', () => {
    const detail = response();
    const { cancelApprovalRequestId: _omitted, ...progress } = detail.progress;
    const view = toDocumentProgressDetailView({ ...detail, progress });

    expect(view.cancelApprovalRequestId).toBeNull();
  });
});

describe('toCancelExecutionView', () => {
  const response = (overrides: Partial<CancelResultResponse> = {}): CancelResultResponse => ({
    documentTypeCode: 'GOODS_ISSUE',
    documentId: 9001,
    statusCode: 'SYN_STATUS_CANCELLED',
    reversed: true,
    reversalTransactionNo: 'SYN-TX-9501',
    reversalBusinessDate: '2026-08-07',
    ...overrides,
  });

  it('쓰는 값만 옮긴다', () => {
    expect(toCancelExecutionView(response())).toEqual({
      statusCode: 'SYN_STATUS_CANCELLED',
      reversed: true,
      reversalTransactionNo: 'SYN-TX-9501',
      reversalBusinessDate: '2026-08-07',
    });
  });

  it('내부 번호와 유형 코드에는 자리가 없다', () => {
    const keys = Object.keys(toCancelExecutionView(response()));

    expect(keys).not.toContain('documentId');
    expect(keys).not.toContain('documentTypeCode');
  });

  it('오지 않은 원장 값을 null로 옮긴다', () => {
    const view = toCancelExecutionView(
      response({ reversed: false, reversalTransactionNo: undefined }),
    );

    expect(view.reversalTransactionNo).toBeNull();
    expect(view.reversed).toBe(false);
  });
});
