import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { MaterialLotUsage, ProductionLotInputs } from './lot-genealogy';

describe('MaterialLotUsage', () => {
  it('생산 LOT 줄을 누르면 그 LOT 과 작업지시를 넘긴다(상세 이력 팝업 · 2026-11-02)', async () => {
    const onOpenLot = vi.fn();
    renderWithProviders(<MaterialLotUsage lotId={77} onOpenLot={onOpenLot} />, {
      fetch: createStubFetch([
        {
          match: (request) => request.url.includes('/affected-production-lots'),
          respond: () =>
            jsonResponse({
              basis: 'LOT_GENEALOGY_ESTIMATE',
              workOrders: [{ workOrderId: 70, workOrderNo: 'WO-70' }],
              items: [
                {
                  lotId: 501,
                  lotNo: 'P-501',
                  itemId: 9,
                  statusCode: 'NORMAL',
                  workOrderId: 70,
                  workOrderNo: 'WO-70',
                },
              ],
            }),
        },
        {
          match: (request) => request.url.includes('/used-serials'),
          respond: () =>
            jsonResponse({
              basis: 'LOT_GENEALOGY_ESTIMATE',
              items: [],
              page: { page: 1, size: 50, total: 0 },
            }),
        },
      ]),
      session: null,
    });

    await userEvent.click(await screen.findByText('P-501'));
    expect(onOpenLot).toHaveBeenCalledWith(
      expect.objectContaining({
        lotId: 501,
        lotNo: 'P-501',
        workOrderId: 70,
        workOrderNo: 'WO-70',
      }),
    );
  });
});

describe('ProductionLotInputs', () => {
  const show = (body: unknown) =>
    renderWithProviders(<ProductionLotInputs lotId={77} />, {
      fetch: createStubFetch([
        {
          match: (request) => request.url.includes('/input-materials'),
          respond: () => jsonResponse(body),
        },
        {
          match: (request) => request.url.includes('codeGroupCode=WORK_ORDER_STATUS'),
          respond: () =>
            jsonResponse({
              items: [{ code: 'IN_PROGRESS', codeName: '진행', displayOrder: 1 }],
              page: { page: 1, size: 200, total: 1 },
            }),
        },
        {
          match: () => true,
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
        },
      ]),
      session: null,
    });
  const material = {
    lotId: 1,
    lotNo: 'M-1',
    itemId: 9,
    itemCode: 'RAW-1',
    itemName: '원재료',
    workOrders: [
      { workOrderId: 70, workOrderNo: 'WO-70' },
      { workOrderId: 71, workOrderNo: 'WO-71' },
    ],
  };

  it('연결된 자재는 쓴 W/O 와 함께, 아직 연결 안 된 W/O 는 번호만 보인다', async () => {
    show({
      basis: 'FINAL_CLOSE_ESTIMATE',
      items: [material],
      pendingWorkOrders: [{ workOrderId: 72, workOrderNo: 'WO-72', statusCode: 'IN_PROGRESS' }],
    });
    expect(await screen.findByText('WO-70, WO-71')).toBeInTheDocument();
    expect(within(screen.getByRole('list')).getByText('WO-72')).toBeInTheDocument();
  });

  it('모두 연결 전이면 투입된 자재가 없다고 하지 않는다', async () => {
    show({
      basis: 'FINAL_CLOSE_ESTIMATE',
      traceBlockedCode: 'NOT_FINALIZED',
      items: [],
      pendingWorkOrders: [{ workOrderId: 72, workOrderNo: 'WO-72', statusCode: 'IN_PROGRESS' }],
    });
    expect(await screen.findByText('WO-72')).toBeInTheDocument();
    expect(screen.queryByText(/투입된 자재가 없습니다/)).not.toBeInTheDocument();
  });
});
