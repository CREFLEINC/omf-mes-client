import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { countDetailBody, countLineResponse } from '../stocktaking/fixtures';
import { toCountDetailView } from '../stocktaking/types';
import { EMPTY_LINE_DRAFTS, type LineDrafts } from '../stocktaking/line-draft';
import { lineStartOf, patchLineDraft, type LineStart, type LineStarts } from './count-lines';
import { CountRowInput } from './count-row-input';
import type { StockCountState } from './use-stock-count';

/*
 * 조정이 걸린 실사 줄 다시 세기(omf-all-around#451) — 결재 중 · 승인된 조정만 잠그고, 반영 · 반려 · 결재 전은 연다.
 * 반영된 조정이 걸렸던 줄을 다시 세어 저장했는데 차이가 남으면 실사 차이 조정 창을 연다. 반려 · 결재 전 전표는 서버가 수량을 맞춘다.
 */
const ts = messages.stocktaking.inStatus;
const COUNT_ID = 9001;
const DETAIL_PATH = `/inventory/counts/${String(COUNT_ID)}`;
const LINES_PATH = `${DETAIL_PATH}/lines`;
const ITEM = 9301;
const LOC = 9701;

/** 줄 번호 — 걸린 조정의 상태별 하나씩. 모두 장부 10 · 센 값 8. */
const LINE = { pending: 9401, approved: 9402, posted: 9403, rejected: 9404, draft: 9405 } as const;
/** 조정 번호 — 줄 번호와 같은 순서. */
const ADJUSTMENTS = [
  { id: 801, line: LINE.pending, statusCode: 'REGISTERED', approvalRequestId: 701, approval: 'PENDING' },
  { id: 802, line: LINE.approved, statusCode: 'REGISTERED', approvalRequestId: 702, approval: 'APPROVED' },
  { id: 803, line: LINE.posted, statusCode: 'POSTED', approvalRequestId: null, approval: null },
  { id: 804, line: LINE.rejected, statusCode: 'REGISTERED', approvalRequestId: 704, approval: 'REJECTED' },
  { id: 805, line: LINE.draft, statusCode: 'REGISTERED', approvalRequestId: null, approval: null },
] as const;

const listBody = (items: unknown[]) => ({ items, page: { page: 1, size: 200, total: items.length } });
const pathOf = (request: Request): string => new URL(request.url).pathname;

interface Server {
  /** 저장 뒤 서버 `varianceOnly` 가 돌려줄 줄 — 조정할 차이가 남은 줄. */
  remaining: number[];
  puts: { lines: { inventoryCountLineId: number; countedQty: number }[] }[];
  /** 잔액이 상한에 걸려 다 오지 않는다 — 첫 쪽에 다른 LOT 만 오고 총계는 더 크다. */
  balancesTruncated?: boolean;
  /** 잔액 조회가 받아 간 쪽 번호. */
  balancePages?: number[];
}

const lines = Object.values(LINE).map((inventoryCountLineId, index) =>
  countLineResponse({
    inventoryCountLineId,
    lineNo: index + 1,
    locationId: LOC,
    itemId: ITEM,
    lotId: 9600 + index,
    systemQty: 10,
    countedQty: 8,
    varianceQty: -2,
  }),
);

