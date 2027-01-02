import type { InboundLot, InboundLotDetail } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useWorkerSession } from '../../patterns/worker-session';
import { InboundReceiptScreen } from './screen';
import { TODAY_CARDS_KEY } from './today-cards';

const t = messages.inboundReceipt;

const store = vi.hoisted(() => new Map<string, string>());
const claims = vi.hoisted(() => ({ plantId: 8301 as number | null }));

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

vi.mock('../../patterns/plant', () => ({
  currentPlantId: () => claims.plantId,
  readPlantId: () => Promise.resolve(null),
  rememberPlant: () => Promise.resolve(),
  forgetPlant: () => Promise.resolve(),
}));

const inboundLot = (id: number, over: Partial<InboundLot> = {}): InboundLot => ({
  inboundLotId: id,
  inboundLotNo: `SYN-IL-20261111-${String(id).padStart(4, '0')}`,
  plantId: 8301,
  supplierId: 8201,
  supplierCode: 'SYN-P-01',
  supplierName: '합성 공급사 가',
  itemId: 8601,
  itemCode: 'SYN-ITEM-01',
  itemName: '합성 품목 가',
  uomCode: 'EA',
  statusCode: 'RECEIVING',
  receivingDate: '2026-11-11',
  inboundReceiptNo: `SYN-IR-${String(id)}`,
  lotCount: 2,
  receivedQty: 2000,
  goodsReceivedQty: 0,
  unallocatedQty: 0,
  iqc: null,
  inspectionRequired: true,
  iqcDefaultSkipApplies: false,
  firstRegisteredAt: '2026-11-11T01:05:00Z',
  receivedClosedAt: null,
  closedAutomatically: false,
  finalizedAt: null,
  reopenable: false,
  reopenReasonCode: null,
  reopenBlockerCode: null,
  openInboundLotNo: null,
  reopened: false,
  finalizable: false,
  erpSendModeCode: 'ON_FINALIZE',
  versionNo: 3,
  openPoQty: 100000,
  poAllocations: [],
  finalizedByName: null,
  autoFinalize: null,
  unallocatedConfirmed: null,
  finalizedAutomatically: false,
  finalizeBlockers: [],
  customsMissing: [],
  lotProgress: { received: 0, inIqc: 0, inDisposition: 0, disposed: 0, returned: 0 },
  ...over,
});

const detailOf = (lot: InboundLot, count = 2): InboundLotDetail => ({
  ...lot,
  lots: Array.from({ length: count }, (_, index) => ({
    lotId: 9001 + index,
    lotNo: `SYN-ITEM-01|1000|261111|SYN-P-01|000${String(index + 1)}`,
    lotQty: 1000,
    package: null,
    supplierLotNo: null,
    lifecycleStatusCode: 'ACTIVE',
    statusCode: 'INSPECTION_PENDING',
    registeredAt: '2026-11-11T01:05:00Z',
    fromSupplierLabel: false,
    goodsReceived: false,
    dispositionStatusCode: null,
  })),
  events: [],
});

interface Sent {
  path: string;
  method: string;
  body: unknown;
  headers: Headers;
  search: URLSearchParams;
}

interface Options {
  closable?: InboundLot[];
  reopenable?: InboundLot[];
  details?: Record<number, InboundLotDetail>;
  reopenFail?: { status: number; body: unknown };
  closeFail?: { status: number; body: unknown };
  closeRefusal?: (id: number) => string | undefined;
  closeHold?: Promise<void>;
  listFail?: boolean;
}

const closeIdsOf = (request: Sent | undefined): number[] =>
  (request?.body as { inboundLots: { inboundLotId: number }[] }).inboundLots.map(
    ({ inboundLotId }) => inboundLotId,
  );

const bulkCloses = (sent: readonly Sent[]): Sent[] =>
  sent.filter((each) => each.path === '/logistics/inbound-lots:close-receipt');

