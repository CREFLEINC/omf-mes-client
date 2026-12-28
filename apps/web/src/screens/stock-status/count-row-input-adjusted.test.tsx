import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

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

const ts = messages.stocktaking.inStatus;
const COUNT_ID = 9001;
const DETAIL_PATH = `/inventory/counts/${String(COUNT_ID)}`;
const LINES_PATH = `${DETAIL_PATH}/lines`;
const ITEM = 9301;
const LOC = 9701;

const LINE = { pending: 9401, approved: 9402, posted: 9403, rejected: 9404, draft: 9405 } as const;
const ADJUSTMENTS = [
  {
    id: 801,
    line: LINE.pending,
    statusCode: 'REGISTERED',
    approvalRequestId: 701,
    approval: 'PENDING',
  },
  {
    id: 802,
    line: LINE.approved,
    statusCode: 'REGISTERED',
    approvalRequestId: 702,
    approval: 'APPROVED',
  },
  { id: 803, line: LINE.posted, statusCode: 'POSTED', approvalRequestId: null, approval: null },
  {
    id: 804,
    line: LINE.rejected,
    statusCode: 'REGISTERED',
    approvalRequestId: 704,
    approval: 'REJECTED',
  },
  { id: 805, line: LINE.draft, statusCode: 'REGISTERED', approvalRequestId: null, approval: null },
] as const;

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 200, total: items.length },
});
const pathOf = (request: Request): string => new URL(request.url).pathname;

interface Server {
  remaining: number[];
  puts: { lines: { inventoryCountLineId: number; countedQty: number }[] }[];
  lineCalls?: URLSearchParams[];
  postedStock?: number;
  postedLine?: Partial<(typeof lines)[number]>;
  rejected?: { field: string; code: string }[];
  approvalCalls?: number;
}

const LOCK_CODE: Record<number, 'APPROVAL_PENDING' | 'APPROVED_NOT_POSTED'> = {
  [LINE.pending]: 'APPROVAL_PENDING',
  [LINE.approved]: 'APPROVED_NOT_POSTED',
};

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
    adjustmentLockCode: LOCK_CODE[inventoryCountLineId] ?? null,
  }),
);

const stockOf = (server: Server, lotId: number | null | undefined): number =>
  lotId === 9602 ? (server.postedStock ?? 9) : 0;

const linesOf = (server: Server) =>
  lines.map((line) => ({
    ...line,
    ...(line.inventoryCountLineId === LINE.posted ? server.postedLine : {}),
    currentQty: stockOf(server, line.lotId),
  }));

type SentLine = {
  inventoryCountLineId: number;
  lotId?: number | null;
  countedQty: number;
  countedAt: string;
  varianceReasonCode?: string;
};

const serverReasonErrors = (server: Server, sent: SentLine[]) =>
  sent.flatMap((line, index) => {
    const stored = linesOf(server).find(
      (entry) => entry.inventoryCountLineId === line.inventoryCountLineId,
    );
    const unchanged =
      stored?.counted === true &&
      stored.countedQty === line.countedQty &&
      new Date(stored.countedAt ?? '').getTime() === new Date(line.countedAt).getTime();
    const book = unchanged ? (stored.systemQty ?? 0) : stockOf(server, line.lotId);
    const field = `lines.${String(index)}.varianceReasonCode`;

    if (line.countedQty !== book && line.varianceReasonCode === undefined)
      return [{ field, code: 'REQUIRED' }];
    if (line.countedQty === book && line.varianceReasonCode !== undefined)
      return [{ field, code: 'INVALID' }];

    return [];
  });

const routesOf = (server: Server): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && pathOf(request) === DETAIL_PATH,
    respond: () =>
      jsonResponse(countDetailBody({ inventoryCountId: COUNT_ID }), { headers: { ETag: '1' } }),
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === LINES_PATH,
    respond: (request) => {
      const search = new URL(request.url).searchParams;
      const found =
        search.get('varianceOnly') === 'true'
          ? linesOf(server).filter((line) => server.remaining.includes(line.inventoryCountLineId))
          : linesOf(server);

      server.lineCalls?.push(search);

      return jsonResponse(
        listBody(
          search.get('withCurrentQty') === 'true'
            ? found
            : found.map(({ currentQty: _currentQty, ...line }) => line),
        ),
      );
    },
  },
  {
    match: (request) => request.method === 'PUT' && pathOf(request) === LINES_PATH,
    respond: async (request) => {
      const body = (await request.json()) as Server['puts'][number] & { lines: SentLine[] };
      const errors = serverReasonErrors(server, body.lines);

      if (errors.length > 0) {
        server.rejected = errors;

        return jsonResponse(
          { errors: errors.map((error) => ({ ...error, message: '차이 사유 검사' })) },
          { status: 400 },
        );
      }

      server.puts.push(body);

      return jsonResponse(listBody([]));
    },
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/inventory/adjustments',
    respond: (request) =>
      jsonResponse(
        listBody(
          ADJUSTMENTS.filter(
            (adjustment) =>
              new URL(request.url).searchParams.get('statusCode') === null ||
              adjustment.statusCode === new URL(request.url).searchParams.get('statusCode'),
          ).map((adjustment) => ({
            inventoryAdjustmentId: adjustment.id,
            inventoryAdjustmentNo: `IA-${String(adjustment.id)}`,
            inventoryCountId: COUNT_ID,
            reasonCode: 'COUNT_VARIANCE',
            statusCode: adjustment.statusCode,
            approvalRequestId: adjustment.approvalRequestId,
            adjustedAt: null,
            erpMessageQueued: false,
            lines: [{ inventoryCountLineId: adjustment.line }],
          })),
        ),
      ),
  },
  {
    match: (request) =>
      request.method === 'GET' && /^\/app\/approval-requests\/\d+$/.test(pathOf(request)),
    respond: () => {
      server.approvalCalls = (server.approvalCalls ?? 0) + 1;

      return jsonResponse({ errors: [] }, { status: 403 });
    },
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/mdm/uoms',
    respond: () =>
      jsonResponse(
        listBody([{ uomId: 9501, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }]),
      ),
  },
  { match: (request) => request.method === 'GET', respond: () => jsonResponse(listBody([])) },
];

