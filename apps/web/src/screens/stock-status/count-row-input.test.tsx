import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { countDetailBody, countLineResponse, uncountedLineResponse } from '../stocktaking/fixtures';
import { EMPTY_LINE_DRAFTS, type LineDrafts } from '../stocktaking/line-draft';
import { lineStartOf, patchLineDraft, type LineStart, type LineStarts } from './count-lines';
import { CountRowInput, type CountTarget } from './count-row-input';
import type { StockCountState } from './use-stock-count';

const ts = messages.stocktaking.inStatus;
const COUNT_ID = 9001;
const DETAIL_PATH = `/inventory/counts/${String(COUNT_ID)}`;
const LINES_PATH = `${DETAIL_PATH}/lines`;
const ITEM = 9301;
const LOC_A = 9701;
const LOC_B = 9702;
const LINE_A = 9401;
const LINE_B = 9411;
const LOC_C = 9703;
const ITEM_OTHER = 9302;
const LINE_OTHER = 9421;

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 200, total: items.length },
});

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

interface Server {
  lines: Record<number, ReturnType<typeof countLineResponse>[]>;
  puts: { locationId: number; lines: { inventoryCountLineId: number; countedQty: number }[] }[];
  failPutAt: number | null;
  applyPuts?: boolean;
  conflictPutAt?: number;
  wholeLineGets?: number;
}

const routesOf = (server: Server): StubRoute[] => [
  {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () =>
      jsonResponse(countDetailBody({ inventoryCountId: COUNT_ID }), { headers: { ETag: '1' } }),
  },
  {
    match: (request) => isGet(request, LINES_PATH),
    respond: (request) => {
      const query = new URL(request.url).searchParams;
      const locationId = query.get('locationId');
      const itemId = query.get('itemId');
      if (locationId === null && itemId === null)
        server.wholeLineGets = (server.wholeLineGets ?? 0) + 1;
      const items = (
        locationId === null
          ? Object.values(server.lines).flat()
          : (server.lines[Number(locationId)] ?? [])
      ).filter((line) => itemId === null || String(line.itemId) === itemId);

      return jsonResponse(listBody(items));
    },
  },
  {
    match: (request) => request.method === 'PUT' && new URL(request.url).pathname === LINES_PATH,
    respond: async (request) => {
      const body = (await request.json()) as Server['puts'][number];
      server.puts.push(body);

      if (server.applyPuts === true) {
        server.lines[body.locationId] = (server.lines[body.locationId] ?? []).map((line) => {
          const sent = body.lines.find(
            (entry) => entry.inventoryCountLineId === line.inventoryCountLineId,
          );

          return sent === undefined
            ? line
            : countLineResponse({
                inventoryCountLineId: line.inventoryCountLineId,
                locationId: line.locationId,
                itemId: line.itemId,
                systemQty: line.systemQty,
                countedQty: sent.countedQty,
              });
        });
      }

      if (server.conflictPutAt === body.locationId) {
        return jsonResponse({ message: '' }, { status: 409 });
      }

      if (server.failPutAt === body.locationId) {
        return jsonResponse({ message: '' }, { status: 500 });
      }

      return jsonResponse(listBody([]));
    },
  },
  {
    match: (request) => isGet(request, '/mdm/uoms'),
    respond: () =>
      jsonResponse(
        listBody([{ uomId: 9501, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }]),
      ),
  },
  {
    match: (request) => /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
    respond: () =>
      jsonResponse({
        item: { itemId: ITEM, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가' },
      }),
  },
  { match: (request) => request.method === 'GET', respond: () => jsonResponse(listBody([])) },
];

const Harness = ({ target, isReadOnly = false }: { target: CountTarget; isReadOnly?: boolean }) => {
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
      detail: undefined,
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
    clearDrafts: (lineIds) => {
      setStarts((prev) => {
        if (lineIds === undefined) return {};
        const next: Record<number, LineStart> = { ...prev };
        for (const id of lineIds) delete next[id];
        return next;
      });
      setDrafts((prev) => {
        if (lineIds === undefined) return EMPTY_LINE_DRAFTS;
        const next: Record<number, LineDrafts[number]> = { ...prev };
        for (const id of lineIds) delete next[id];
        return next;
      });
    },
    markClosed: () => undefined,
  };

  return (
    <CountRowInput
      inventoryCountId={COUNT_ID}
      isBlind={false}
      target={target}
      targetTitle="SAMPLE-ITEM-01"
      locationLookup={{
        entries: [
          { value: String(LOC_A), label: 'LOC-A', isActive: true },
          { value: String(LOC_B), label: 'LOC-B', isActive: true },
          { value: String(LOC_C), label: 'LOC-C', isActive: true },
        ],
        isError: false,
        isLoading: false,
      }}
      knownLotNames={new Map([[9601, 'LOT-1']])}
      state={state}
      isReadOnly={isReadOnly}
    />
  );
};