const mount = (options: Options = {}) => {
  const sent: Sent[] = [];
  const record = async (request: Request): Promise<void> => {
    const url = new URL(request.url);
    sent.push({
      path: url.pathname,
      method: request.method,
      headers: request.headers,
      search: url.searchParams,
      body: request.method === 'GET' ? null : await request.clone().json(),
    });
  };
  const path = (request: Request) => new URL(request.url).pathname;
  const closable = options.closable ?? [inboundLot(3)];
  const reopenable = options.reopenable ?? [];

  const fetch = createStubFetch([
    {
      match: (request) => path(request) === '/logistics/inbound-lots',
      respond: async (request) => {
        await record(request);
        if (options.listFail === true) return jsonResponse({ message: '' }, { status: 500 });
        const url = new URL(request.url);
        const items = url.searchParams.get('closable') === 'true' ? closable : reopenable;

        return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
      },
    },
    {
      match: (request) => /^\/logistics\/inbound-lots\/\d+$/u.test(path(request)),
      respond: (request) => {
        const id = Number(/(\d+)$/u.exec(path(request))?.[1]);
        const found =
          options.details?.[id] ??
          detailOf(closable.find((each) => each.inboundLotId === id) ?? inboundLot(id));

        return jsonResponse(found);
      },
    },
    {
      match: (request) => /:unregister-lots$/u.test(path(request)),
      respond: async (request) => {
        await record(request);

        return jsonResponse(inboundLot(3, { lotCount: 1, receivedQty: 1000 }));
      },
    },
    {
      match: (request) => path(request) === '/logistics/inbound-lots:close-receipt',
      respond: async (request) => {
        await record(request);
        await options.closeHold;
        const ids = closeIdsOf(sent.at(-1));

        return jsonResponse({
          results: ids.map((inboundLotId) => {
            const code = options.closeRefusal?.(inboundLotId);

            return code === undefined
              ? { inboundLotId, closed: true, versionNo: 4, iqcRequestId: 7001 }
              : { inboundLotId, closed: false, error: { code, message: '' } };
          }),
        });
      },
    },
    {
      match: (request) => /:close-receipt$/u.test(path(request)),
      respond: async (request) => {
        await record(request);
        const id = Number(/(\d+):close-receipt$/u.exec(path(request))?.[1]);

        return options.closeFail === undefined
          ? jsonResponse({ ...inboundLot(id, { statusCode: 'RECEIVED' }), iqcRequestId: null })
          : jsonResponse(options.closeFail.body, { status: options.closeFail.status });
      },
    },
    {
      match: (request) => /:reopen-receipt$/u.test(path(request)),
      respond: async (request) => {
        await record(request);

        return options.reopenFail === undefined
          ? jsonResponse(inboundLot(5, { statusCode: 'RECEIVING', reopened: true }))
          : jsonResponse(options.reopenFail.body, { status: options.reopenFail.status });
      },
    },
  ]);

  const SignedIn = ({ children }: { children: ReactNode }) => {
    const { worker, signIn } = useWorkerSession();

    useEffect(() => {
      if (worker === null) signIn({ workerNo: '900028', workerName: '합성 작업자' });
    }, [signIn, worker]);

    return worker === null ? null : children;
  };

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <InboundReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch },
  );

  return { sent };
};

const done = (id: number, over: Partial<InboundLot> = {}): InboundLot =>
  inboundLot(id, {
    statusCode: 'RECEIVED',
    reopenable: true,
    reopenReasonCode: 'NO_IQC_RESULT',
    receivedClosedAt: '2026-11-10T17:00:00Z',
    iqc: {
      requestId: 61,
      requestNo: `SYN-IQC-${String(id)}`,
      statusCode: 'REQUESTED',
      overallJudgmentCode: null,
    },
    ...over,
  });

beforeEach(() => {
  store.clear();
  claims.plantId = 8301;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const ITEM = ['SYN-ITEM-01', '합성 품목 가'] as const;
const REOPEN = t.reopen.label(...ITEM);

const scannedOnThisDevice = (ids: number[], businessDate = '2026-12-10'): void => {
  store.set(
    TODAY_CARDS_KEY,
    JSON.stringify({
      businessDate,
      lots: ids.map((id) => ({ inboundLotId: id, inboundLotNo: `IL-${String(id)}` })),
    }),
  );
};

const pathsOf = (sent: readonly Sent[], suffix: string): string[] =>
  sent.filter((each) => each.path.endsWith(suffix)).map((each) => each.path);

const here = () => screen.findByRole('region', { name: t.tally.here });
const elsewhere = () => screen.findByRole('region', { name: t.tally.elsewhere });

const openDone = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: new RegExp(`^${t.tally.done}`) }));
};

