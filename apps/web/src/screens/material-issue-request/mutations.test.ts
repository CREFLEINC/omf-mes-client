// @vitest-environment jsdom

import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { createdRequestFixture } from './fixtures';
import {
  toMaterialIssueRequestBody,
  type MaterialIssueRequestInput,
} from './material-issue-request-body';
import { useMaterialIssueRequestMutation } from './mutations';
import type { MaterialIssueRequestCreate, MaterialIssueLineDraft } from './types';

const CREATE_PATH = '/logistics/material-issue-requests';

const submittedAt = new Date(2026, 8, 1, 0, 12, 30);

const line = (patch: Partial<MaterialIssueLineDraft> = {}): MaterialIssueLineDraft => ({
  key: 'shortage:1',
  origin: 'shortage',
  bomComponentId: 7601,
  itemId: '7401',
  uomId: '7501',
  requiredQty: 200,
  issuedQty: 120,
  shortageQty: 80,
  requestedQty: '80',
  ...patch,
});

const draft = (patch: Partial<MaterialIssueRequestInput> = {}): MaterialIssueRequestInput => ({
  workOrderId: '7101',
  destinationLocationId: '7301',
  requiredDate: '',
  requiredTime: '',
  reasonCode: '',
  remarks: '합성 비고',
  lines: [line()],
  shortage: [],
  ...patch,
});

const bodyOf = (
  input: MaterialIssueRequestInput,
  now: Date = submittedAt,
): MaterialIssueRequestCreate => {
  const body = toMaterialIssueRequestBody(input, now);

  if (body === null) throw new Error('본문을 만들지 못했습니다 — 픽스처가 잘못됐습니다.');

  return body;
};

interface Capture {
  keys: string[];
  ifMatch: (string | null)[];
}

const captureRoutes = (capture: Capture, status: number, payload: unknown): StubRoute[] => [
  {
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === CREATE_PATH,
    respond: (request) => {
      capture.keys.push(request.headers.get('Idempotency-Key') ?? '');
      capture.ifMatch.push(request.headers.get('If-Match'));

      return jsonResponse(payload, { status });
    },
  },
];

describe('useMaterialIssueRequestMutation', () => {
  it('ⓐ 잠금 토큰 없이 멱등 키만 실어 보낸다(etagPath: null)', async () => {
    const capture: Capture = { keys: [], ifMatch: [] };
    const onSuccess = vi.fn();

    const { result } = renderHookWithProviders(
      () => useMaterialIssueRequestMutation({ onSuccess, onPlannedStockConflict: vi.fn() }),
      { fetch: createStubFetch(captureRoutes(capture, 201, createdRequestFixture)) },
    );

    act(() => {
      result.current.write(bodyOf(draft()));
    });

    await waitFor(() => {
      expect(result.current.isSaving).toBe(false);
    });

    expect(capture.keys[0]).toBeTruthy();
    expect(capture.ifMatch[0]).toBeNull();
    expect(onSuccess).toHaveBeenCalledWith({
      requests: [
        {
          issueRequestNo: 'SAMPLE-MIR-0003',
          statusLabel: 'SAMPLE_MIR_S_A',
          sourceWarehouseName: null,
          lineCount: 1,
        },
      ],
      overridden: false,
      packageNotes: [],
    });
  });
});
