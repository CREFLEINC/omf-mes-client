import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { MaterialLotUsage, ProductionLotInputs } from './lot-genealogy';

const t = messages.lotGenealogy;

const codeValues = {
  match: (request: Request) => request.url.includes('/mdm/code-values'),
  respond: () =>
    jsonResponse({
      items: [
        { codeValueId: 1, codeGroupId: 1, code: 'MATERIAL', codeName: '자재', isActive: true },
      ],
      page: { page: 1, size: 50, total: 1 },
    }),
};

const serial = (id: number) => ({
  serialNumberId: id,
  serialNo: `SN-${String(id)}`,
  lotId: 501,
  lotNo: 'P-501',
  producedAt: '2026-10-22T02:00:00.000Z',
});

/** omf-all-around#166 — 생산 LOT 의 투입 자재와 자재 LOT 이 들어간 제품(계보 기준 추정). */
describe('ProductionLotInputs', () => {
  it('전 자재를 보이고 4M 변경품에는 변경 종류를 단다', async () => {
    renderWithProviders(<ProductionLotInputs lotId={501} />, {
      fetch: createStubFetch([
        codeValues,
        {
          match: (request) => request.url.includes('/trace/lots/501/input-materials'),
          respond: () =>
            jsonResponse({
              basis: 'LOT_GENEALOGY_ESTIMATE',
              items: [
                { lotId: 77, lotNo: 'ML-77', itemId: 41, itemCode: 'F537', itemName: 'PCB ASSY' },
                {
                  lotId: 78,
                  lotNo: 'ML-78',
                  itemId: 42,
                  itemCode: 'F538',
                  itemName: 'CASE',
                  fourMChange: { changeTypeCode: 'MATERIAL', remarks: '공급처 변경' },
                },
              ],
            }),
        },
      ]),
      session: null,
    });

    expect(await screen.findByText('ML-77')).toBeInTheDocument();
    /* 자재는 자재코드 · 자재명 두 칸(품목 표기 분리). */
    expect(screen.getByText('F537')).toBeInTheDocument();
    expect(screen.getByText('PCB ASSY')).toBeInTheDocument();
    expect(await screen.findByText('자재, 공급처 변경')).toBeInTheDocument();
  });

  it('변경 종류 없이 적은 4M 변경품은 비고만 보인다(#133)', async () => {
    renderWithProviders(<ProductionLotInputs lotId={501} />, {
      fetch: createStubFetch([
        codeValues,
        {
          match: (request) => request.url.includes('/trace/lots/501/input-materials'),
          respond: () =>
            jsonResponse({
              basis: 'LOT_GENEALOGY_ESTIMATE',
              items: [
                {
                  lotId: 78,
                  lotNo: 'ML-78',
                  itemId: 42,
                  itemCode: 'F538',
                  itemName: 'CASE',
                  fourMChange: { remarks: '공급처 변경' },
                },
              ],
            }),
        },
      ]),
      session: null,
    });

    expect(await screen.findByText('ML-78')).toBeInTheDocument();
    expect(screen.getByText('공급처 변경')).toBeInTheDocument();
  });

  it('계보 이전 작업지시면 작업지시 단위 추정이라고 밝힌다', async () => {
    renderWithProviders(<ProductionLotInputs lotId={501} />, {
      fetch: createStubFetch([
        codeValues,
        {
          match: (request) => request.url.includes('/input-materials'),
          respond: () => jsonResponse({ basis: 'WORK_ORDER_ESTIMATE', items: [] }),
        },
      ]),
      session: null,
    });

    expect(await screen.findByText(t.inputs.none)).toBeInTheDocument();
  });
});