const ITEM_TARGET: CountTarget = { kind: 'item', itemId: ITEM };

const twoLocationServer = (): Server => ({
  lines: {
    [LOC_A]: [
      uncountedLineResponse({
        inventoryCountLineId: LINE_A,
        locationId: LOC_A,
        itemId: ITEM,
        systemQty: 10,
      }),
    ],
    [LOC_B]: [
      uncountedLineResponse({
        inventoryCountLineId: LINE_B,
        locationId: LOC_B,
        itemId: ITEM,
        systemQty: 10,
      }),
    ],
  },
  puts: [],
  failPutAt: null,
});

const renderInput = (server: Server, props: { isReadOnly?: boolean } = {}) => {
  renderWithProviders(<Harness target={ITEM_TARGET} {...props} />, {
    fetch: createStubFetch(routesOf(server)),
  });

  return userEvent.setup();
};

const qtyFields = async (): Promise<HTMLInputElement[]> =>
  (await screen.findAllByRole('textbox', { name: /실물 수량/ })) as HTMLInputElement[];

describe('CountRowInput — 실사 입력 저장(PR #1881 리뷰 Major 3)', () => {
  it('미실사 줄은 장부 수량으로 채워져 저장 단추가 열리고, 위치마다 저장한다', async () => {
    const server = twoLocationServer();
    const user = renderInput(server);
    const save = await screen.findByRole('button', { name: ts.saveCounted });

    const [qtyA, qtyB] = await qtyFields();
    expect(qtyA).toHaveValue('10');
    expect(qtyB).toHaveValue('10');
    await user.clear(qtyA as HTMLInputElement);
    await user.type(qtyA as HTMLInputElement, '10');
    await user.clear(qtyB as HTMLInputElement);
    await user.type(qtyB as HTMLInputElement, '10');
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    await user.click(save);

    await waitFor(() => {
      expect(server.puts.map((put) => put.locationId).sort()).toEqual([LOC_A, LOC_B]);
    });
    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
  });

  it('단위 소수 자릿수를 넘기면 칸 오류와 함께 저장이 막힌다', async () => {
    const user = renderInput(twoLocationServer());
    const [qtyA] = await qtyFields();

    await user.clear(qtyA as HTMLInputElement);
    await user.type(qtyA as HTMLInputElement, '1.5');

    expect(
      await screen.findByText('이 품목 단위(EA)는 소수 0자리까지 입력할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ts.saveCounted })).toBeDisabled();
  });

  it('한 위치가 실패하면 위치별 결과를 내고 [못 한 위치 다시 저장]은 그 위치만 다시 보낸다', async () => {
    const server: Server = { ...twoLocationServer(), failPutAt: LOC_B };
    const user = renderInput(server);
    const [qtyA, qtyB] = await qtyFields();

    await user.clear(qtyA as HTMLInputElement);
    await user.type(qtyA as HTMLInputElement, '10');
    await user.clear(qtyB as HTMLInputElement);
    await user.type(qtyB as HTMLInputElement, '10');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(ts.savedAt('LOC-A'))).toBeInTheDocument();
    expect(screen.getByText(ts.failedAt('LOC-B'), { exact: false })).toBeInTheDocument();

    server.failPutAt = null;
    server.puts.length = 0;
    await user.click(screen.getByRole('button', { name: ts.retryFailed }));

    await waitFor(() => {
      expect(server.puts.map((put) => put.locationId)).toEqual([LOC_B]);
    });
  });

  it('[못 한 위치 다시 저장]도 화면 검사를 거친다 — 넘친 값으로 고치면 막힌다', async () => {
    const server: Server = { ...twoLocationServer(), failPutAt: LOC_B };
    const user = renderInput(server);
    const [qtyA, qtyB] = await qtyFields();

    await user.clear(qtyA as HTMLInputElement);
    await user.type(qtyA as HTMLInputElement, '10');
    await user.clear(qtyB as HTMLInputElement);
    await user.type(qtyB as HTMLInputElement, '10');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));
    const retry = await screen.findByRole('button', { name: ts.retryFailed });

    const [, failedField] = await qtyFields();
    await user.clear(failedField as HTMLInputElement);
    await user.type(failedField as HTMLInputElement, '10.5');

    expect(retry).toBeDisabled();
  });

  it('다른 위치의 내 줄을 남이 먼저 저장했으면 그 위치는 보내지 않고 충돌을 알린다', async () => {
    const server = twoLocationServer();
    const user = renderInput(server);
    const [qtyA, qtyB] = await qtyFields();

    await user.clear(qtyA as HTMLInputElement);
    await user.type(qtyA as HTMLInputElement, '10');
    await user.clear(qtyB as HTMLInputElement);
    await user.type(qtyB as HTMLInputElement, '10');
    server.lines[LOC_B] = [
      countLineResponse({
        inventoryCountLineId: LINE_B,
        locationId: LOC_B,
        itemId: ITEM,
        systemQty: 10,
        countedQty: 7,
      }),
    ];
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(server.puts.map((put) => put.locationId)).toEqual([LOC_A]);
  });

  it('충돌 뒤 [최신 불러오기]를 누르면 남이 바꾼 줄의 입력을 거두고 서버 값을 보이며, 다시 쳐서 저장하면 된다(PR #1881 재리뷰)', async () => {
    const server: Server = { ...twoLocationServer(), applyPuts: true };
    const user = renderInput(server);
    const [qtyA, qtyB] = await qtyFields();

    await user.clear(qtyA as HTMLInputElement);
    await user.type(qtyA as HTMLInputElement, '10');
    await user.clear(qtyB as HTMLInputElement);
    await user.type(qtyB as HTMLInputElement, '10');
    server.lines[LOC_B] = [
      countLineResponse({
        inventoryCountLineId: LINE_B,
        locationId: LOC_B,
        itemId: ITEM,
        systemQty: 10,
        countedQty: 7,
      }),
    ];
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));
    await user.click(await screen.findByRole('button', { name: messages.conflict.reloadAction }));

    await waitFor(() => {
      expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();
    });
    expect(await screen.findByText('7 EA')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ts.saveCounted })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    await waitFor(async () => {
      const [, fieldB] = await qtyFields();
      expect(fieldB).toHaveValue('7');
    });

    const [, fieldB] = await qtyFields();
    await user.clear(fieldB as HTMLInputElement);
    await user.type(fieldB as HTMLInputElement, '10');
    server.puts.length = 0;
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    await waitFor(() => {
      expect(server.puts.map((put) => put.locationId)).toEqual([LOC_B]);
    });
    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();
  });
});