describe('다른 기기에서 입하 중인 품목', () => {
  it('이 기기 공장의 입하 중 목록을 불러 이 기기와 다른 기기로 나눈다', async () => {
    scannedOnThisDevice([3]);
    const { sent } = mount({ closable: [inboundLot(3), inboundLot(4), inboundLot(5)] });

    expect(within(await here()).getByRole('heading')).toHaveTextContent(t.tally.total(1, 2));
    expect(within(await elsewhere()).getByRole('heading')).toHaveTextContent(t.tally.total(2, 4));
    expect(sent.find((each) => each.search.get('closable') === 'true')?.search.get('plantId')).toBe(
      '8301',
    );
  });

  it('[전체 마감]은 이 기기에서 스캔한 품목만 마감하고, 빠지는 품목 수를 미리 알린다', async () => {
    const user = userEvent.setup();
    scannedOnThisDevice([3, 4]);
    const { sent } = mount({ closable: [inboundLot(3), inboundLot(4), inboundLot(5)] });

    await user.click(await screen.findByRole('button', { name: t.close.all(2, 4) }));
    const dialog = await screen.findByRole('dialog', { name: t.closeDialog.summaryAll(2, 4) });
    expect(dialog).toHaveTextContent(t.closeDialog.others(1));
    await user.click(within(dialog).getByRole('button', { name: t.closeDialog.confirm }));

    expect(await screen.findByText(t.closeDialog.toastAll(2))).toBeInTheDocument();
    expect(bulkCloses(sent).map(closeIdsOf)).toEqual([[4, 3]]);
    expect(bulkCloses(sent)[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(bulkCloses(sent)[0]?.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('전체 마감 중 실패한 품목만 사유와 함께 남기고, 다시 시도는 그 품목만 보낸다', async () => {
    const user = userEvent.setup();
    const lots = [3, 4, 5, 6].map((id) => inboundLot(id, { itemCode: `SYN-ITEM-${String(id)}` }));
    const details: Record<number, InboundLotDetail> = {};
    let failing = true;
    scannedOnThisDevice([3, 4, 5, 6]);
    const { sent } = mount({
      closable: lots,
      details,
      closeRefusal: (id) => {
        if (!failing) return undefined;
        if (id === 4) return 'NOT_FOUND';
        if (id !== 5) return undefined;
        details[5] = detailOf(inboundLot(5, { itemCode: 'SYN-ITEM-5', statusCode: 'RECEIVED' }));

        return 'VERSION_CONFLICT';
      },
    });

    await user.click(await screen.findByRole('button', { name: t.close.all(4, 8) }));
    await user.click(await screen.findByRole('button', { name: t.closeDialog.confirm }));

    const result = await screen.findByRole('dialog', { name: t.closeAll.closed(2) });
    const rows = within(result).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining(`SYN-ITEM-5합성 품목 가${t.closeAll.reasons.closed}`),
      expect.stringContaining(`SYN-ITEM-4합성 품목 가${t.closeAll.reasons.failed}`),
    ]);
    expect(bulkCloses(sent)).toHaveLength(1);

    failing = false;
    await user.click(within(result).getByRole('button', { name: t.closeAll.retry }));

    expect(await screen.findByText(t.closeDialog.toastAll(3))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bulkCloses(sent).slice(1).map(closeIdsOf)).toEqual([[4]]);
  });

  it('전체 마감 중에는 마감하는 품목 수를 보이고 뒤로 가기로 닫히지 않는다', async () => {
    const user = userEvent.setup();
    let release: (() => void) | null = null;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    scannedOnThisDevice([3, 4]);
    mount({
      closable: [inboundLot(3, { itemCode: 'SYN-ITEM-3' }), inboundLot(4)],
      closeHold: held,
    });

    await user.click(await screen.findByRole('button', { name: t.close.all(2, 4) }));
    await user.click(await screen.findByRole('button', { name: t.closeDialog.confirm }));

    const progress = await screen.findByRole('dialog', { name: t.closeAll.progress });
    expect(progress).toHaveTextContent('2 품목');
    act(() => {
      runBackStep();
    });
    expect(screen.getByRole('dialog', { name: t.closeAll.progress })).toBeInTheDocument();

    release!();
    expect(await screen.findByText(t.closeDialog.toastAll(2))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('입하 마감 목록을 펼치면 필터로 품목을 찾고, 접으면 필터가 사라진다', async () => {
    const user = userEvent.setup();
    const filter = messages.common.itemFilter;
    mount({
      closable: [],
      reopenable: [
        done(5, { itemCode: 'SYN-ITEM-5' }),
        done(6, { itemCode: 'SYN-ITEM-6', itemName: '합성 품목 나' }),
      ],
    });

    await screen.findByRole('button', { name: /입하 마감/u });
    expect(screen.queryByRole('button', { name: filter.toggle })).toBeNull();
    await openDone(user);
    await user.click(screen.getByRole('button', { name: filter.toggle }));
    const search = screen.getByRole('searchbox', { name: filter.label });

    await user.type(search, 'item-6');
    await waitFor(() => expect(screen.queryByText('SYN-ITEM-5')).toBeNull());
    expect(screen.getByText('SYN-ITEM-6')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, '없는 품목');
    expect(await screen.findByText(filter.noMatch)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /입하 마감/u }));
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('다른 기기의 품목도 열어서 마감한다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ closable: [inboundLot(3)] });

    await user.click(
      within(await elsewhere()).getByRole('button', { name: t.tally.open(...ITEM) }),
    );
    await user.click(
      await screen.findByRole('button', { name: `${t.close.one} ${t.lots.count(2)}` }),
    );
    await user.click(await screen.findByRole('button', { name: t.closeDialog.confirm }));

    await waitFor(() => expect(pathsOf(sent, ':close-receipt')).toHaveLength(1));
    const close = sent.find((each) => each.path.endsWith(':close-receipt'));
    expect(close?.body).toMatchObject({ versionNo: 3 });
    expect(close?.headers.get('X-Worker-No')).toBe('900028');
    expect(close?.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('다른 기기의 LOT 은 확인한 뒤에만 해제하고, 마지막 LOT 이면 입하가 취소된다고 알린다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      details: { 3: detailOf(inboundLot(3, { lotCount: 1, receivedQty: 1000 }), 1) },
    });

    await user.click(
      within(await elsewhere()).getByRole('button', { name: t.tally.open(...ITEM) }),
    );
    await user.click(await screen.findByRole('checkbox', { name: t.lots.checkAll }));
    await user.click(
      screen.getByRole('button', { name: `${t.lots.unregister} ${t.lots.count(1)}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.unregisterDialog.title(1) });
    expect(dialog).toHaveTextContent(t.unregisterDialog.last);
    expect(pathsOf(sent, ':unregister-lots')).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: t.unregisterDialog.proceed }));
    await waitFor(() =>
      expect(sent.find((each) => each.path.endsWith(':unregister-lots'))?.body).toEqual({
        lotIds: [9001],
        versionNo: 3,
      }),
    );
  });

  it('다른 기기에서 먼저 바꾼 품목을 마감하면 알리고 목록을 다시 불러온다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      closeFail: {
        status: 409,
        body: { errors: [{ scope: 'screen', code: 'VERSION_CONFLICT', message: '버전 충돌' }] },
      },
    });

    await user.click(
      within(await elsewhere()).getByRole('button', { name: t.tally.open(...ITEM) }),
    );
    await user.click(
      await screen.findByRole('button', { name: `${t.close.one} ${t.lots.count(2)}` }),
    );
    const listed = sent.filter((each) => each.search.get('closable') === 'true').length;
    await user.click(await screen.findByRole('button', { name: t.closeDialog.confirm }));

    expect(await screen.findByText(t.failures.conflict)).toBeInTheDocument();
    await waitFor(() =>
      expect(sent.filter((each) => each.search.get('closable') === 'true').length).toBeGreaterThan(
        listed,
      ),
    );
  });

  it('목록을 못 불러오면 비어 있다고 말하지 않고 다시 불러오게 한다', async () => {
    mount({ listFail: true });

    expect(await screen.findByRole('button', { name: t.tally.retry })).toBeInTheDocument();
    expect(screen.queryByText(t.tally.empty)).toBeNull();
  });

  it('기기의 공장을 모르면 목록을 부르지 않고 알린다', async () => {
    claims.plantId = null;
    const { sent } = mount();

    expect(await screen.findByText(t.noPlant)).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });
});

describe('마감 취소', () => {
  it('확인한 뒤 마감을 취소한다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ closable: [], reopenable: [done(5)] });

    await openDone(user);
    await user.click(await screen.findByRole('button', { name: REOPEN }));
    const dialog = await screen.findByRole('dialog', { name: t.reopenDialog.title });
    expect(dialog).toHaveTextContent(t.reopenDialog.effect.NO_IQC_RESULT);
    expect(pathsOf(sent, ':reopen-receipt')).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: t.reopenDialog.proceed }));

    expect(await screen.findByText(t.reopenDialog.done(...ITEM))).toBeInTheDocument();
    expect(sent.find((each) => each.path.endsWith(':reopen-receipt'))?.body).toEqual({
      versionNo: 3,
    });
  });

  it('같은 품목이 입하 중이면 막고, 그 입하를 바로 열 수 있다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      closable: [inboundLot(3)],
      reopenable: [
        done(2, {
          reopenable: false,
          reopenReasonCode: null,
          reopenBlockerCode: 'OPEN_RECEIPT_EXISTS',
          openInboundLotNo: 'SYN-IL-20261111-0003',
        }),
      ],
    });

    await openDone(user);
    await user.click(await screen.findByRole('button', { name: REOPEN }));
    const dialog = await screen.findByRole('dialog', { name: t.blockedDialog.title });
    expect(dialog).toHaveTextContent(t.blockedDialog.openReceipt);
    await user.click(within(dialog).getByRole('button', { name: t.blockedDialog.openReceiving }));

    expect(await screen.findByRole('dialog', { name: t.lots.title })).toBeInTheDocument();
    expect(pathsOf(sent, ':reopen-receipt')).toEqual([]);
  });

  it('막는 입하가 지금 목록에 없으면 여는 단추 없이 닫기만 둔다', async () => {
    const user = userEvent.setup();
    mount({
      closable: [],
      reopenable: [
        done(2, {
          reopenable: false,
          reopenReasonCode: null,
          reopenBlockerCode: 'OPEN_RECEIPT_EXISTS',
          openInboundLotNo: 'SYN-IL-20261111-0009',
        }),
      ],
    });

    await openDone(user);
    await user.click(await screen.findByRole('button', { name: REOPEN }));
    const dialog = await screen.findByRole('dialog', { name: t.blockedDialog.title });

    expect(
      within(dialog).queryByRole('button', { name: t.blockedDialog.openReceiving }),
    ).toBeNull();
    expect(within(dialog).getAllByRole('button', { name: t.blockedDialog.close })).toHaveLength(1);
  });

  it('누르는 사이 IQC 결과가 기록되면 막힌 이유를 보인다', async () => {
    const user = userEvent.setup();
    mount({
      closable: [],
      reopenable: [done(5)],
      reopenFail: {
        status: 409,
        body: {
          errors: [{ scope: 'screen', code: 'IQC_RECORDED', message: 'IQC 결과가 있습니다.' }],
        },
      },
    });

    await openDone(user);
    await user.click(await screen.findByRole('button', { name: REOPEN }));
    await user.click(await screen.findByRole('button', { name: t.reopenDialog.proceed }));

    expect(await screen.findByRole('dialog', { name: t.blockedDialog.title })).toHaveTextContent(
      t.blockedDialog.codes.IQC_RECORDED ?? '',
    );
  });
});

describe('연결이 끊겼을 때', () => {
  it('마감, 해제, 마감 취소를 막는다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const user = userEvent.setup();
    scannedOnThisDevice([3]);
    mount({ closable: [inboundLot(3)], reopenable: [done(5, { supplierId: 8202 })] });

    expect(await screen.findByRole('button', { name: t.close.all(1, 2) })).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: t.tally.open(...ITEM) }));
    expect(await screen.findByRole('button', { name: t.lots.unregister })).toBeDisabled();
    for (const each of screen.getAllByRole('checkbox')) {
      expect(each).toBeDisabled();
    }
    expect(
      screen.getByRole('button', { name: `${t.close.one} ${t.lots.count(2)}` }),
    ).toBeDisabled();
    act(() => {
      runBackStep();
    });

    await openDone(user);
    expect(await screen.findByRole('button', { name: REOPEN })).toBeDisabled();
    expect(screen.getByText(t.reopen.blockedOffline)).toBeInTheDocument();
  });
});