const routesOf = (server: Server): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && pathOf(request) === DETAIL_PATH,
    respond: () =>
      jsonResponse(countDetailBody({ inventoryCountId: COUNT_ID }), { headers: { ETag: '1' } }),
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === LINES_PATH,
    respond: (request) =>
      jsonResponse(
        listBody(
          new URL(request.url).searchParams.get('varianceOnly') === 'true'
            ? lines.filter((line) => server.remaining.includes(line.inventoryCountLineId))
            : lines,
        ),
      ),
  },
  {
    match: (request) => request.method === 'PUT' && pathOf(request) === LINES_PATH,
    respond: async (request) => {
      server.puts.push((await request.json()) as Server['puts'][number]);

      return jsonResponse(listBody([]));
    },
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/inventory/adjustments',
    respond: () =>
      jsonResponse(
        listBody(
          ADJUSTMENTS.map((adjustment) => ({
            inventoryAdjustmentId: adjustment.id,
            inventoryAdjustmentNo: `IA-${String(adjustment.id)}`,
            inventoryCountId: COUNT_ID,
            reasonCode: 'COUNT_VARIANCE',
            statusCode: adjustment.statusCode,
            approvalRequestId: adjustment.approvalRequestId,
            adjustedAt: null,
            erpMessageQueued: false,
          })),
        ),
      ),
  },
  {
    match: (request) =>
      request.method === 'GET' && /^\/inventory\/adjustments\/\d+\/lines$/.test(pathOf(request)),
    respond: (request) => {
      const id = Number(pathOf(request).split('/')[3]);
      const adjustment = ADJUSTMENTS.find((entry) => entry.id === id);

      return jsonResponse(
        listBody(adjustment === undefined ? [] : [{ inventoryCountLineId: adjustment.line }]),
      );
    },
  },
  {
    match: (request) =>
      request.method === 'GET' && /^\/app\/approval-requests\/\d+$/.test(pathOf(request)),
    respond: (request) => {
      const id = Number(pathOf(request).split('/')[3]);
      const adjustment = ADJUSTMENTS.find((entry) => entry.approvalRequestId === id);

      return jsonResponse({ request: { approvalRequestId: id, statusCode: adjustment?.approval } });
    },
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/uoms',
    respond: () =>
      jsonResponse(
        listBody([{ uomId: 9501, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }]),
      ),
  },
  {
    /* 창고 위치별 잔액 — 반영된 조정이 걸린 줄의 지금 재고는 9(장부 10에서 움직였다). 소유가 갈린 두 줄을 더한다. */
    match: (request) => request.method === 'GET' && pathOf(request) === '/inventory/balances',
    respond: (request) => {
      server.balancePages?.push(Number(new URL(request.url).searchParams.get('page')));

      return server.balancesTruncated === true
        ? jsonResponse({
            items:
              new URL(request.url).searchParams.get('page') === '1'
                ? [{ groupBy: 'LOCATION', warehouseId: 9101, locationId: LOC, itemId: ITEM, lotId: 9999,
                    ownershipTypeCode: 'OWN', onHandQty: 1, reservedQty: 0, pickedQty: 0, blockedQty: 0,
                    availableQty: 1, uomId: 9501 }]
                : [],
            page: { page: Number(new URL(request.url).searchParams.get('page')), size: 200, total: 6000 },
          })
        : jsonResponse(
        listBody(
          [6, 3].map((onHandQty) => ({
            groupBy: 'LOCATION',
            warehouseId: 9101,
            locationId: LOC,
            itemId: ITEM,
            lotId: 9602,
            ownershipTypeCode: 'OWN',
            onHandQty,
            reservedQty: 0,
            pickedQty: 0,
            blockedQty: 0,
            availableQty: onHandQty,
            uomId: 9501,
          })),
        ),
      );
    },
  },
  { match: (request) => request.method === 'GET', respond: () => jsonResponse(listBody([])) },
];

const Harness = ({ onRemainingVariance }: { onRemainingVariance: () => void }) => {
  const [drafts, setDrafts] = useState<LineDrafts>(EMPTY_LINE_DRAFTS);
  const [starts, setStarts] = useState<LineStarts>({});
  const remember = (line: Parameters<StockCountState['changeQty']>[0]) => {
    setStarts((prev): Record<number, LineStart> =>
      line.inventoryCountLineId in prev
        ? prev
        : { ...prev, [line.inventoryCountLineId]: lineStartOf(line) },
    );
  };
  const state: StockCountState = {
    column: {
      countId: COUNT_ID,
      isActive: true,
      isBlind: false,
      detail: toCountDetailView(countDetailBody({ inventoryCountId: COUNT_ID })),
      isClosed: false,
      refetch: () => undefined,
    },
    inProgress: [],
    chooseCount: () => undefined,
    drafts,
    starts,
    changeQty: (line, text) => {
      remember(line);
      setDrafts((prev) => patchLineDraft(prev, line, { countedQty: text }));
    },
    changeReason: (line, code) => {
      remember(line);
      setDrafts((prev) => patchLineDraft(prev, line, { varianceReason: code }));
    },
    clearDrafts: () => {
      setStarts({});
      setDrafts(EMPTY_LINE_DRAFTS);
    },
    markClosed: () => undefined,
  };

  return (
    <CountRowInput
      inventoryCountId={COUNT_ID}
      isBlind={false}
      target={{ kind: 'location', locationId: LOC, focus: null }}
      targetTitle="LOC-A"
      locationLookup={{
        entries: [{ value: String(LOC), label: 'LOC-A', isActive: true }],
        isError: false,
        isLoading: false,
      }}
      knownLotNames={new Map(lines.map((line, index) => [line.lotId ?? 0, `LOT-${String(index + 1)}`]))}
      state={state}
      onRemainingVariance={onRemainingVariance}
    />
  );
};

const renderInput = (server: Server) => {
  const onRemainingVariance = vi.fn();

  renderWithProviders(<Harness onRemainingVariance={onRemainingVariance} />, {
    fetch: createStubFetch(routesOf(server)),
  });

  return { user: userEvent.setup(), onRemainingVariance };
};

/** 표의 실물 수량 칸 — 줄 순서(반영 · 반려 · 결재 전)대로. 잠긴 줄(결재 중 · 승인)은 칸 없이 글자로 보인다. */
const qtyFields = async (): Promise<HTMLInputElement[]> =>
  (await screen.findAllByRole('textbox', { name: /실물 수량/ })) as HTMLInputElement[];