describe('CountRowInput — 권한 없음(QA B4)', () => {
  it('센 값만 보이고 입력칸 · 저장 단추가 없다', async () => {
    renderInput(
      {
        lines: {
          [LOC_A]: [
            countLineResponse({
              inventoryCountLineId: LINE_A,
              locationId: LOC_A,
              itemId: ITEM,
              countedQty: 8,
            }),
          ],
        },
        puts: [],
        failPutAt: null,
      },
      { isReadOnly: true },
    );

    expect(await screen.findByText('8 EA')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /실물 수량/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ts.saveCounted })).not.toBeInTheDocument();
  });

  it('실사 전체 줄을 읽지 않고 고른 품목의 줄만 읽으며, 다른 품목 이름도 부르지 않는다(PR #1893 재리뷰)', async () => {
    const srv: Server = {
      lines: {
        [LOC_A]: [
          countLineResponse({
            inventoryCountLineId: LINE_A,
            locationId: LOC_A,
            itemId: ITEM,
            countedQty: 8,
          }),
        ],
        [LOC_C]: [
          uncountedLineResponse({
            inventoryCountLineId: LINE_OTHER,
            locationId: LOC_C,
            itemId: ITEM_OTHER,
            systemQty: 4,
          }),
        ],
      },
      puts: [],
      failPutAt: null,
    };
    const requested: string[] = [];
    const routes = routesOf(srv);
    renderWithProviders(<Harness target={ITEM_TARGET} isReadOnly />, {
      fetch: (request) => {
        requested.push(new URL(request.url).pathname + new URL(request.url).search);
        return createStubFetch(routes)(request);
      },
    });

    expect(await screen.findByText('8 EA')).toBeInTheDocument();
    expect(screen.queryByText('4 EA')).not.toBeInTheDocument();
    expect(srv.wholeLineGets ?? 0).toBe(0);
    expect(
      requested.some(
        (path) => path.startsWith(LINES_PATH) && path.includes(`itemId=${String(ITEM)}`),
      ),
    ).toBe(true);
    expect(requested.some((path) => path === `/mdm/items/${String(ITEM_OTHER)}`)).toBe(false);
  });
});

