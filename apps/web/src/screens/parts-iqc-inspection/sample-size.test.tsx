import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';

/**
 * omf-all-around#467 — IQC 결과 입력의 「시료 수」는 검사 기준의 시료 수다(n=5).
 * 치수 항목의 측정 횟수(1)를 시료 수로 보이면 안 된다.
 *
 * 기준 · 도면 · 품목 풀이 같은 무거운 조회는 같은 값을 돌려주는 가짜로 둔다. 값은 전부 지어낸 것이다.
 */

const detailOf = vi.hoisted(() => ({ value: null as unknown, slow: false }));

const done = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  isSuccess: true,
  error: null,
  refetch: () => Promise.resolve({ data }),
});

vi.mock('../iqc-inspection/queries', async (importOriginal) => {
  const { useEffect, useState } = await import('react');

  return {
    ...(await importOriginal<typeof import('../iqc-inspection/queries')>()),
    /* `slow` 면 처음엔 불러오는 중, 다음 틀에 도착 — 실제 앱처럼 로딩 → 데이터 순서(G2 H1). */
    useInspectionRequestDetail: () => {
      const [ready, setReady] = useState(!detailOf.slow);
      useEffect(() => {
        if (ready) return undefined;
        const id = setTimeout(() => setReady(true), 0);
        return () => clearTimeout(id);
      }, [ready]);
      return ready
        ? done(detailOf.value)
        : {
            data: undefined,
            isPending: true,
            isError: false,
            isSuccess: false,
            error: null,
            refetch: () => Promise.resolve({ data: undefined }),
          };
    },
    useInspectionRounds: () => done([]),
    /* 치수 항목 하나 — 측정 횟수 1. 기준의 시료 수(5)와 다르다. */
    useInspectionItemSpecs: () =>
      done([
        {
          inspectionItemSpecId: 11,
          inspectionPlanVersionId: 3,
          sequenceNo: 1,
          inspectionItemName: '합성 치수',
          inspectionItemCode: 'TST-DIM',
          dataTypeCode: 'NUMERIC',
          measurementCount: 1,
          requiredFlag: true,
          automaticJudgment: true,
          targetValue: 10,
          lowerLimit: 9,
          upperLimit: 11,
          uomId: null,
        },
      ]),
    useDefectCodes: () => done([]),
    useRejectedLotFollowUp: () => done(undefined),
    useMeasurements: () => done([]),
  };
});

vi.mock('./queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./queries')>()),
  usePlanVersion: () =>
    done({
      inspectionPlanVersionId: 3,
      inspectionPlanId: 4,
      samplingMethodCode: 'FIXED',
      samplingQty: 5,
      samplingRatio: null,
      acceptanceNumber: 0,
      aqlValue: null,
    }),
  useInspectionPlan: () =>
    done({ inspectionPlanCode: 'TST-PLAN', inspectionPlanName: '합성 기준' }),
  useDrawings: () => done([]),
  useInboundInfo: () => done({ supplierLabel: '합성 공급사', receivedAt: null }),
}));

vi.mock('../iqc-inspection/reference-lookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../iqc-inspection/reference-lookup')>()),
  useItemNames: () => ({ partsOf: () => ({ code: 'TST-ITEM', name: '합성 자재' }) }),
  useLotNumbers: () => ({ labelOf: () => 'TST-LOT-0001' }),
}));

vi.mock('../iqc-inspection/uom-lookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../iqc-inspection/uom-lookup')>()),
  useUomLookup: () => ({ codeOf: () => 'EA' }),
}));

vi.mock('../inspection-documents/attachment-panel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../inspection-documents/attachment-panel')>()),
  useAttachments: () => done([]),
}));

vi.mock('../../patterns/inspection-guide', () => ({ InspectionGuideNotice: () => null }));

const { InspectionDetail } = await import('./inspection-detail');

const tp = messages.partsIqcInspection;

const session: Session = {
  userId: 8101,
  loginId: 'TST-LOGIN-01',
  userName: '합성 사용자',
  scopes: [{ businessUnitId: 8301 }],
  mustChangePassword: false,
  roles: [],
  permissions: ['W-01-01', 'W-01-15'],
  worker: { workerNo: '900028', workerName: '합성 검사자' },
} as unknown as Session;

const request = (targetTypeCode: string) => ({
  inspectionRequestId: 501,
  inspectionRequestNo: 'TST-REQ-0501',
  inspectionTypeCode: 'IQC',
  inspectionPlanVersionId: 3,
  lotId: targetTypeCode === 'LOT' ? 61 : null,
  itemId: 31,
  targetQty: 1000,
  uomId: 1,
  statusCode: 'IN_PROGRESS',
  requestedAt: '2099-11-11T01:00:00Z',
  fourMChange: null,
  skipBasisCode: null,
  /* main #264 — AQL 시료 계획(없으면 null). */
  aqlPlan: null,
  targetTypeCode,
});

const mount = () =>
  renderWithProviders(
    <SessionProvider>
      <InspectionDetail
        inspectionRequestId={501}
        onSubmitted={() => undefined}
        onDirtyChange={() => undefined}
      />
    </SessionProvider>,
    { session, fetch: createStubFetch([]) },
  );

describe('IQC 결과 입력 — 시료 수', () => {
  it('#467 시료 수는 검사 기준의 시료 수(n=5)다 — 치수 항목의 측정 횟수(1)가 아니다', async () => {
    detailOf.value = request('LOT');
    mount();

    expect(await screen.findByText(tp.target.sampleValue(5, 0))).toBeInTheDocument();
    expect(screen.queryByText(tp.target.sampleValue(1, 0))).toBeNull();
  });
});
