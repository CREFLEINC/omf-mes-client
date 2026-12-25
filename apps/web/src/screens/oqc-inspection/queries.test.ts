// @vitest-environment jsdom

import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { EMPTY_FILTERS, toListQuery } from './filters';
import { confirmedRound, queueResponse, waitingRequest } from './fixtures';
import {
  toResultCreateBody,
  useInspectionQueue,
  useSaveInspectionResult,
  type SaveResultVariables,
} from './queries';

const VARIABLES: SaveResultVariables = {
  inspectionRequestId: waitingRequest.inspectionRequestId,
  inspectedQty: 500,
  acceptedQty: 480,
  rejectedQty: 15,
  heldQty: 5,
  uomId: 10,
  overallJudgmentCode: 'ACCEPTED',
  inspectedAt: '2026-08-30T10:00:00+09:00',
  previousResultId: null,
};

describe('toResultCreateBody', () => {
  it('고르지 않았으면 키 자체가 없다 — 빈 문자열은 코드가 아니다', () => {
    const body = toResultCreateBody({ ...VARIABLES, overallJudgmentCode: '' });

    expect('overallJudgmentCode' in body).toBe(false);
  });

  it('검사자·단말·재검사 사유를 보내지 않는다 — 앞 둘은 서버가 풀고 셋째는 값 목록이 없다', () => {
    const body = toResultCreateBody(VARIABLES);

    expect('inspectorId' in body).toBe(false);
    expect('terminalId' in body).toBe(false);
    expect('reinspectionReasonCode' in body).toBe(false);
  });
});

describe('useInspectionQueue', () => {
  it('고정 축 OQC 를 싣고 기간·상태를 싣지 않는다', async () => {
    let sent: URL | undefined;

    const { result } = renderHookWithProviders(
      () => useInspectionQueue(toListQuery(EMPTY_FILTERS, 1)),
      {
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === '/quality/inspection-requests',
            respond: (request) => {
              sent = new URL(request.url);
              return jsonResponse(queueResponse());
            },
          },
        ]),
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(sent?.searchParams.get('inspectionTypeCode')).toBe('OQC');
    expect(sent?.searchParams.get('pendingOnly')).toBe('true');
    expect(sent?.searchParams.get('size')).toBe('100');
    expect(sent?.searchParams.has('statusCode')).toBe(false);
    expect(sent?.searchParams.has('requestedFrom')).toBe(false);
    expect(sent?.searchParams.has('inspectedFrom')).toBe(false);
    expect(result.current.data?.rows).toHaveLength(3);
  });
});

const saveStub = (respond: (request: Request) => Response, sink: Request[]) =>
  createStubFetch([
    {
      match: (request) =>
        new URL(request.url).pathname === '/quality/inspection-results' &&
        request.method === 'POST',
      respond: (request) => {
        sink.push(request);
        return respond(request);
      },
    },
  ]);

describe('useSaveInspectionResult — 확정 배선(V1)', () => {
  it('확정 경로로 보내고 멱등 키를 싣되 If-Match 는 보내지 않는다', async () => {
    const sent: Request[] = [];

    const { result } = renderHookWithProviders(
      () => useSaveInspectionResult(waitingRequest.inspectionRequestId, () => undefined),
      { fetch: saveStub(() => jsonResponse(confirmedRound, { status: 201 }), sent) },
    );

    act(() => {
      result.current.write(VARIABLES);
    });

    await waitFor(() => expect(sent).toHaveLength(1));

    const request = sent[0];

    expect(new URL(request?.url ?? '').pathname).toBe('/quality/inspection-results');
    expect(request?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(request?.headers.has('If-Match')).toBe(false);
    await expect(request?.clone().json()).resolves.toMatchObject({ statusCode: 'CONFIRMED' });
  });
});

describe('useSaveInspectionResult — 작성중 회차(#284)', () => {
  const draftStub = (sink: Request[]) =>
    createStubFetch([
      {
        match: (request) =>
          new URL(request.url).pathname.startsWith('/quality/inspection-results/') &&
          request.method !== 'GET',
        respond: (request) => {
          sink.push(request);
          return jsonResponse({ ...confirmedRound, inspectionResultId: 77, versionNo: 4 });
        },
      },
    ]);
  const DRAFT_ROUND = { inspectionResultId: 77, versionNo: 3 };

  it('임시 저장은 PUT 하나 — If-Match 는 회차의 판 번호, 측정치는 빈 배열이어도 싣는다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(
      () => useSaveInspectionResult(waitingRequest.inspectionRequestId, () => undefined),
      { fetch: draftStub(sent) },
    );

    act(() => {
      result.current.write({ ...VARIABLES, statusCode: 'DRAFT', draftRound: DRAFT_ROUND });
    });

    await waitFor(() => expect(result.current.isSaving).toBe(false));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.method).toBe('PUT');
    expect(new URL(sent[0]?.url ?? '').pathname).toBe('/quality/inspection-results/77');
    expect(sent[0]?.headers.get('If-Match')).toBe('3');
    await expect(sent[0]?.clone().json()).resolves.toMatchObject({ measurements: [] });
  });

  it('확정은 PUT 뒤 :confirm — 고친 뒤 판 번호로 확정한다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(
      () => useSaveInspectionResult(waitingRequest.inspectionRequestId, () => undefined),
      { fetch: draftStub(sent) },
    );

    act(() => {
      result.current.write({
        ...VARIABLES,
        statusCode: 'CONFIRMED',
        draftRound: DRAFT_ROUND,
        judgmentChangeReason: '육안 재확인',
      });
    });

    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]?.method).toBe('PUT');
    expect(new URL(sent[1]?.url ?? '').pathname).toBe('/quality/inspection-results/77:confirm');
    expect(sent[1]?.headers.get('If-Match')).toBe('4');
    await expect(sent[1]?.clone().json()).resolves.toEqual({
      overallJudgmentCode: 'ACCEPTED',
      judgmentChangeReason: '육안 재확인',
    });
  });
});