describe('CountRowInput — 저장한 줄은 글자 · [수정]으로 다시 입력(사용자 결정 · omf-all-around#405)', () => {
  const savedServer = (): Server => ({
    lines: {
      [LOC_A]: [
        countLineResponse({
          inventoryCountLineId: LINE_A,
          locationId: LOC_A,
          itemId: ITEM,
          systemQty: 10,
          countedQty: 10,
        }),
      ],
      [LOC_B]: [
        uncountedLineResponse({
          inventoryCountLineId: LINE_B,
          locationId: LOC_B,
          itemId: ITEM,
          systemQty: 10,
        }),
      ],
    },
    puts: [],
    failPutAt: null,
  });
  const inputTable = () => screen.findByRole('table', { name: ts.inputTitle });
  const savedCell = async () => {
    const table = await inputTable();
    await waitFor(() => {
      expect(table.querySelector('.stock-status-count-saved')).not.toBeNull();
    });
    return table.querySelector('.stock-status-count-saved');
  };

  it('저장한 줄은 실물 수량이 글자로만 보이고 입력칸은 미실사 줄에만 있다', async () => {
    renderInput(savedServer());

    const table = await inputTable();
    expect(await savedCell()).toHaveTextContent('10 EA');
    expect(within(table).getAllByRole('textbox', { name: /실물 수량/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: ts.editSaved })).toBeInTheDocument();
  });

  it('[수정] → 저장된 값이 든 입력칸 → 고쳐 저장하면 장부로 채운 다른 위치의 미실사 줄과 함께 보내고(의도한 동작) 다시 글자로 돌아간다', async () => {
    const server = savedServer();
    const user = renderInput(server);
    await savedCell();

    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const [fieldA] = await qtyFields();
    expect(fieldA).toHaveValue('10');
    expect(screen.queryByRole('button', { name: ts.editSaved })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: ts.cancelEditSaved })).toBeInTheDocument();

    await user.clear(fieldA as HTMLInputElement);
    await user.type(fieldA as HTMLInputElement, '9');
    server.lines[LOC_A] = [
      countLineResponse({
        inventoryCountLineId: LINE_A,
        locationId: LOC_A,
        itemId: ITEM,
        systemQty: 10,
        countedQty: 10,
      }),
    ];
    const save = screen.getByRole('button', { name: ts.saveCounted });
    await user.click(save);

    await waitFor(() => {
      expect(server.puts.map((put) => put.locationId).sort()).toEqual([LOC_A, LOC_B]);
    });
    expect(
      server.puts.find((put) => put.locationId === LOC_A)?.lines.map((line) => line.countedQty),
    ).toEqual([9]);
    expect(await screen.findByRole('button', { name: ts.editSaved })).toBeInTheDocument();
    expect(within(await inputTable()).getAllByRole('textbox', { name: /실물 수량/ })).toHaveLength(
      1,
    );
  });

  it('[취소] — 고친 값이 있으면 버릴지 묻고, 버리면 다시 글자로 돌아간다', async () => {
    const user = renderInput(savedServer());
    await savedCell();

    await user.click(screen.getByRole('button', { name: ts.editSaved }));
    const [fieldA] = await qtyFields();
    await user.clear(fieldA as HTMLInputElement);
    await user.type(fieldA as HTMLInputElement, '9');
    await user.click(screen.getByRole('button', { name: ts.cancelEditSaved }));

    const leave = messages.common.unsavedLeave;
    const confirm = await screen.findByRole('dialog', { name: leave.title });
    await user.click(within(confirm).getByRole('button', { name: leave.confirm }));

    expect(await savedCell()).toHaveTextContent('10 EA');
    expect(screen.getByRole('button', { name: ts.editSaved })).toBeInTheDocument();
  });
});