describe('MaterialLotUsage', () => {
  it('들어간 생산 LOT 과 시리얼을 보이고 시리얼은 쪽으로 넘긴다', async () => {
    const pages: string[] = [];
    renderWithProviders(<MaterialLotUsage lotId={77} />, {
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
          respond: (request) => {
            const page = new URL(request.url).searchParams.get('page') ?? '1';
            pages.push(page);
            return jsonResponse({
              basis: 'LOT_GENEALOGY_ESTIMATE',
              items: page === '1' ? [serial(1)] : [serial(2)],
              page: { page: Number(page), size: 50, total: 60 },
            });
          },
        },
      ]),
      session: null,
    });

    expect(await screen.findByText('WO-70')).toBeInTheDocument();
    expect(await screen.findByText('SN-1')).toBeInTheDocument();
    expect(screen.getByText(t.usage.serialRange(1, 1, 60))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.usage.prev })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: t.usage.next }));

    expect(await screen.findByText('SN-2')).toBeInTheDocument();
    await waitFor(() => expect(pages).toEqual(['1', '2']));
  });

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

  /*
   * 「투입 LOT」 열 — 분할된 LOT 이 있는 LOT 의 투입 이력에는 분할된 LOT 이 들어간 생산 LOT 도 함께 나온다. 안내문 대신 줄마다
   * 무엇이 들어갔는지 열로 가른다(사용자 결정 2026-12-08 · 서버 #1275 `sourceLots`).
   */
  describe('투입 LOT 열', () => {
    const usageRoutes = (items: readonly Record<string, unknown>[]) =>
      createStubFetch([
        {
          match: (request) => request.url.includes('/affected-production-lots'),
          respond: () =>
            jsonResponse({
              basis: 'LOT_GENEALOGY_ESTIMATE',
              workOrders: [{ workOrderId: 70, workOrderNo: 'WO-70' }],
              items,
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
      ]);
    const lot = (lotId: number, sourceLots?: readonly { lotId: number; lotNo: string }[]) => ({
      lotId,
      lotNo: `P-${String(lotId)}`,
      itemId: 9,
      statusCode: 'NORMAL',
      workOrderId: 70,
      workOrderNo: 'WO-70',
      ...(sourceLots === undefined ? {} : { sourceLots }),
    });
    const cellsOf = (lotNo: string): (string | null)[] =>
      Array.from(screen.getByText(lotNo).closest('tr')?.querySelectorAll('td') ?? []).map(
        (cell) => cell.textContent,
      );

    it('줄마다 들어간 LOT 번호를 보인다 — 여럿이면 쉼표로 한 줄에, 서버가 모르는 줄은 빈칸', async () => {
      renderWithProviders(<MaterialLotUsage lotId={77} showSourceLots />, {
        fetch: usageRoutes([
          lot(501, [{ lotId: 77, lotNo: 'M-77' }]),
          lot(502, [
            { lotId: 77, lotNo: 'M-77' },
            { lotId: 78, lotNo: 'M-77-S1' },
          ]),
          /* 계보가 없는 옛 W/O 줄 — 서버가 빈 목록을 준다. */
          lot(503, []),
          /* 필드가 생기기 전 서버의 답 — 값이 아예 없다. */
          lot(504),
        ]),
        session: null,
      });

      expect(
        await screen.findByRole('columnheader', { name: t.usage.lotColumns.sourceLots }),
      ).toBeInTheDocument();
      expect(cellsOf('P-501')).toEqual(['P-501', 'WO-70', 'M-77']);
      expect(cellsOf('P-502')).toEqual(['P-502', 'WO-70', 'M-77, M-77-S1']);
      expect(cellsOf('P-503')).toEqual(['P-503', 'WO-70', '—']);
      expect(cellsOf('P-504')).toEqual(['P-504', 'WO-70', '—']);
    });

    it('분할이 없는 LOT 에는 열을 두지 않는다 — 모든 줄이 이 LOT 이라서', async () => {
      renderWithProviders(<MaterialLotUsage lotId={77} />, {
        fetch: usageRoutes([lot(501, [{ lotId: 77, lotNo: 'M-77' }])]),
        session: null,
      });

      expect(await screen.findByText('P-501')).toBeInTheDocument();
      expect(
        screen.queryByRole('columnheader', { name: t.usage.lotColumns.sourceLots }),
      ).toBeNull();
      expect(screen.queryByText('M-77')).toBeNull();
    });
  });

  it('투입 기록이 없으면 없다고 적는다', async () => {
    renderWithProviders(<MaterialLotUsage lotId={77} />, {
      fetch: createStubFetch([
        {
          match: (request) => request.url.includes('/affected-production-lots'),
          respond: () =>
            jsonResponse({ basis: 'LOT_GENEALOGY_ESTIMATE', workOrders: [], items: [] }),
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

    expect(await screen.findByText(t.usage.none)).toBeInTheDocument();
  });
});

/* 피처 020 FR-023 · 시안 ⑥ — 최종 마감 전 W/O 의 투입 자재 · 시리얼은 보이지 않는다. */
describe('최종 마감 전 W/O(피처 020)', () => {
  const trace = messages.traceTree;

  it('US7-1 생산 LOT 투입 자재 — traceBlockedCode NOT_FINALIZED 면 「최종 마감 전」 칩과 안내, 자재 표 없음', async () => {
    renderWithProviders(<ProductionLotInputs lotId={501} />, {
      fetch: createStubFetch([
        codeValues,
        {
          match: (request) => request.url.includes('/trace/lots/501/input-materials'),
          respond: () =>
            jsonResponse({
              basis: 'FINAL_CLOSE_ESTIMATE',
              traceBlockedCode: 'NOT_FINALIZED',
              items: [],
            }),
        },
      ]),
      session: null,
    });

    expect(await screen.findByText(trace.end.notFinalizedInputs)).toBeInTheDocument();
    expect(screen.getByText(trace.tree.finalizeChips.notFinalized)).toBeInTheDocument();
    expect(screen.queryByText(t.inputs.none)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('US7-2 최종 마감 뒤(코드 없음)는 계보 자재를 그대로 보인다', async () => {
    renderWithProviders(<ProductionLotInputs lotId={501} />, {
      fetch: createStubFetch([
        codeValues,
        {
          match: (request) => request.url.includes('/trace/lots/501/input-materials'),
          respond: () =>
            jsonResponse({
              basis: 'FINAL_CLOSE_ESTIMATE',
              items: [
                { lotId: 77, lotNo: 'ML-77', itemId: 41, itemCode: 'F537', itemName: 'PCB ASSY' },
              ],
            }),
        },
      ]),
      session: null,
    });

    expect(await screen.findByText('ML-77')).toBeInTheDocument();
    expect(screen.queryByText(trace.end.notFinalizedInputs)).toBeNull();
  });

  it('US7-1 자재 LOT 사용 시리얼 — NOT_FINALIZED 면 「아직 최종 마감하지 않은 작업지시의 시리얼은 최종 마감 후에 보입니다」', async () => {
    renderWithProviders(<MaterialLotUsage lotId={77} />, {
      fetch: createStubFetch([
        {
          match: (request) => request.url.includes('/affected-production-lots'),
          respond: () =>
            jsonResponse({ basis: 'LOT_GENEALOGY_ESTIMATE', workOrders: [], items: [] }),
        },
        {
          match: (request) => request.url.includes('/used-serials'),
          respond: () =>
            jsonResponse({
              basis: 'FINAL_CLOSE_ESTIMATE',
              traceBlockedCode: 'NOT_FINALIZED',
              items: [],
              page: { page: 1, size: 50, total: 0 },
            }),
        },
      ]),
      session: null,
    });

    expect(await screen.findByText(trace.end.notFinalizedSerials)).toBeInTheDocument();
  });
});