const Harness = () => {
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
      knownLotNames={
        new Map(lines.map((line, index) => [line.lotId ?? 0, `LOT-${String(index + 1)}`]))
      }
      state={state}
    />
  );
};

const renderInput = (server: Server) => {
  renderWithProviders(<Harness />, {
    fetch: createStubFetch(routesOf(server)),
  });

  return { user: userEvent.setup() };
};

const qtyFields = async (): Promise<HTMLInputElement[]> =>
  (await screen.findAllByRole('textbox', { name: /실물 수량/ })) as HTMLInputElement[];

const waitForHolds = async (): Promise<void> => {
  expect(await screen.findByLabelText(ts.lockedPendingTip)).toBeInTheDocument();
  expect(screen.getByLabelText(ts.lockedApprovedTip)).toBeInTheDocument();
};

describe('CountRowInput — 조정이 걸린 줄 다시 세기(omf-all-around#451)', () => {
  it('자물쇠 안내 문구를 표 밖에 띄운다 — 표 안에 띄우면 열 너비가 늘어난다(omf-all-around#535)', async () => {
    const { user } = renderInput({ remaining: [LINE.posted], puts: [] });

    await waitForHolds();
    await user.hover(screen.getByLabelText(ts.lockedPendingTip));

    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent(ts.lockedPendingTip);
    expect(tip.closest('table')).toBeNull();

    await user.unhover(screen.getByLabelText(ts.lockedPendingTip));
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.hover(screen.getByLabelText(ts.lockedPendingTip));
    fireEvent.scroll(document);
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.click(screen.getByLabelText(ts.lockedApprovedTip));
    expect(screen.getByRole('tooltip')).toHaveTextContent(ts.lockedApprovedTip);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('반영된 조정의 줄을 다시 세어 저장하면 차이가 남아도 저장만 한다 — 조정은 실사 정보 [재고 조정]으로(omf-all-around#454)', async () => {
    const server: Server = { remaining: [LINE.posted], puts: [] };
    const { user } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '10');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
    expect(server.puts[0]?.lines).toContainEqual(
      expect.objectContaining({ inventoryCountLineId: LINE.posted, countedQty: 10 }),
    );
  });

  it('다시 센 줄에 차이가 남지 않아도 저장한다', async () => {
    const server: Server = { remaining: [], puts: [] };
    const { user } = renderInput(server);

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
  });

  it('반영된 조정이 걸린 줄은 장부 · 차이를 지금 재고로 보이고, 저장은 종전대로 보낸다', async () => {
    const server: Server = { remaining: [], puts: [] };
    const { user } = renderInput(server);

    await waitForHolds();
    const postedRow = (): HTMLElement =>
      screen.getAllByRole('row').find((row) => row.textContent?.includes('LOT-3')) as HTMLElement;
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

  it('반영 뒤 재고가 센 수량과 같아졌으면 같은 수량을 다시 저장할 때 사유를 요구하지도 보내지도 않는다 — 서버도 차이 0 으로 본다', async () => {
    const server: Server = { remaining: [], puts: [], postedStock: 8 };
    const { user } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '8');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
    expect(server.rejected).toBeUndefined();
    const sent = server.puts[0]?.lines.find((line) => line.inventoryCountLineId === LINE.posted);
    expect(sent).toMatchObject({ countedQty: 8 });
    expect(sent).not.toHaveProperty('varianceReasonCode');
  });

  it('저장된 장부로는 차이가 없어도 지금 재고와 다르면 사유를 요구한다 — 서버도 사유를 요구한다', async () => {
    const server: Server = {
      remaining: [],
      puts: [],
      postedStock: 8,
      postedLine: { countedQty: 10, varianceQty: 0, varianceReasonCode: null },
    };
    const { user } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '10');

    const save = screen.getByRole('button', { name: ts.saveCounted });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(
      messages.stocktaking.actionReasons.saveReasonListPending,
    );
    expect(server.puts).toHaveLength(0);
  });

  it('화면이 받은 재고가 낡았으면 저장 직전 그 위치의 실사 줄을 새로 읽어 지금 재고로 가른다', async () => {
    const server: Server = { remaining: [], puts: [], postedStock: 7, lineCalls: [] };
    const { user } = renderInput(server);

    await waitForHolds();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const fields = await qtyFields();
    await user.clear(fields[0] as HTMLInputElement);
    await user.type(fields[0] as HTMLInputElement, '7');
    const loads = server.lineCalls?.length ?? 0;
    server.postedStock = 6;
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
    expect(server.rejected).toBeUndefined();
    expect(
      (server.lineCalls ?? [])
        .slice(loads)
        .map((search) => [search.get('locationId'), search.get('withCurrentQty')]),
    ).toContainEqual([String(LOC), 'true']);
    const sent = server.puts[0]?.lines.find((line) => line.inventoryCountLineId === LINE.posted) as
      SentLine | undefined;
    expect(sent).toMatchObject({ countedQty: 7, varianceReasonCode: expect.any(String) });
  });
});