describe('CountRowInput — 이 실사의 다른 줄 · 장부 수량 채움(사용자 결정 · omf-all-around#405)', () => {
  const server = (): Server => ({
    lines: {
      [LOC_A]: [
        uncountedLineResponse({
          inventoryCountLineId: LINE_A,
          locationId: LOC_A,
          itemId: ITEM,
          systemQty: 10,
        }),
      ],
      [LOC_C]: [
        uncountedLineResponse({
          inventoryCountLineId: LINE_OTHER,
          locationId: LOC_C,
          itemId: ITEM_OTHER,
          systemQty: 4,
        }),
        countLineResponse({
          inventoryCountLineId: LINE_OTHER + 1,
          locationId: LOC_C,
          itemId: ITEM_OTHER,
          systemQty: 3,
          countedQty: 3,
        }),
      ],
    },
    puts: [],
    failPutAt: null,
  });

  it('고른 줄 뒤에 이 실사의 다른 줄이 같은 표로 붙고(센 줄은 글자), 미실사 줄은 장부 수량으로 채워져 바로 저장할 수 있다(의도한 동작 — 모든 위치의 채운 줄을 센 것으로 보낸다)', async () => {
    const srv = server();
    const user = renderInput(srv);

    const fields = await qtyFields();
    expect(fields.map((field) => field.value)).toEqual(['10', '4']);
    expect(screen.getAllByRole('table', { name: ts.inputTitle })).toHaveLength(1);
    const save = screen.getByRole('button', { name: ts.saveCounted });
    await waitFor(() => {
      expect(save).toBeEnabled();
    });

    await user.click(save);
    await waitFor(() => {
      expect(srv.puts.map((put) => put.locationId).sort()).toEqual([LOC_A, LOC_C]);
    });
    expect(
      srv.puts
        .find((put) => put.locationId === LOC_C)
        ?.lines.map((line) => [line.inventoryCountLineId, line.countedQty]),
    ).toEqual([
      [LINE_OTHER, 4],
      [LINE_OTHER + 1, 3],
    ]);
  });

  it('남은 미실사 줄을 고쳐 넣으면 그 값으로 보낸다', async () => {
    const srv = server();
    const user = renderInput(srv);

    const [, other] = await qtyFields();
    await user.clear(other as HTMLInputElement);
    await user.type(other as HTMLInputElement, '4');
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    await waitFor(() => {
      expect(srv.puts.find((put) => put.locationId === LOC_C)?.lines[0]?.countedQty).toBe(4);
    });
  });

  it('저장해도 다른 줄이 표에서 빠지지 않고 같은 순서로 글자가 된다', async () => {
    const srv: Server = { ...server(), applyPuts: true };
    const user = renderInput(srv);

    await qtyFields();
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));
    expect(await screen.findByText(ts.savedToast)).toBeInTheDocument();

    const table = await screen.findByRole('table', { name: ts.inputTitle });
    await waitFor(() => {
      expect(
        [...table.querySelectorAll('.stock-status-count-saved')].map((cell) => cell.textContent),
      ).toEqual(['10 EA', '4 EA', '3 EA']);
    });
    expect(within(table).queryAllByRole('textbox', { name: /실물 수량/ })).toHaveLength(0);
  });

  it('손대지 않은 채운 줄도 위치마다 남의 변경을 확인한다 — 남이 먼저 센 위치는 보내지 않고 충돌을 알린다', async () => {
    const srv = server();
    const user = renderInput(srv);

    await qtyFields();
    srv.lines[LOC_C] = [
      countLineResponse({
        inventoryCountLineId: LINE_OTHER,
        locationId: LOC_C,
        itemId: ITEM_OTHER,
        systemQty: 4,
        countedQty: 5,
      }),
      countLineResponse({
        inventoryCountLineId: LINE_OTHER + 1,
        locationId: LOC_C,
        itemId: ITEM_OTHER,
        systemQty: 3,
        countedQty: 3,
      }),
    ];
    await user.click(screen.getByRole('button', { name: ts.saveCounted }));

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(srv.puts.map((put) => put.locationId)).toEqual([LOC_A]);
  });

  it('채운 줄을 보낸 위치가 409로 거절되면 그 위치만 실패로 알린다', async () => {
    const srv: Server = { ...server(), conflictPutAt: LOC_C };
    const user = renderInput(srv);

    await qtyFields();
    const save = screen.getByRole('button', { name: ts.saveCounted });
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    await user.click(save);

    expect(await screen.findByText(ts.failedAt('LOC-C'), { exact: false })).toBeInTheDocument();
    expect(screen.getByText(ts.savedAt('LOC-A'))).toBeInTheDocument();
  });
});

