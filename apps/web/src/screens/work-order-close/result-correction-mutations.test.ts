import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { workOrderCloseKeys } from './queries';
import {
  isProductionResultApprovalRequired,
  useProductionResultApprovalRequest,
  useProductionResultCorrection,
} from './result-correction-mutations';

describe('정정 승인 필요 응답', () => {
  it('계약의 화면 단위 400을 승인 동선으로 보낸다', () => {
    expect(
      isProductionResultApprovalRequired({
        kind: 'validation',
        errors: [{ scope: 'screen', code: 'APPROVAL_REQUIRED', message: '승인이 필요합니다.' }],
      }),
    ).toBe(true);
    expect(isProductionResultApprovalRequired({ kind: 'http', status: 400 })).toBe(true);
  });

  it('필드 오류와 다른 실패는 승인 필요로 오인하지 않는다', () => {
    expect(
      isProductionResultApprovalRequired({
        kind: 'validation',
        errors: [{ scope: 'field', field: 'reasonCode', code: 'REQUIRED', message: '필수입니다.' }],
      }),
    ).toBe(false);
    expect(isProductionResultApprovalRequired({ kind: 'network' })).toBe(false);
  });
});

/* 정정 저장 · 정정 상신 뒤 함께 낡는 캐시(omf-all-around#388). */
describe('정정 쓰기 뒤 캐시 갱신', () => {
  const RESULT_ID = 7301;
  const WORK_ORDER_ID = 8301;
  const postRoute = (action: 'correct' | 'request-approval', body: unknown) => ({
    match: (request: Request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname ===
        `/production/production-results/${String(RESULT_ID)}:${action}`,
    respond: () => jsonResponse(body, { status: action === 'correct' ? 200 : 202 }),
  });

  it('정정 저장이 성공하면 후보 목록 · 상세 · 최종 마감 미리보기를 무효화한다', async () => {
    const { result, queryClient } = renderHookWithProviders(
      () => useProductionResultCorrection(RESULT_ID, WORK_ORDER_ID, () => undefined),
      { fetch: createStubFetch([postRoute('correct', { productionResultId: RESULT_ID })]) },
    );
    const candidatesKey = workOrderCloseKeys.candidates({
      statusCode: 'CLOSED',
      completionJudgmentCode: null,
      productionOrderId: null,
      plannedStartFrom: null,
      plannedStartTo: null,
      page: 1,
    });
    const detailKey = workOrderCloseKeys.detail(WORK_ORDER_ID);
    const previewKey = workOrderCloseKeys.finalClosePreview(WORK_ORDER_ID);
    const resultsKey = workOrderCloseKeys.results(WORK_ORDER_ID);
    for (const key of [candidatesKey, detailKey, previewKey, resultsKey]) {
      queryClient.setQueryData(key, {});
    }

    act(() => {
      result.current.write({ reasonCode: 'SYN_REASON', goodQty: 9 });
    });

    await waitFor(() => expect(queryClient.getQueryState(candidatesKey)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(previewKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(resultsKey)?.isInvalidated).toBe(true);
  });

  it('정정 상신이 성공하면 결재함 숫자 캐시를 무효화한다', async () => {
    const { result, queryClient } = renderHookWithProviders(
      () => useProductionResultApprovalRequest(RESULT_ID, () => undefined),
      { fetch: createStubFetch([postRoute('request-approval', { approvalRequestId: 7101 })]) },
    );
    const inboxCountKey = ['approval-requests', 'pending-count'];
    queryClient.setQueryData(inboxCountKey, { items: [], page: { total: 0 } });

    act(() => {
      result.current.write({ reason: '합성 정정 사유' });
    });

    await waitFor(() => {
      expect(queryClient.getQueryState(inboxCountKey)?.isInvalidated).toBe(true);
    });
  });
});
