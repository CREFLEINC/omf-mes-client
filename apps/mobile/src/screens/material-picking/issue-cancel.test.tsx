import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { dayBefore } from '../../patterns/day-stepper';
import { plantToday } from '../../patterns/plant-time';
import { useWorkerSession } from '../../patterns/worker-session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { MaterialIssueScreen } from './issue-screen';
import { MaterialPickingScreen } from './screen';

const t = messages.materialPicking.issueCancel;

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

vi.mock('../../patterns/device-token', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/device-token')>()),
  currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: '9001' })).replaceAll('=', '')}.y`,
}));

const NO_LINE = messages.shopfloorReceipt.waiting.noLine;
const WAREHOUSE_ID = 11;
const ISSUE_NO = 'GI-20261225-0001';

interface Options {
  warehouseId?: number | null;
  repickable?: boolean;
  wholeLot?: boolean;
  bundled?: boolean;
  received?: boolean;
  statusCode?: string;
  issuedAt?: string;
  lineName?: string;
  onCart?: boolean;
  issuedWith?: Record<string, unknown>;
  answers?: ('offline' | { status: number; code: string; message: string })[];
}

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) signIn({ workerNo: '100027', workerName: '홍길동' });
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (options: Options = {}) => {
  const cancels: Request[] = [];
  const listQueries: URLSearchParams[] = [];
  const answers = [...(options.answers ?? [])];
  let cancelled = false;
  const pageOf = (items: unknown[]) => ({
    items,
    page: { page: 1, size: 200, total: items.length },
  });
  const order = {
    pickingOrderId: 7,
    pickingOrderNo: 'PK-7',
    pickingTypeCode: 'MATERIAL',
    sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
    sourceDocumentId: 3,
    warehouseId: WAREHOUSE_ID,
    wholeLot: options.wholeLot ?? false,
    statusCode: 'REGISTERED',
  };

  const respond = async (request: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(request.url);

    if (pathname === '/logistics/goods-issues/500:cancel') {
      cancels.push(request.clone());
      const answer = answers.shift();
      if (answer === 'offline') throw new TypeError('Failed to fetch');
      if (answer !== undefined) {
        const { status, code, message } = answer;
        return jsonResponse({ errors: [{ scope: 'screen', code, message }] }, { status });
      }
      cancelled = true;
      return jsonResponse({
        goodsIssueId: 500,
        goodsIssueNo: ISSUE_NO,
        statusCode: 'CANCELLED',
        cancelledAt: '2026-12-25T03:00:00Z',
        pickingOrderId: 7,
        pickingOrderStatusCode: 'REGISTERED',
        repickable: options.repickable ?? true,
      });
    }
    if (searchParams.has('awaitingScanPostOnly')) return jsonResponse(pageOf([]));
    if (pathname === '/logistics/goods-issues') {
      listQueries.push(searchParams);
      return jsonResponse(
        pageOf(
          (cancelled || options.received === true) &&
            searchParams.has('awaitingShopfloorReceiptOnly')
            ? []
            : [
                {
                  goodsIssueId: 500,
                  goodsIssueNo: ISSUE_NO,
                  sourceDocumentTypeCode: 'PICKING_ORDER',
                  sourceDocumentId: 7,
                  issuedAt: options.issuedAt ?? new Date().toISOString(),
                  statusCode: cancelled ? 'CANCELLED' : (options.statusCode ?? 'POSTED'),
                  destinationWarehouse: null,
                  leadItem: { itemId: 31, itemCode: 'ABC-123', itemName: '커버' },
                  itemCount: 1,
                  lotCount: 1,
                  workOrderNo: null,
                  bundled: options.bundled ?? false,
                  demandWorkOrders:
                    options.lineName === undefined
                      ? []
                      : [
                          {
                            workOrderId: 1,
                            productionLine: { productionLineId: 3, lineName: options.lineName },
                          },
                        ],
                  ...options.issuedWith,
                  ...(searchParams.has('withLines')
                    ? {
                        lines: [
                          { goodsIssueLineId: 1, itemId: 31, lotId: 4, issueQty: 200, uomId: 9 },
                          { goodsIssueLineId: 2, itemId: 32, lotId: 5, issueQty: 30, uomId: 9 },
                          { goodsIssueLineId: 3, itemId: 32, lotId: 6, issueQty: 6, uomId: 9 },
                        ],
                      }
                    : {}),
                },
              ],
        ),
      );
    }
    if (pathname === '/logistics/goods-issues/500/lines') {
      return jsonResponse(
        pageOf([
          { goodsIssueLineId: 1, itemId: 31, lotId: 4, issueQty: 200, uomId: 9, splitFromLotId: 1 },
        ]),
      );
    }
    if (pathname === '/logistics/picking-orders/7') {
      return jsonResponse({
        pickingOrder: order,
        lines: [
          {
            pickingLineId: 41,
            pickingOrderId: 7,
            lineNo: 1,
            itemId: 31,
            lotId: 4,
            locationId: 21,
            plannedQty: 200,
            pickedQty: 200,
            uomId: 9,
            statusCode: 'REGISTERED',
            held: false,
            itemCode: 'ABC-123',
            itemName: '커버',
            lotNo: 'LOT-4',
            pickedLots: [
              {
                lotId: 4,
                lotNo: 'LOT-4',
                qty: 200,
                issuedQty: cancelled ? 0 : 200,
                splitFromLot: options.onCart === true ? null : { lotId: 1, lotNo: 'LOT' },
                locationId: 21,
                locationCode: 'A-01',
                locationAliasName: null,
                ...(options.onCart === true
                  ? {
                      cart:
                        cancelled && options.repickable === false
                          ? null
                          : {
                              pickingCartId: 70,
                              cartNo: 2,
                              qty: 200,
                              cartLoadQty: 200,
                              closed: false,
                              printable: true,
                              labelPrinted: true,
                            },
                    }
                  : {}),
              },
            ],
          },
        ],
      });
    }
    if (pathname === '/mdm/item-texts') {
      return jsonResponse({
        items: [
          { itemId: 31, itemCode: 'ABC-123', itemName: '커버' },
          { itemId: 32, itemCode: 'XYZ-777', itemName: '나사' },
        ],
      });
    }
    if (pathname === '/mdm/terminals/9001') {
      return jsonResponse({
        terminalId: 9001,
        terminalCode: 'PDA-1',
        warehouseId: options.warehouseId === undefined ? WAREHOUSE_ID : options.warehouseId,
      });
    }
    return jsonResponse(pageOf([]));
  };

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <Routes>
          <Route path="/" element={<MaterialIssueScreen />} />
          <Route path="/material-picking" element={<MaterialPickingScreen />} />
        </Routes>
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([{ match: () => true, respond }]) },
  );

  return { cancels, listQueries };
};

const openIssue = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: t.open }));
  await user.click(await screen.findByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }));
  await screen.findByRole('table');
};

const openCancel = async (user: ReturnType<typeof userEvent.setup>) => {
  await openIssue(user);
  await user.click(await screen.findByRole('button', { name: t.more }));
  await user.click(screen.getByRole('menuitem', { name: t.submit }));
};

const submit = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => expect(screen.getByRole('button', { name: t.submit })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: t.submit }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.submit }));
};

beforeEach(() => {
  store.clear();
});

describe('출고 취소', () => {
  it('이 단말 창고의 그날 피킹 출고를 UTC 이틀로 묻는다', async () => {
    const user = userEvent.setup();
    const { listQueries } = mount();
    await openIssue(user);
    const today = plantToday();

    expect(Object.fromEntries(listQueries[0] ?? [])).toMatchObject({
      sourceWarehouseId: String(WAREHOUSE_ID),
      sourceDocumentTypeCode: 'PICKING_ORDER',
      issuedAtFrom: dayBefore(today, 1),
      issuedAtTo: today,
    });
    expect(listQueries[0]?.has('awaitingShopfloorReceiptOnly')).toBe(false);
  });

  it('공장 날짜가 다른 출고는 그날 목록에서만 보인다', async () => {
    const user = userEvent.setup();
    mount({ issuedAt: `${dayBefore(plantToday(), 1)}T16:59:00Z` });
    await user.click(await screen.findByRole('button', { name: t.open }));

    expect(await screen.findByText(t.dayNone)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.putawayHistory.prevDay }));
    expect(
      await screen.findByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }),
    ).toBeInTheDocument();
  });

  it('최근 7일을 고르면 그 기간을 한 번에 묻는다', async () => {
    const user = userEvent.setup();
    const { listQueries } = mount({ issuedAt: `${dayBefore(plantToday(), 6)}T03:00:00Z` });
    await user.click(await screen.findByRole('button', { name: t.open }));
    await screen.findByText(t.dayNone);

    await user.click(
      screen.getByRole('button', { name: new RegExp(messages.common.period.title) }),
    );
    await user.click(screen.getByRole('radio', { name: messages.common.period.presets.week }));
    await user.click(screen.getByRole('button', { name: messages.common.period.submit }));

    expect(
      await screen.findByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }),
    ).toBeInTheDocument();
    expect(Object.fromEntries(listQueries.at(-1) ?? [])).toMatchObject({
      issuedAtFrom: dayBefore(plantToday(), 7),
      issuedAtTo: plantToday(),
    });
  });

  it('출고를 품목마다 한 줄로 나누어 수량을 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: t.open }));

    expect(await screen.findByText(t.dayCount(2))).toBeInTheDocument();
    expect(screen.getByText('ABC-123').closest('tr')).toHaveTextContent('200');
    expect(screen.getByText('XYZ-777').closest('tr')).toHaveTextContent('36');
  });

  it('고른 생산라인은 출고를 보고 돌아와도 남고, 전체로 되돌릴 수 있다', async () => {
    const user = userEvent.setup();
    mount({ lineName: '조립 1라인' });
    await user.click(await screen.findByRole('button', { name: t.open }));
    await screen.findByText(t.dayCount(2));

    await user.click(screen.getByRole('button', { name: t.filters.openLine(t.filters.allLines) }));
    expect(screen.queryByRole('radio', { name: new RegExp(NO_LINE) })).toBeNull();
    await user.type(screen.getByRole('searchbox', { name: t.filters.lineSearch }), '2라인');
    expect(screen.getByText(t.filters.noLineMatch)).toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox', { name: t.filters.lineSearch }));
    await user.click(screen.getByRole('radio', { name: /조립 1라인/ }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(t.dayCount(2))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }));
    await screen.findByText(ISSUE_NO);
    act(() => {
      runBackStep();
    });

    await user.click(await screen.findByRole('button', { name: t.filters.openLine('조립 1라인') }));
    await user.click(screen.getByRole('radio', { name: new RegExp(t.filters.allLines) }));
    expect(
      screen.getByRole('button', { name: t.filters.openLine(t.filters.allLines) }),
    ).toBeInTheDocument();
  });

  it('대표가 아닌 품목도 찾고 그 품목의 출고 수량만 더해 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: t.open }));
    const search = screen.getByRole('searchbox', { name: messages.common.itemFilter.label });

    await user.type(search, 'xyz');
    const row = (await screen.findByText('XYZ-777')).closest('tr');
    expect(row).toHaveTextContent('36');
    expect(screen.queryByText('ABC-123')).toBeNull();

    await user.type(search, '없음');
    expect(await screen.findByText(messages.common.itemFilter.noMatch)).toBeInTheDocument();
  });

  it.each([
    [{ received: true }, t.locked.received],
    [{ statusCode: 'CANCELLED' }, t.locked.cancelled],
    [{ statusCode: 'CANCEL_REQUESTED' }, t.locked.cancelRequested],
  ])('취소할 수 없는 출고는 내용만 보인다 %o', async (options, text) => {
    const user = userEvent.setup();
    mount(options);
    await openIssue(user);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.submit })).toBeNull();
    expect(screen.queryByRole('button', { name: t.more })).toBeNull();
  });

  it('취소된 출고는 맨 위에서 알린다', async () => {
    const user = userEvent.setup();
    mount({ statusCode: 'CANCELLED' });
    await openIssue(user);

    const notice = await screen.findByRole('region', { name: t.locked.cancelled });
    expect(
      notice.compareDocumentPosition(screen.getByText(t.facts.no)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('목록과 검색 결과, 상세에 대차 번호와 출고한 작업자를 보인다', async () => {
    const user = userEvent.setup();
    mount({
      onCart: true,
      issuedWith: { pickingCart: { pickingCartId: 501, cartNo: 2 }, issuedByName: '김출고' },
    });
    const shippedBy = `${messages.materialPicking.cart.name(2)} · 김출고`;

    await user.click(await screen.findByRole('button', { name: t.open }));
    expect(await screen.findAllByText(shippedBy)).toHaveLength(2);

    await user.type(screen.getByRole('searchbox'), 'ABC');
    expect(await screen.findByText(shippedBy)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }));
    expect((await screen.findByText(t.facts.worker)).nextSibling).toHaveTextContent('김출고');
  });

  it('상세에는 W/O와 생산라인을 보이고, 취소 사유는 메뉴로 들어가야 나온다', async () => {
    const user = userEvent.setup();
    const demandOf = (workOrderId: number) => ({
      workOrderId,
      workOrderNo: `WO-${String(workOrderId)}`,
      productionLine: { productionLineId: 5, lineCode: 'L5', lineName: '사출 1호기', nameVi: null },
    });
    mount({ issuedWith: { demandWorkOrders: [demandOf(1), demandOf(2)] } });
    await user.click(await screen.findByRole('button', { name: t.open }));
    expect(await screen.findAllByText('L5')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: t.view(ISSUE_NO, 'ABC-123') }));

    expect(screen.getByText('WO-1')).toBeInTheDocument();
    expect(screen.getByText('WO-2')).toBeInTheDocument();
    expect(screen.getByText('사출 1호기')).toBeInTheDocument();
    expect(screen.queryByText(t.reasonLegend)).toBeNull();

    await user.click(await screen.findByRole('button', { name: t.more }));
    await user.click(screen.getByRole('menuitem', { name: t.submit }));
    expect(screen.getByText(t.reasonLegend)).toBeInTheDocument();
    expect(screen.queryByText('WO-1')).toBeNull();

    act(() => {
      runBackStep();
    });
    expect(screen.queryByText(t.reasonLegend)).toBeNull();
    expect(screen.getByText('WO-1')).toBeInTheDocument();
  });

  it('대차 번호와 작업자를 주지 않는 서버에서는 그 자리를 비운다', async () => {
    const user = userEvent.setup();
    mount();
    await openIssue(user);

    expect(await screen.findByText(t.facts.no)).toBeInTheDocument();
    expect(screen.queryByText(t.facts.worker)).toBeNull();
  });

  it('창고가 지정되지 않은 단말은 목록을 묻지 않는다', async () => {
    const user = userEvent.setup();
    const { listQueries } = mount({ warehouseId: null });
    await user.click(await screen.findByRole('button', { name: t.open }));

    expect(await screen.findByText(t.noWarehouse)).toBeInTheDocument();
    expect(listQueries).toHaveLength(0);
  });

  it('사유를 고르고 확인해야 사번과 함께 보내고, 피킹을 유지한 채 소포장 확인으로 돌아간다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount();
    await openCancel(user);

    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.reasons.resend }));
    await submit(user);

    expect(await screen.findByText(t.effects.keepPicked)).toBeInTheDocument();
    expect(screen.getByText(t.effects.keepSplitLabel)).toBeInTheDocument();
    expect(screen.queryByText(t.effects.putBack)).toBeNull();
    await user.click(screen.getByRole('button', { name: t.reissue }));
    const { legend } = messages.materialPicking.bags;
    const check = await screen.findByRole('region', { name: legend });
    await waitFor(() => expect(within(check).getByRole('table')).toHaveTextContent('0/200'));
    expect(cancels).toHaveLength(1);
    expect(cancels[0]?.headers.get('X-Worker-No')).toBe('100027');
    expect(await cancels[0]?.json()).toEqual({ cancelReason: t.reasons.resend });
  });

  it('소포장 출고의 피킹이 잘못됐으면 피킹을 고치러 간다', async () => {
    const user = userEvent.setup();
    mount();
    await openCancel(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);

    await screen.findByText(t.done);
    expect(screen.getByText(t.effects.fixCart)).toBeInTheDocument();
    expect(screen.queryByText(t.effects.keepPicked)).toBeNull();
    expect(screen.queryByText(t.effects.reprintCartLabel)).toBeNull();
    await user.click(screen.getByRole('button', { name: t.fixPick }));
    expect(await screen.findByRole('button', { name: /ABC-123 / })).toBeInTheDocument();
  });

  it('직접 입력은 빈칸이면 막고 적은 글을 보낸다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount();
    await openCancel(user);

    await user.click(screen.getByRole('button', { name: t.reasons.other }));
    await user.type(screen.getByLabelText(t.reasonLabel), '  ');
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
    await user.type(screen.getByLabelText(t.reasonLabel), '대차 착오');
    await submit(user);

    await screen.findByText(t.done);
    expect(await cancels[0]?.json()).toEqual({ cancelReason: '대차 착오' });
  });

  it('답을 못 받으면 대기열에 넣지 않고, 다시 누르면 같은 키로 보낸다', async () => {
    const user = userEvent.setup();
    const { cancels } = mount({ answers: ['offline'] });
    await openCancel(user);
    await user.click(screen.getByRole('button', { name: t.reasons.item }));
    await submit(user);

    await screen.findByText(t.unknown);
    expect([...store.keys()].some((key) => key.includes('outbox'))).toBe(false);
    await submit(user);

    await screen.findByText(t.done);
    const keys = cancels.map((each) => each.headers.get('Idempotency-Key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('서버가 막으면 그 문구를 보이고, 이미 취소된 출고는 다시 보내지 못한다', async () => {
    const user = userEvent.setup();
    mount({
      answers: [
        { status: 409, code: 'STATE_LOCKED', message: '생산 창고가 받은 출고입니다.' },
        { status: 409, code: 'ALREADY_CANCELLED', message: '이미 취소된 출고입니다.' },
      ],
    });
    await openCancel(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));

    await submit(user);
    expect(await screen.findByText('생산 창고가 받은 출고입니다.')).toBeInTheDocument();

    await submit(user);
    expect(await screen.findByText('이미 취소된 출고입니다.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('대차 출고를 취소하면 자재와 라벨을 그대로 두게 하고 같은 대차를 다시 출고하러 간다', async () => {
    const user = userEvent.setup();
    mount({ bundled: true, onCart: true });
    await openCancel(user);
    const cartName = messages.materialPicking.cart.name(2);

    expect(await screen.findByText(cartName)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.reasons.resend }));
    await submit(user);

    await screen.findByText(t.done);
    expect(screen.getByText(t.effects.keepCart)).toBeInTheDocument();
    expect(screen.getByText(t.effects.keepCartLabel)).toBeInTheDocument();
    expect(screen.queryByText(t.effects.putBack)).toBeNull();
    expect(screen.queryByText(t.effects.bundleLabel)).toBeNull();

    await user.click(screen.getByRole('button', { name: t.reissue }));
    expect(
      await screen.findByRole('region', { name: messages.materialPicking.bags.legend }),
    ).toHaveTextContent(cartName);
  });

  it.each(['qty', 'item', 'request'] as const)(
    '피킹이 잘못된 대차 출고를 취소하면 피킹을 고치러 간다 %s',
    async (reason) => {
      const user = userEvent.setup();
      mount({ bundled: true, onCart: true });
      await openCancel(user);
      await screen.findByText(messages.materialPicking.cart.name(2));
      await user.click(screen.getByRole('button', { name: t.reasons[reason] }));
      await submit(user);

      await screen.findByText(t.done);
      expect(screen.getByText(t.effects.fixCart)).toBeInTheDocument();
      expect(screen.queryByText(t.effects.keepCart)).toBeNull();
      expect(screen.queryByRole('button', { name: t.reissue })).toBeNull();

      await user.click(screen.getByRole('button', { name: t.fixPick }));
      expect(await screen.findByRole('button', { name: /ABC-123 / })).toBeInTheDocument();
    },
  );

  it('요청이 끝난 대차 출고를 취소하면 자재를 되돌려 놓고 대차 라벨을 버리게 한다', async () => {
    const user = userEvent.setup();
    mount({ bundled: true, onCart: true, repickable: false });
    await openCancel(user);
    await user.click(screen.getByRole('button', { name: t.reasons.qty }));
    await submit(user);

    await screen.findByText(t.done);
    expect(screen.getByText(t.effects.putBack)).toBeInTheDocument();
    expect(screen.getByText(t.effects.dropCartLabel)).toBeInTheDocument();
    expect(screen.queryByText(t.effects.keepCartLabel)).toBeNull();
    expect(screen.queryByRole('button', { name: t.reissue })).toBeNull();
  });

  it.each([{ repickable: false }, { wholeLot: true }])(
    '피킹이 풀리면 자재를 되돌려 놓으라고 알리고 다시 출고 단추가 없다 %o',
    async (options) => {
      const user = userEvent.setup();
      mount(options);
      await openCancel(user);
      await user.click(screen.getByRole('button', { name: t.reasons.qty }));
      await submit(user);

      await screen.findByText(t.done);
      expect(screen.getByText(t.effects.putBack)).toBeInTheDocument();
      expect(screen.queryByText(t.effects.keepPicked)).toBeNull();
      expect(screen.queryByRole('button', { name: t.repick })).toBeNull();
      expect(screen.queryByRole('button', { name: t.reissue })).toBeNull();
    },
  );
});