describe('CountRowInput — 실사 줄은 실사마다 한 번만 읽는다(PR #1893 리뷰 Major 2)', () => {
  it('왼쪽에서 다른 행을 골라도 실사 줄을 다시 부르지 않고, 고른 줄을 앞으로 옮긴다', async () => {
    const srv: Server = {
      lines: {
        [LOC_A]: [
          uncountedLineResponse({
            inventoryCountLineId: LINE_A,
            locationId: LOC_A,
            itemId: ITEM,
            systemQty: 10,
          }),
        ],
        [LOC_C]: [
          uncountedLineResponse({
            inventoryCountLineId: LINE_OTHER,
            locationId: LOC_C,
            itemId: ITEM_OTHER,
            systemQty: 4,
          }),
        ],
      },
      puts: [],
      failPutAt: null,
    };
    const Switcher = () => {
      const [target, setTarget] = useState<CountTarget>(ITEM_TARGET);

      return (
        <>
          <button
            type="button"
            onClick={() => {
              setTarget({ kind: 'location', locationId: LOC_C, focus: null });
            }}
          >
            switch
          </button>
          <Harness target={target} />
        </>
      );
    };
    renderWithProviders(<Switcher />, { fetch: createStubFetch(routesOf(srv)) });
    const user = userEvent.setup();

    expect((await qtyFields()).map((field) => field.value)).toEqual(['10', '4']);
    expect(srv.wholeLineGets).toBe(1);

    await user.click(screen.getByRole('button', { name: 'switch' }));

    await waitFor(async () => {
      expect((await qtyFields()).map((field) => field.value)).toEqual(['4', '10']);
    });
    expect(srv.wholeLineGets).toBe(1);
  });

  it('LOT 번호 · 품목 이름은 줄에 실려 온 것을 쓴다 — LOT 목록 · 품목 상세를 따로 부르지 않는다', async () => {
    const server = twoLocationServer();
    server.lines[LOC_A] = [
      uncountedLineResponse({
        inventoryCountLineId: LINE_A,
        locationId: LOC_A,
        itemId: ITEM,
        lotId: 9602,
        lotNo: 'SYN-LOT-0002',
        itemCode: 'SYN-ITEM-01',
        itemName: 'Synthetic item',
        itemNameKo: '합성 품목 한',
        itemNameVi: null,
        systemQty: 10,
      }),
    ];
    const asked: string[] = [];
    const stub = createStubFetch(routesOf(server));
    renderWithProviders(<Harness target={ITEM_TARGET} />, {
      fetch: (request) => {
        asked.push(new URL(request.url).pathname);
        return stub(request);
      },
    });

    expect(
      await screen.findByRole('textbox', { name: 'SYN-LOT-0002 실물 수량' }),
    ).toBeInTheDocument();
    expect(asked.filter((path) => path.startsWith('/trace/lots'))).toEqual([]);
    await userEvent.hover(screen.getByText(/SYN-LOT-0002$/));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'SYN-ITEM-01 · 합성 품목 한 · SYN-LOT-0002',
    );
    expect(asked.filter((path) => path.startsWith('/mdm/items/'))).toEqual([]);
  });
});