/** 조정 상태를 다 읽어 결재 중 · 승인 두 줄에 자물쇠가 보일 때까지 기다린다. */
const waitForHolds = async (): Promise<void> => {
  expect(await screen.findByLabelText(ts.lockedPendingTip)).toBeInTheDocument();
  expect(screen.getByLabelText(ts.lockedApprovedTip)).toBeInTheDocument();
};

describe('CountRowInput — 조정이 걸린 줄 다시 세기(omf-all-around#451)', () => {
  it('결재 중 · 승인된 조정의 줄만 잠그고, 반영 · 반려 · 결재 전 줄은 [수정]으로 고칠 수 있다', async () => {
    const { user } = renderInput({ remaining: [], puts: [] });

    await waitForHolds();
    expect(screen.queryAllByRole('textbox', { name: /실물 수량/ })).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: ts.editSaved }));

    await waitFor(async () => {
      expect((await qtyFields()).map((field) => field.disabled)).toEqual([false, false, false]);
    });
    /* 잠긴 두 줄은 [수정] 뒤에도 글자 + 자물쇠 그대로다. */
    expect(screen.getByLabelText(ts.lockedPendingTip)).toBeInTheDocument();
    expect(screen.getByLabelText(ts.lockedApprovedTip)).toBeInTheDocument();
  });

  it('반영된 조정의 줄을 다시 세어 저장했는데 차이가 남으면 재고 조정 창을 연다', async () => {
    const server: Server = { remaining: [LINE.posted], puts: [] };
    const { user, onRemainingVariance } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '10');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    await waitFor(() => {
      expect(onRemainingVariance).toHaveBeenCalledTimes(1);
    });
    expect(server.puts[0]?.lines).toContainEqual(
      expect.objectContaining({ inventoryCountLineId: LINE.posted, countedQty: 10 }),
    );
  });

  it('다시 센 줄에 차이가 남지 않았으면 창을 열지 않는다', async () => {
    const server: Server = { remaining: [], puts: [] };
    const { user, onRemainingVariance } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '10');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
    await waitFor(() => {
      expect(server.puts).toHaveLength(1);
    });
    expect(onRemainingVariance).not.toHaveBeenCalled();
  });

  it('반영된 조정이 걸린 줄은 장부 · 차이를 지금 재고로 보이고, 저장은 종전대로 보낸다', async () => {
    const server: Server = { remaining: [], puts: [] };
    const { user } = renderInput(server);

    await waitForHolds();
    const postedRow = (): HTMLElement =>
      screen.getAllByRole('row').find((row) => row.textContent?.includes('LOT-3')) as HTMLElement;
    /* 장부 10 → 지금 재고 9, 센 값 8 → 차이 -1. 다른 줄은 장부 10 · 차이 -2 그대로. */
    await waitFor(() => {
      expect(postedRow()).toHaveTextContent('9 EA');
    });
    expect(postedRow()).toHaveTextContent('-1 EA');
    expect(postedRow()).not.toHaveTextContent('10 EA');

    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '7');
    expect(postedRow()).toHaveTextContent('-2 EA');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    await waitFor(() => {
      expect(server.puts).toHaveLength(1);
    });
    const sent = server.puts[0]?.lines.find((line) => line.inventoryCountLineId === LINE.posted);
    expect(sent).toMatchObject({ countedQty: 7 });
    expect(sent).not.toHaveProperty('systemQty');
  });

  it('잔액을 다 받지 못해 그 자리가 없으면 0 이 아니라 저장된 장부를 보인다', async () => {
    const server: Server = { remaining: [], puts: [], balancesTruncated: true, balancePages: [] };
    renderInput(server);

    await waitForHolds();
    /* 둘째 쪽이 비어 받기를 멈춘 뒤(다 받지 못함)에도 저장된 장부 그대로다. */
    await waitFor(() => {
      expect(server.balancePages).toContain(2);
    });
    const postedRow = (): HTMLElement =>
      screen.getAllByRole('row').find((row) => row.textContent?.includes('LOT-3')) as HTMLElement;
    await waitFor(() => {
      expect(postedRow()).toHaveTextContent('10 EA');
    });
    expect(postedRow()).toHaveTextContent('-2 EA');
  });

  it.each([
    ['결재 전', LINE.draft, 2],
    ['반려', LINE.rejected, 1],
  ] as const)('%s 전표가 잡은 줄은 서버가 그 전표 수량을 맞추므로 차이가 남아도 창을 열지 않는다', async (_, lineId, index) => {
    const server: Server = { remaining: [lineId], puts: [] };
    const { user, onRemainingVariance } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[index] as HTMLInputElement);
    await user.type(fields[index] as HTMLInputElement, '10');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
    expect(onRemainingVariance).not.toHaveBeenCalled();
  });
});
