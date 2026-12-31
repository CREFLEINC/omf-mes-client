import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PcScanIssue } from './pc-screen';

const t = messages.popScanIssue;
const bags = messages.materialPicking.bags;
const cancelText = messages.materialPicking.issueCancel;

const lot = (lotId: number, lotNo: string, isSplit = true) => ({
  lotId,
  lotNo,
  qty: 25,
  issuedQty: 0,
  splitFromLot: isSplit ? { lotId: 1, lotNo: 'BOX' } : null,
  locationId: 21,
  locationCode: 'A-01',
  locationAliasName: null,
});

const orderOf = (pickingOrderId: number) => ({
  pickingOrderId,
  pickingOrderNo: `PK-${String(pickingOrderId)}`,
  warehouseId: 51,
  warehouseName: '자재창고',
  toWarehouse: { warehouseId: 60, warehouseCode: 'WH20', warehouseName: '생산창고' },
  itemCount: 1,
  statusCode: 'REGISTERED',
});

const lineOf = (pickingLineId: number, pickedLots: object[], pickedQty = 100) => ({
  pickedQty,
  issuedQty: 0,
  pickingLineId,
  itemId: 31,
  itemCode: 'RM-01',
  itemName: '수지',
  itemSpec: 'ABS',
  uomId: 9,
  pickedLots,
});

const ISSUE = {
  goodsIssueId: 900,
  goodsIssueNo: 'GI-900',
  issueRequestNo: 'IR-1',
  leadItem: { itemCode: 'RM-01', itemName: '수지' },
  itemCount: 1,
  lotCount: 2,
  destinationWarehouse: { warehouseCode: 'WH20' },
  issuedAt: '2026-12-30T03:00:00Z',
};

const setup = ({
  replies = [],
  sharedLots = [],
}: { replies?: (() => Response)[]; sharedLots?: object[] } = {}) => {
  const posts: { key: string | null; worker: string | null; body: Record<string, unknown> }[] = [];
  const cancels: { worker: string | null; body: unknown }[] = [];
  const issuedLots = new Set<number>();
  let isCancelled = false;
  const details = () => [
    {
      pickingOrder: orderOf(7),
      lines: [lineOf(41, [lot(11, 'BOX-S1'), lot(12, 'BOX-S2'), lot(13, 'WHOLE', false)])],
    },
    {
      pickingOrder: orderOf(8),
      lines: [
        lineOf(51, [lot(21, 'BOX-S9')]),
        lineOf(53, sharedLots),
        lineOf(52, [lot(22, 'BOX-S8')], 0),
      ],
    },
  ];
  const route = (
    method: string,
    pathname: string,
    respond: (request: Request) => Response | Promise<Response>,
  ) => ({
    match: (request: Request) =>
      request.method === method && new URL(request.url).pathname === pathname,
    respond,
  });
  const pageOf = (items: object[]) =>
    jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
  const afterIssue = (detail: ReturnType<typeof details>[number]) => ({
    ...detail,
    lines: detail.lines.map((line) => ({
      ...line,
      pickedLots: (line.pickedLots as ReturnType<typeof lot>[]).map((each) =>
        issuedLots.has(each.lotId) ? { ...each, issuedQty: each.qty } : each,
      ),
    })),
  });

  renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: 7,
        processes: null,
        equipment: null,
        workerNo: '900028',
        plantId: 7701,
        warehouseId: 51,
      }}
    >
      <PcScanIssue warehouseId={51} workerNo="900028" />
      <PuToastHost />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname.endsWith('/accessible-screens'),
          respond: () => jsonResponse({ screenCodes: ['P-01-02'], items: [] }),
        },
        route('GET', '/logistics/picking-orders', () => pageOf([orderOf(7), orderOf(8)])),
        ...details().map((detail) =>
          route(
            'GET',
            `/logistics/picking-orders/${String(detail.pickingOrder.pickingOrderId)}`,
            () => jsonResponse(afterIssue(detail)),
          ),
        ),
        route('GET', '/mdm/code-values', () => pageOf([{ code: 'PRODUCTION' }])),
        route('GET', '/mdm/uoms', () => pageOf([{ uomId: 9, uomCode: 'KG' }])),
        route('POST', '/logistics/goods-issues', async (request) => {
          const body = (await request.json()) as { lines: { lotId: number }[] };

          posts.push({
            key: request.headers.get('Idempotency-Key'),
            worker: request.headers.get('X-Worker-No'),
            body,
          });
          const reply = replies.shift();

          if (reply !== undefined) return reply();
          body.lines.forEach(({ lotId }) => issuedLots.add(lotId));

          return jsonResponse({ goodsIssue: ISSUE, lines: [] }, { status: 201 });
        }),
        route('GET', '/logistics/goods-issues', () => pageOf(isCancelled ? [] : [ISSUE])),
        route('GET', '/logistics/goods-issues/900/lines', () =>
          pageOf([{ goodsIssueLineId: 1, lotNo: 'BOX-S1', issueQty: 25, uomId: 9 }]),
        ),
        route('POST', '/logistics/goods-issues/900:cancel', async (request) => {
          cancels.push({
            worker: request.headers.get('X-Worker-No'),
            body: await request.json(),
          });
          isCancelled = true;

          return jsonResponse({ pickingOrderId: 7, repickable: true });
        }),
      ]),
    },
  );

  return { posts, cancels };
};

