import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { createStubFetch, renderWithProviders } from '../../test/api-harness';

/**
 * 부품 IQC 화면 — 상세에 저장 안 한 입력이 있는 채로 목록에서 다른 의뢰를 고르면 공통 확인 창(#378)이 묻는다.
 * [계속 편집]이면 지금 의뢰 · 입력이 그대로, [저장하지 않고 나가기]면 고른 의뢰가 열리고 쓰기 요청은 나가지 않는다.
 *
 * 목록 · 기준 · 품목 풀이 같은 무거운 조회는 flow-branch.test 와 같은 가짜로 둔다. 값은 전부 지어낸 것이다.
 */

const done = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  isSuccess: true,
  error: null,
  refetch: () => Promise.resolve({ data }),
});

const PENDING = {
  data: undefined,
  isPending: true,
  isError: false,
  isSuccess: false,
  error: null,
  refetch: () => Promise.resolve({ data: undefined }),
};

const request = (id: number) => ({
  inspectionRequestId: id,
  inspectionRequestNo: `TST-REQ-0${String(id)}`,
  inspectionTypeCode: 'IQC',
  inspectionPlanVersionId: null,
  lotId: id + 100,
  itemId: 31,
  targetQty: 1000,
  uomId: 1,
  statusCode: 'REQUESTED',
  requestedAt: '2099-11-11T01:00:00Z',
  fourMChange: null,
  skipBasisCode: null,
  aqlPlan: null,
  targetTypeCode: 'LOT',
});

const row = (id: number) => ({
  inspectionRequestId: id,
  inspectionRequestNo: `TST-REQ-0${String(id)}`,
  inspectionTypeCode: 'IQC',
  statusCode: 'REQUESTED',
  lotId: id + 100,
  itemId: 31,
  targetQty: 1000,
  requestedAt: '2099-11-11T01:00:00Z',
  isFourMChange: false,
  skipBasisCode: null,
  uomId: 1,
  inbound: null,
});

vi.mock('../iqc-inspection/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../iqc-inspection/queries')>()),
  useInspectionRequestDetail: (id: number) => done(request(id)),
  useInspectionRounds: () => done([]),
  useInspectionItemSpecs: (id: number | null) => (id === null ? PENDING : done([])),
  useDefectCodes: () => done([]),
  useRejectedLotFollowUp: () => done(undefined),
  useMeasurements: () => done([]),
}));

vi.mock('./queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./queries')>()),
  usePartsQueue: () => done({ rows: [row(501), row(502)], page: { page: 1, size: 20, total: 2 } }),
  usePlanVersion: (id: number | null) => (id === null ? PENDING : done(undefined)),
  useInspectionPlan: () =>
    done({ inspectionPlanCode: 'TST-PLAN', inspectionPlanName: '합성 기준' }),
  useDrawings: () => done([]),
  useInboundInfo: () => done({ supplierLabel: '합성 공급사', receivedAt: null }),
}));

vi.mock('../iqc-inspection/reference-lookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../iqc-inspection/reference-lookup')>()),
  useItemNames: () => ({
    partsOf: () => ({ code: 'TST-ITEM', name: '합성 자재' }),
    labelOf: () => '합성 자재 TST-ITEM',
  }),
  useLotNumbers: () => ({ labelOf: (id: number | null) => `TST-LOT-${String(id)}` }),
  useLotSuppliers: () => ({ labelOf: () => '합성 공급사' }),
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
vi.mock('../../patterns/inspection-hub-counts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/inspection-hub-counts')>()),
  InspectionHubCounts: () => null,
}));
vi.mock('../inspection-documents/lot-scan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../inspection-documents/lot-scan')>()),
  LotScan: () => null,
}));

const { PartsIqcInspectionScreen } = await import('./screen');

const tp = messages.partsIqcInspection;
const leave = messages.common.unsavedLeave;
const openRow = (id: number) =>
  screen.getByRole('button', {
    name: messages.iqcInspection.queue.openRow('합성 자재 TST-ITEM', `TST-REQ-0${String(id)}`),
  });
const openedLot = (container: HTMLElement) =>
  container.querySelector('.parts-iqc-detail .parts-iqc-lot-no')?.textContent;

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

describe('부품 IQC — 저장 안 한 입력이 있는 채로 다른 의뢰를 고를 때', () => {
  it('확인 창이 뜨고, [계속 편집]은 지금 의뢰·입력을 두고, [저장하지 않고 나가기]는 고른 의뢰를 쓰기 없이 연다', async () => {
    const user = userEvent.setup();
    const sent: string[] = [];
    const { container } = renderWithProviders(
      <SessionProvider>
        <PartsIqcInspectionScreen plants={[{ plantId: 1, plantCode: 'PL11', plantName: '부품' }]} />
      </SessionProvider>,
      {
        session,
        dataRouter: true,
        fetch: createStubFetch([
          {
            match: (r) => {
              sent.push(`${r.method} ${new URL(r.url).pathname}`);
              return false;
            },
            respond: () => new Response(null, { status: 500 }),
          },
        ]),
      },
    );

    /* 의뢰 A 를 열고 비고에 적어 고친 것이 있게 한다. */
    await user.click(openRow(501));
    const remarks = await screen.findByLabelText(tp.visual.remarks);
    expect(openedLot(container)).toBe('TST-LOT-601');
    await user.type(remarks, '합성 비고');

    /* 1) 목록에서 B 를 누르면 확인 창이 뜬다. */
    await user.click(openRow(502));
    const dialog = await screen.findByRole('dialog', { name: leave.title });

    /* 2) [계속 편집] — 창이 닫히고 A 가 그대로, 적은 값도 남는다. */
    await user.click(within(dialog).getByRole('button', { name: leave.keep }));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
    expect(openedLot(container)).toBe('TST-LOT-601');
    expect(openRow(501)).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText(tp.visual.remarks)).toHaveValue('합성 비고');

    /* 3) 다시 B → [저장하지 않고 나가기] — B 가 열리고 쓰기 요청은 하나도 없다. */
    await user.click(openRow(502));
    const again = await screen.findByRole('dialog', { name: leave.title });
    await user.click(within(again).getByRole('button', { name: leave.confirm }));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
    expect(openedLot(container)).toBe('TST-LOT-602');
    expect(openRow(502)).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText(tp.visual.remarks)).toHaveValue('');
    expect(sent.filter((line) => /^(POST|PUT|PATCH|DELETE) /.test(line))).toEqual([]);
  });
});