const start = async (options?: Parameters<typeof setup>[0]) => {
  const calls = setup(options);
  const user = userEvent.setup();

  await screen.findByText('PK-7');
  await screen.findByText('PK-8');
  const scan = async (code: string) => {
    await user.type(screen.getByPlaceholderText(bags.scanPlaceholder), `${code}{Enter}`);
  };

  return { ...calls, user, scan };
};

const lotIdsOf = (body: Record<string, unknown>) =>
  (body.lines as { lotId: number }[]).map(({ lotId }) => lotId);

describe('소포장 스캔 출고', () => {
  it('스캔한 소포장의 피킹을 열고 나누지 않은 LOT도 스캔해야 모두 출고한다', async () => {
    const { posts, scan, user } = await start();

    await scan('BOX-S1');
    expect(await screen.findAllByText(bags.progress(1, 3))).not.toHaveLength(0);
    await scan('BOX-S2');
    await scan('WHOLE');
    await user.click(await screen.findByRole('button', { name: new RegExp(bags.issue(3)) }));

    await screen.findByText(t.issued(3, 'GI-900'));
    expect(posts).toHaveLength(1);
    expect(posts[0]?.worker).toBe('900028');
    expect(posts[0]?.body).toMatchObject({
      issueTypeCode: 'PRODUCTION',
      sourceDocumentTypeCode: 'PICKING_ORDER',
      sourceDocumentId: 7,
      sourceWarehouseId: 51,
      postImmediately: true,
    });
    expect(lotIdsOf(posts[0]?.body ?? {})).toEqual([11, 12, 13]);
    await waitFor(() => {
      expect(screen.queryByText('PK-7')).toBeNull();
    });
  });

  it('덜 스캔하면 먼저 묻고 스캔한 것만 출고한다', async () => {
    const { posts, scan, user } = await start();

    await scan('BOX-S1');
    await user.keyboard('{F9}');
    const dialog = await screen.findByRole('dialog', { name: t.partialTitle(2) });

    expect(posts).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: t.issueOnly(1) }));
    await screen.findByText(t.issued(1, 'GI-900'));
    expect(lotIdsOf(posts[0]?.body ?? {})).toEqual([11]);
  });

  it('다른 자재와 꺼낸 박스는 알리고 확인하지 않는다', async () => {
    const { scan } = await start();

    await scan('NONE');
    expect(await screen.findByText(bags.other)).toBeInTheDocument();
    await scan('BOX');
    expect(await screen.findByText(bags.box)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: new RegExp(`^${bags.issueNone}(?! )`) }),
    ).toBeDisabled();
  });

  it('출고를 취소해 피킹이 풀린 소포장은 세지 않고 다시 피킹하라고 알린다', async () => {
    const { scan } = await start();

    expect(await screen.findByText(bags.progress(0, 1))).toBeInTheDocument();
    await scan('BOX-S8');
    expect(await screen.findByText(t.unpicked)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: new RegExp(`^${bags.issueNone}(?! )`) }),
    ).toBeDisabled();
  });

  it('같은 LOT이 여러 피킹에 있으면 고른 피킹에서만 확인한다', async () => {
    const { scan, user } = await start({ sharedLots: [lot(13, 'WHOLE', false)] });

    await scan('WHOLE');
    expect(await screen.findByText(t.several)).toBeInTheDocument();
    await user.click(screen.getByText('PK-8'));
    await scan('WHOLE');
    expect(await screen.findAllByText(bags.progress(1, 2))).not.toHaveLength(0);
    expect(screen.getByText(bags.progress(0, 3))).toBeInTheDocument();
  });

  it('결과를 모르면 같은 요청을 같은 키로 다시 보낸다', async () => {
    const { posts, scan, user } = await start({
      replies: [() => jsonResponse({}, { status: 503 })],
    });

    await scan('BOX-S9');
    await user.keyboard('{F9}');
    await screen.findByText(t.unknown);
    await user.click(screen.getByRole('button', { name: new RegExp(t.retry) }));
    await screen.findByText(t.issued(1, 'GI-900'));

    expect(posts).toHaveLength(2);
    expect(posts[1]).toEqual(posts[0]);
  });

  it('서버가 거절하면 확인한 소포장을 남기고 출고하지 못했다고 알린다', async () => {
    const { scan, user } = await start({
      replies: [() => jsonResponse({}, { status: 403 })],
    });

    await scan('BOX-S9');
    await user.keyboard('{F9}');

    expect(await screen.findByRole('alert')).toHaveTextContent(t.failed(''));
    expect(screen.getByRole('button', { name: new RegExp(bags.issue(1)) })).toBeEnabled();
  });

  it('출고 알림은 닫을 수 있고, 닫아도 출고는 그대로다', async () => {
    const { cancels, scan, user } = await start();

    expect(screen.queryByRole('button', { name: messages.common.close })).toBeNull();
    await scan('BOX-S9');
    await user.keyboard('{F9}');
    await screen.findByText(t.issued(1, 'GI-900'));
    await user.click(screen.getByRole('button', { name: messages.common.close }));

    expect(screen.queryByText(t.issued(1, 'GI-900'))).toBeNull();
    expect(screen.getByText(t.ready)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.close })).toBeNull();
    expect(cancels).toEqual([]);
  });

  it('출고 완료에서 출고를 골라 사유와 함께 취소한다', async () => {
    const { cancels, scan, user } = await start();

    await scan('BOX-S9');
    await user.keyboard('{F9}');
    await screen.findByText(t.issued(1, 'GI-900'));
    await user.click(screen.getByRole('button', { name: t.states.after }));
    await user.click(await screen.findByText('GI-900'));
    await user.selectOptions(await screen.findByLabelText(cancelText.reasonLegend), 'qty');
    await user.click(screen.getByRole('button', { name: cancelText.submit }));
    const dialog = await screen.findByRole('dialog', { name: cancelText.confirmTitle });

    await user.click(within(dialog).getByRole('button', { name: cancelText.submit }));
    await waitFor(() => {
      expect(cancels).toEqual([
        { worker: '900028', body: { cancelReason: cancelText.reasons.qty } },
      ]);
    });
    expect(await screen.findByText(cancelText.none)).toBeInTheDocument();
    expect(screen.getByText(`${cancelText.done}. ${t.backToBefore}`)).toBeInTheDocument();
  });
});
