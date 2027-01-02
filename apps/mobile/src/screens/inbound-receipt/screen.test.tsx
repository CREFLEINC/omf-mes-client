import type {
  InboundLotDetail,
  InboundLotMaterialLot,
  InboundLotReceive,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { signal } from '../../patterns/scan-feedback';
import { useWorkerSession } from '../../patterns/worker-session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { TODAY_CARDS_KEY } from './today-cards';
import { InboundReceiptScreen } from './screen';

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const t = messages.inboundReceipt;
const WORKER = '900028';

const label = (item: string, supplier: string, serial: number): string =>
  `${item}|1000|261111|${supplier}|${String(serial).padStart(4, '0')}`;

const A = (serial: number) => label('SYN-CAP', 'SYN01', serial);
const B = (serial: number) => label('SYN-RES', 'SYN02', serial);

interface Sent {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
}

interface ServerOptions {
  voided?: string[];
  autoClose?: string;
  supplierLotLocked?: boolean;
  notMaterial?: string[];
  inspectionRequired?: boolean;
  iqcDefaultSkipApplies?: boolean;
  packageUomName?: string;
  receivedElsewhere?: Record<string, { inboundLotNo: string; statusCode: string }>;
  openPoQty?: number;
  fullyReceived?: Record<string, string>;
}

const createServer = (options: ServerOptions = {}) => {
  const sent: Sent[] = [];
  const lots = new Map<number, InboundLotDetail>();
  const registered = new Set<string>();
  let offline = false;
  let nextLot = 6000;
  let nextMaterial = 9000;

  const detailOf = (id: number) => lots.get(id);
  const pairOf = (lotNo: string) => {
    const [item = '', , , supplier = ''] = lotNo.split('|');

    return { item, supplier };
  };

  const record = async (request: Request): Promise<Sent> => {
    const entry: Sent = {
      method: request.method,
      path: new URL(request.url).pathname,
      headers: request.headers,
      body: request.method === 'GET' ? null : await request.clone().json(),
    };
    sent.push(entry);

    return entry;
  };

  const lock = (message: string) =>
    jsonResponse({ errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] }, { status: 409 });

  const rejectReceive = (lotNo: string, reasonCode: string, message: string) =>
    jsonResponse(
      {
        errors: [{ scope: 'field', field: 'lots.0', code: 'STATE_LOCKED', message }],
        rejectedLots: [{ index: 0, lotId: 8800, lotNo, reasonCode }],
      },
      { status: 409 },
    );

  const routes = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/logistics/inbound-lots:receive',
      respond: async (request) => {
        const entry = await record(request);
        const body = entry.body as InboundLotReceive;
        const first = body.lots[0];
        const lotNo = first !== undefined && 'lotNo' in first ? first.lotNo : '';

        if (options.voided?.includes(lotNo) === true) {
          return rejectReceive(lotNo, 'VOIDED', '폐기된 LOT 입니다.');
        }
        const elsewhere = options.receivedElsewhere?.[lotNo];
        if (elsewhere !== undefined) {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'lots.0',
                  code: 'STATE_LOCKED',
                  message: '이미 입하된 LOT 입니다.',
                },
              ],
              rejectedLots: [
                {
                  index: 0,
                  lotId: 8801,
                  lotNo,
                  reasonCode: 'ALREADY_RECEIVED',
                  inboundLotNo: elsewhere.inboundLotNo,
                  inboundLotStatusCode: elsewhere.statusCode,
                },
              ],
            },
            { status: 409 },
          );
        }
        const fullOrder = options.fullyReceived?.[lotNo];
        if (fullOrder !== undefined) {
          return jsonResponse(
            {
              errors: [
                { scope: 'field', field: 'lots.0', code: 'STATE_LOCKED', message: '다 입하됨' },
              ],
              rejectedLots: [
                {
                  index: 0,
                  lotId: 8802,
                  lotNo,
                  reasonCode: 'PURCHASE_ORDER_FULLY_RECEIVED',
                  inboundLotNo: null,
                  inboundLotStatusCode: null,
                  purchaseOrderNo: fullOrder,
                },
              ],
            },
            { status: 409 },
          );
        }
        if (lotNo.split('|').length !== 5) {
          return new Response(
            JSON.stringify({
              errors: [
                {
                  scope: 'field',
                  field: 'lots.0.lotNo',
                  code: 'INVALID',
                  message: '서버 형식 오류 문구',
                },
              ],
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (options.notMaterial?.includes(lotNo) === true) {
          return rejectReceive(lotNo, 'NOT_MATERIAL_LOT', '자재 관리 LOT 이 아닙니다.');
        }
        if (registered.has(lotNo)) {
          return rejectReceive(lotNo, 'ALREADY_RECEIVED', '이미 입하된 LOT 입니다.');
        }

        const { item, supplier } = pairOf(lotNo);
        let autoClosed: string | null = null;
        let open = [...lots.values()].find(
          (each) =>
            each.statusCode === 'RECEIVING' &&
            each.itemCode === item &&
            each.supplierCode === supplier,
        );

        if (open !== undefined && open.inboundLotNo === options.autoClose) {
          open.statusCode = 'RECEIVED';
          autoClosed = open.inboundLotNo;
          open = undefined;
        }

        const created = open === undefined;

        if (open === undefined) {
          nextLot += 1;
          open = {
            inboundLotId: nextLot,
            inboundLotNo: `SYN-IL-${String(nextLot)}`,
            plantId: 1,
            supplierId: supplier === 'SYN01' ? 1 : 2,
            supplierCode: supplier,
            supplierName: `합성 공급사 ${supplier}`,
            itemId: 1,
            itemCode: item,
            itemName: '합성 자재',
            uomCode: 'EA',
            statusCode: 'RECEIVING',
            receivingDate: '2026-11-11',
            inboundReceiptNo: `SYN-IR-${String(nextLot)}`,
            lotCount: 0,
            receivedQty: 0,
            goodsReceivedQty: 0,
            unallocatedQty: 0,
            iqc: null,
            inspectionRequired: options.inspectionRequired ?? true,
            iqcDefaultSkipApplies: options.iqcDefaultSkipApplies ?? false,
            firstRegisteredAt: '2026-11-11T01:00:00Z',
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
            versionNo: 1,
            openPoQty: options.openPoQty ?? 100000,
            poAllocations: [],
            finalizedByName: null,
            autoFinalize: null,
            unallocatedConfirmed: null,
            finalizedAutomatically: false,
            finalizeBlockers: [],
            customsMissing: [],
            lotProgress: { received: 0, inIqc: 0, inDisposition: 0, disposed: 0, returned: 0 },
            lots: [],
            events: [],
          };
          lots.set(open.inboundLotId, open);
        }

        nextMaterial += 1;
        const material: InboundLotMaterialLot = {
          lotId: nextMaterial,
          lotNo,
          lotQty: 1000,
          package: {
            uomId: 2,
            uomCode: 'BAG',
            uomName: options.packageUomName ?? '봉지',
            count: 10,
            qtyPerPackage: 100,
          },
          supplierLotNo: null,
          lifecycleStatusCode: 'ACTIVE',
          statusCode: 'INSPECTION_PENDING',
          registeredAt: '2026-11-11T01:05:00Z',
          fromSupplierLabel: false,
          goodsReceived: false,
          dispositionStatusCode: null,
        };
        open.lots.push(material);
        open.lotCount = open.lots.length;
        open.receivedQty += 1000;
        open.versionNo += 1;
        registered.add(lotNo);

        return jsonResponse(
          {
            inboundLots: [
              {
                inboundLotId: open.inboundLotId,
                inboundLotNo: open.inboundLotNo,
                created,
                autoClosedInboundLotNo: autoClosed,
                iqcDefaultSkipApplies: open.iqcDefaultSkipApplies,
                inboundReceiptNo: open.inboundReceiptNo ?? '',
                receivedQty: open.receivedQty,
                lotCount: open.lotCount,
                openPoQty: open.openPoQty,
                lots: [
                  {
                    lotId: material.lotId,
                    lotNo,
                    lotQty: 1000,
                    statusCode: 'INSPECTION_PENDING',
                    fromSupplierLabel: false,
                  },
                ],
              },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /^\/logistics\/inbound-lots\/\d+$/u.test(new URL(request.url).pathname),
      respond: (request) => {
        const id = Number(/(\d+)$/u.exec(new URL(request.url).pathname)?.[1]);
        const found = detailOf(id);

        return found === undefined
          ? jsonResponse({ message: '없음' }, { status: 404 })
          : jsonResponse(structuredClone(found));
      },
    },
    {
      match: (request) => /:unregister-lots$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        const entry = await record(request);
        const id = Number(/inbound-lots\/(\d+):/u.exec(entry.path)?.[1]);
        const found = detailOf(id);
        const { lotIds } = entry.body as { lotIds: number[] };

        if (found === undefined) return jsonResponse({}, { status: 404 });
        for (const lotId of lotIds) {
          const lot = found.lots.find((each) => each.lotId === lotId);
          if (lot !== undefined) registered.delete(lot.lotNo);
        }
        found.lots = found.lots.filter((each) => !lotIds.includes(each.lotId));
        found.lotCount = found.lots.length;
        found.receivedQty = found.lots.length * 1000;
        if (found.lots.length === 0) found.statusCode = 'VOIDED';
        found.versionNo += 1;

        return jsonResponse(structuredClone(found));
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/logistics/inbound-lots:close-receipt',
      respond: async (request) => {
        const entry = await record(request);
        const { inboundLots } = entry.body as { inboundLots: { inboundLotId: number }[] };

        return jsonResponse({
          results: inboundLots.map(({ inboundLotId }) => {
            const found = detailOf(inboundLotId);

            if (found === undefined) {
              return { inboundLotId, closed: false, error: { code: 'NOT_FOUND', message: '' } };
            }
            found.statusCode = 'RECEIVED';
            found.versionNo += 1;

            return { inboundLotId, closed: true, versionNo: found.versionNo, iqcRequestId: 7001 };
          }),
        });
      },
    },
    {
      match: (request) => /:close-receipt$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        const entry = await record(request);
        const id = Number(/inbound-lots\/(\d+):/u.exec(entry.path)?.[1]);
        const found = detailOf(id);

        if (found === undefined) return jsonResponse({}, { status: 404 });
        found.statusCode = 'RECEIVED';
        found.iqc = {
          requestId: 7001,
          requestNo: 'SYN-IQC-0001',
          statusCode: 'REQUESTED',
          overallJudgmentCode: null,
        };
        found.versionNo += 1;

        return jsonResponse({ ...structuredClone(found), iqcRequestId: 7001 });
      },
    },
    {
      match: (request) => /\/lots\/supplier-lot-no$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        const entry = await record(request);

        if (options.supplierLotLocked === true) return lock('입하 LOT 이 마감됐습니다');

        const id = Number(/inbound-lots\/(\d+)\//u.exec(entry.path)?.[1]);
        const found = detailOf(id);
        const { lotIds, supplierLotNo } = entry.body as {
          lotIds: number[];
          supplierLotNo: string | null;
        };

        for (const lot of found?.lots ?? []) {
          if (lotIds.includes(lot.lotId)) lot.supplierLotNo = supplierLotNo;
        }

        return jsonResponse({ lots: [] });
      },
    },
  ]);

  const fetch = async (request: Request): Promise<Response> => {
    if (offline) throw new TypeError('Failed to fetch');

    return routes(request);
  };

  return {
    fetch,
    sent,
    lots,
    setOffline: (value: boolean) => {
      offline = value;
    },
  };
};

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) signIn({ workerNo: WORKER, workerName: '합성 작업자' });
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (server: ReturnType<typeof createServer>) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <InboundReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: server.fetch },
  );

const scanDone = async (code: string): Promise<void> => {
  await scan(code);
  await waitFor(() =>
    expect(
      within(lastScan()).queryByRole('button', { name: t.last.undoLabel(code) }) ??
        within(lastScan()).queryByText(code),
    ).toBeInTheDocument(),
  );
};

const scan = async (code: string): Promise<void> => {
  const field = (await screen.findByLabelText(t.scan.label)) as HTMLInputElement;

  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const receives = (sent: readonly Sent[]) =>
  sent.filter((entry) => entry.path === '/logistics/inbound-lots:receive');

const ITEM = '합성 자재';

const lastScan = (): HTMLElement => screen.getByRole('group', { name: t.scan.results });

const tally = (): HTMLElement => screen.getByRole('region', { name: t.tally.label });
const doneToggle = (): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(`^${t.tally.done}`) });

const rowOf = (itemCode: string): HTMLElement =>
  screen.getByRole('button', { name: t.tally.open(itemCode, ITEM) }).closest('tr') as HTMLElement;

const tallyCodes = (): string[] =>
  [...tally().querySelectorAll('tbody tr:not(.receive-tally__group)')].map(
    (tr) =>
      `${tr.querySelector('.receive-tally__no')?.textContent ?? ''} ${
        tr.querySelector('.receive-tally__code')?.firstChild?.textContent ?? ''
      }`,
  );

const openItem = async (user: ReturnType<typeof userEvent.setup>, itemCode: string) => {
  await user.click(await screen.findByRole('button', { name: t.tally.open(itemCode, ITEM) }));

  return screen.findByRole('region', { name: t.lots.label });
};

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(signal).mockClear();
});

describe('M-01-01 입하 등록 — 화면에 없는 것', () => {
  it('입하 LOT · P/O 선택, 「LOT 번호 없음」 대체 사유, 직접 입력 단추가 없다 — 스캔 칸 하나', async () => {
    mount(createServer());

    expect(await screen.findByLabelText(t.scan.label)).toBeInTheDocument();
    expect(screen.queryByText(/P\/O/u)).toBeNull();
    expect(screen.queryByText(/LOT 번호 없음/u)).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: /직접 입력|입력한 번호/u })).toBeNull();
    expect(screen.getByText(t.tally.empty)).toBeInTheDocument();
  });

  it('화면 코드 · 입하 LOT 번호를 적지 않는다', async () => {
    mount(createServer());

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });

    expect(document.body.textContent).not.toMatch(/[MPW]-0\d-\d\d/u);
    expect(document.body.textContent).not.toMatch(/SYN-IL-/u);
  });
});

describe('US2-1 스캔마다 바로 등록', () => {
  it('US2-1 스캔마다 `:receive` 1건(원소 하나 · 멱등 키 하나 · 사번) — 방금 찍은 칸과 이번 입하 개수', async () => {
    const server = createServer();
    mount(server);

    await scan(A(1));
    await waitFor(() => expect(lastScan()).toHaveTextContent(ITEM));
    await scan(A(2));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 2)));

    const sent = receives(server.sent);
    expect(sent).toHaveLength(2);
    expect((sent[0]?.body as InboundLotReceive).lots).toEqual([{ lotNo: A(1) }]);
    expect(sent[0]?.headers.get('X-Worker-No')).toBe(WORKER);
    expect(sent[0]?.headers.get('Idempotency-Key')).not.toBe(
      sent[1]?.headers.get('Idempotency-Key'),
    );

    const last = within(lastScan());
    expect(last.getByText(t.last.ok)).toBeInTheDocument();
    expect(last.getByText('SYN-CAP')).toBeInTheDocument();
    expect(last.getByText('1,000')).toBeInTheDocument();
    expect(last.getByText('합성 공급사 SYN01')).toBeInTheDocument();
    expect(last.queryByText(A(2))).toBeNull();
    expect(last.getByRole('button', { name: t.last.undoLabel(A(2)) })).toBeEnabled();

    const row = rowOf('SYN-CAP');
    expect(row).toHaveAttribute('data-current', 'true');
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(row).toHaveTextContent('2,000EA');
    expect(signals()).toEqual(['confirm', 'confirm']);
  });

  it('앞 스캔을 등록하는 동안 이어서 스캔한 라벨도 빠지지 않고 차례로 등록된다', async () => {
    const server = createServer();
    const gates: (() => void)[] = [];
    const heldFetch = async (request: Request): Promise<Response> => {
      const response = await server.fetch(request);

      if (new URL(request.url).pathname === '/logistics/inbound-lots:receive') {
        await new Promise<void>((resolve) => {
          gates.push(resolve);
        });
      }

      return response;
    };
    mount({ ...server, fetch: heldFetch });
    const settle = () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 250);
      });

    await scan(A(1));
    await waitFor(() => expect(gates).toHaveLength(1));
    await scan(A(2));
    await settle();
    await scan(A(3));
    await settle();
    expect(gates).toHaveLength(1);

    gates[0]?.();
    await waitFor(() => expect(gates).toHaveLength(2));
    gates[1]?.();
    await waitFor(() => expect(gates).toHaveLength(3));
    gates[2]?.();

    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 3)));
    expect(receives(server.sent).map((entry) => (entry.body as InboundLotReceive).lots)).toEqual([
      [{ lotNo: A(1) }],
      [{ lotNo: A(2) }],
      [{ lotNo: A(3) }],
    ]);
  });

  it('US2-4 공급사·품목이 섞이면 공급사 묶음 아래 줄이 늘고, 줄은 처음 찍은 차례에 행 번호로 선다 — 다른 품목은 경고음', async () => {
    mount(createServer());

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });
    await scan(B(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-RES', ITEM) });

    await scan(A(2));
    await waitFor(() => expect(rowOf('SYN-CAP')).toHaveAttribute('data-current', 'true'));

    expect(tallyCodes()).toEqual(['1 SYN-CAP', '2 SYN-RES']);
    expect(
      within(tally())
        .getAllByRole('columnheader')
        .filter((th) => th.getAttribute('scope') === 'colgroup')
        .map((th) => th.textContent),
    ).toEqual(['합성 공급사 SYN01', '합성 공급사 SYN02']);
    expect(tally()).toHaveTextContent(t.tally.total(2, 3));
    expect(signals()).toEqual(['confirm', 'warn', 'warn']);
  });

  it('스캔 전에는 안내를, 취소한 뒤에는 취소 결과를 같은 자리에 하나만 보인다', async () => {
    const user = userEvent.setup();
    mount(createServer());

    expect(lastScan()).toHaveTextContent(t.scan.prompt);

    await scan(A(1));
    await user.click(await screen.findByRole('button', { name: t.last.undoLabel(A(1)) }));

    await waitFor(() => expect(lastScan()).toHaveTextContent(t.unregistered.done('SYN-CAP', ITEM)));
    expect(lastScan().querySelectorAll('.work-card')).toHaveLength(1);
    expect(lastScan()).not.toHaveTextContent(t.scan.prompt);
  });

  it('이 기기에서 스캔한 품목과 박스를 센다', async () => {
    mount(createServer());

    await scan(A(1));

    const here = await screen.findByRole('region', { name: t.tally.here });
    expect(within(here).getByRole('heading', { level: 2 })).toHaveTextContent(
      `${t.tally.here} ${t.tally.total(1, 1)}`,
    );
  });

  it('스캔 칸 아래에 탭을 두지 않고, 마감한 품목이 없으면 입하 마감 줄도 없다', async () => {
    mount(createServer());

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });

    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(`^${t.tally.done}`) })).toBeNull();
  });

  it('오늘 찍은 표는 화면을 다시 열어도 같은 차례로 남고, 서버에 다시 보내지 않는다', async () => {
    const server = createServer();
    const first = mount(server);

    await scanDone(A(1));
    await scanDone(B(1));
    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-RES', '2 SYN-CAP']));
    first.unmount();

    mount(server);

    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-RES', '2 SYN-CAP']));
    expect(tally()).toHaveTextContent(t.tally.total(2, 2));
    expect(receives(server.sent)).toHaveLength(2);
  });

  it('먼저 찍은 품목을 다시 스캔하면 그 품목이 목록 맨 위로 온다', async () => {
    mount(createServer());

    await scanDone(A(1));
    await scanDone(B(1));
    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-RES', '2 SYN-CAP']));

    await scanDone(A(2));
    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-CAP', '2 SYN-RES']));
    expect(rowOf('SYN-CAP')).toHaveAttribute('data-current', 'true');
  });

  it('다른 날 남긴 표는 버린다', async () => {
    localStorage.setItem(
      `CapacitorStorage.${TODAY_CARDS_KEY}`,
      JSON.stringify({
        businessDate: '2000-01-01',
        lots: [{ inboundLotId: 1, inboundLotNo: 'SYN-IL-OLD' }],
      }),
    );
    const server = createServer();
    mount(server);

    expect(await screen.findByText(t.tally.empty)).toBeInTheDocument();
    expect(
      server.sent.filter((entry) => entry.path.startsWith('/logistics/inbound-lots/')),
    ).toEqual([]);
  });

  it('US2-5 폐기 라벨은 빨간 거부 — 까닭은 서버 reasonCode 로 가른다(G1)', async () => {
    mount(createServer({ voided: [A(9)] }));

    await scan(A(9));

    const last = within(await screen.findByRole('region', { name: t.last.rejected }));
    expect(last.getByText(t.reject.voided)).toBeInTheDocument();
    expect(last.getByText(A(9))).toBeInTheDocument();
    expect(signals()).toEqual(['reject']);
  });

  it('입하 표에 이미 있는 라벨은 서버에 보내지 않고 노란 줄로 알린다', async () => {
    const server = createServer();
    mount(server);

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });
    await scan(A(1));

    const last = await screen.findByRole('region', { name: t.last.duplicate });
    expect(within(last).getByText('SYN-CAP')).toBeInTheDocument();
    expect(last).toHaveTextContent(ITEM);
    expect(last).not.toHaveTextContent(A(1));
    expect(rowOf('SYN-CAP')).toHaveAttribute('data-duplicate', 'true');
    expect(rowOf('SYN-CAP')).toHaveAttribute('data-current', 'false');
    expect(receives(server.sent)).toHaveLength(1);
    expect(signals()).toEqual(['confirm', 'warn']);
  });

  it('방금 찍은 칸은 늘 하나 — 앞선 거부는 쌓이지 않고 덮인다', async () => {
    mount(createServer({ voided: [A(8), A(9)] }));

    await scan(A(8));
    await screen.findByText(A(8));
    await scan(A(9));
    await screen.findByText(A(9));
    await scan(A(1));
    await screen.findByRole('region', { name: t.last.ok });

    expect(lastScan().querySelectorAll('.work-card')).toHaveLength(1);
    expect(screen.queryByText(t.reject.voided)).toBeNull();
  });

  it('G1 자재 관리 LOT 이 아닌 라벨도 까닭별 문구로 거부한다', async () => {
    mount(createServer({ notMaterial: [B(5)] }));

    await scan(B(5));

    expect(await screen.findByText(t.reject.notMaterialLot)).toBeInTheDocument();
  });

  it('형식이 다른 바코드도 서버 문구 대신 박스 라벨이 아니라고 알린다', async () => {
    mount(createServer());

    await scan('WRONG-LABEL-123');

    expect(await screen.findByText(t.reject.notMaterialLot)).toBeInTheDocument();
    expect(screen.queryByText('서버 형식 오류 문구')).toBeNull();
  });

  it('G1 이미 입하된 라벨 — 서버가 상태를 주면 이 화면에 없어도 「입하가 끝난 라벨」', async () => {
    mount(
      createServer({
        receivedElsewhere: { [B(7)]: { inboundLotNo: 'SYN-IL-5000', statusCode: 'RECEIVED' } },
      }),
    );

    await scan(B(7));

    expect(await screen.findByText(t.reject.alreadyReceived)).toBeInTheDocument();
    expect(screen.getByText(t.reject.alreadyReceivedIn(false))).toBeInTheDocument();
  });

  it('날짜가 바뀌어 자동 마감된 입하가 있으면 방금 찍은 칸에 적고, 마감된 줄은 입하 마감을 펼치면 보인다', async () => {
    const user = userEvent.setup();
    mount(createServer({ autoClose: 'SYN-IL-6001' }));

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });
    await scan(A(2));

    expect(await screen.findByText(t.last.autoClosed)).toBeInTheDocument();
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 1)));
    expect(tallyCodes()).toEqual(['1 SYN-CAP']);

    await user.click(doneToggle());
    expect(tallyCodes()).toEqual(['1 SYN-CAP', '1 SYN-CAP']);
    expect(
      within(tally()).getByRole('columnheader', { name: t.reopen.column }),
    ).toBeInTheDocument();
  });
});

describe('omf-all-around#494 발주 초과 · 다 받은 발주 라벨', () => {
  it('다 입하된 발주의 라벨은 거부하고 그 발주번호를 알린다', async () => {
    mount(createServer({ fullyReceived: { [A(9)]: 'SYN-PO-0147' } }));

    await scan(A(9));

    const last = within(await screen.findByRole('region', { name: t.last.rejected }));
    expect(last.getByText(t.reject.poFullyReceived)).toBeInTheDocument();
    expect(last.getByText(t.reject.poFullyReceivedIn('SYN-PO-0147'))).toBeInTheDocument();
    expect(signals()).toEqual(['reject']);
  });

  it('입하 합계가 열린 발주 남은 양을 넘으면 방금 찍은 칸 · 입하 중 줄에 초과를 보이고 경고음을 낸다(등록은 그대로)', async () => {
    mount(createServer({ openPoQty: 1500 }));

    await scanDone(A(1));
    expect(within(lastScan()).queryByText(t.last.over('500 EA'))).toBeNull();
    expect(signals()).toEqual(['confirm']);

    await scanDone(A(2));
    expect(await within(lastScan()).findByText(t.last.over('500 EA'))).toBeInTheDocument();
    expect(signals()).toEqual(['confirm', 'warn']);
    await waitFor(() => expect(rowOf('SYN-CAP')).toHaveTextContent(t.tally.over('500')));
  });

  it('품목 마감 확인 창에 발주 남은 양 · 초과 · P/O 없음 안내를 싣는다', async () => {
    const user = userEvent.setup();
    mount(createServer({ openPoQty: 1500 }));

    await scanDone(A(1));
    await scanDone(A(2));
    await waitFor(() => expect(rowOf('SYN-CAP')).toHaveTextContent(t.tally.over('500')));
    await openItem(user, 'SYN-CAP');
    await user.click(
      await screen.findByRole('button', { name: `${t.close.one} ${t.lots.count(2)}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.closeDialog.titleOne(ITEM) });

    expect(dialog).toHaveTextContent(t.closeDialog.openPo('1,500 EA'));
    expect(dialog).toHaveTextContent(t.closeDialog.over('500 EA'));
    expect(dialog).toHaveTextContent(t.closeDialog.overNote);
  });
});

describe('방금 찍은 칸의 [취소]', () => {
  it('[취소]는 그 라벨 하나를 확인 없이 푼다 — 마지막 LOT 을 풀면 품목 줄이 사라진다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scanDone(A(1));
    await scan(A(2));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 2)));
    await user.click(await screen.findByRole('button', { name: t.last.undoLabel(A(2)) }));

    expect(await screen.findByText(t.unregistered.done('SYN-CAP', ITEM))).toBeInTheDocument();
    expect(screen.getByText(`SYN-CAP ${ITEM} 등록을 취소했습니다`)).toBeInTheDocument();
    expect(server.sent.find((each) => each.path.endsWith(':unregister-lots'))?.body).toMatchObject({
      lotIds: [9002],
    });
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 1)));

    await scan(A(3));
    await user.click(await screen.findByRole('button', { name: t.last.undoLabel(A(3)) }));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 1)));
  });
});

describe('품목 시트', () => {
  it('품목 줄을 누르면 그 품목의 자재 관리 LOT 시트 — 패키징은 단위 코드, 뒤로가기로 닫힌다', async () => {
    const user = userEvent.setup();
    mount(createServer({ packageUomName: '봉지 포장' }));

    await scan(A(1));
    const lots = await openItem(user, 'SYN-CAP');

    expect(screen.getByRole('dialog', { name: t.lots.title })).toContainElement(lots);
    expect(within(lots).getByText('SYN-CAP')).toBeInTheDocument();
    expect(lots).toHaveTextContent(`${t.lots.fields.itemName}${ITEM}`);
    expect(within(lots).getByText(/BAG 10/u)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.tally.label })).toBeInTheDocument();

    act(() => {
      runBackStep();
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: t.lots.title })).toBeNull());
  });

  it('공급사가 하나여도 공급사 머리 줄이 맨 위에 있다 — 표 머리 줄은 낭독기에만', async () => {
    mount(createServer());

    await scanDone(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });

    expect(
      within(tally())
        .getAllByRole('columnheader')
        .filter((th) => th.getAttribute('scope') === 'colgroup')
        .map((th) => th.textContent),
    ).toEqual(['합성 공급사 SYN01']);
    expect(
      within(tally()).getByRole('columnheader', { name: t.tally.columns.no }),
    ).toBeInTheDocument();
  });

  it('시트가 열려 있어도 찍으면 등록되고 시트가 닫힌다', async () => {
    const user = userEvent.setup();
    mount(createServer());

    await scan(A(1));
    await openItem(user, 'SYN-CAP');
    await scan(A(2));

    expect(await screen.findByRole('region', { name: t.last.ok })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: t.lots.title })).toBeNull());
  });

  it('체크한 박스만 확인을 받은 뒤 스캔을 취소하고, 확인 창을 닫으면 체크가 남는다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scanDone(A(1));
    await scanDone(A(2));
    await scan(A(3));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 3)));
    await openItem(user, 'SYN-CAP');
    expect(await screen.findByRole('button', { name: t.lots.unregister })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: t.lots.check(A(1)) }));
    await user.click(screen.getByRole('checkbox', { name: t.lots.check(A(3)) }));
    await user.click(
      screen.getByRole('button', { name: `${t.lots.unregister} ${t.lots.count(2)}` }),
    );

    const dialog = await screen.findByRole('dialog', { name: t.unregisterDialog.title(2) });
    expect(dialog).toHaveTextContent(t.unregisterDialog.body('2,000 EA'));
    expect(dialog).not.toHaveTextContent(t.unregisterDialog.last);
    await user.click(within(dialog).getByRole('button', { name: t.unregisterDialog.cancel }));
    expect(server.sent.some((each) => each.path.endsWith(':unregister-lots'))).toBe(false);

    await user.click(
      await screen.findByRole('button', { name: `${t.lots.unregister} ${t.lots.count(2)}` }),
    );
    await user.click(await screen.findByRole('button', { name: t.unregisterDialog.proceed }));
    await waitFor(() =>
      expect(
        server.sent.find((each) => each.path.endsWith(':unregister-lots'))?.body,
      ).toMatchObject({ lotIds: [9001, 9003] }),
    );
  });

  it('박스를 모두 취소하면 입하가 취소된다고 알리고, 취소하면 팝업이 닫히고 줄이 사라진다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scan(A(1));
    const lots = await openItem(user, 'SYN-CAP');
    await user.click(await within(lots).findByRole('checkbox', { name: t.lots.check(A(1)) }));
    await user.click(
      screen.getByRole('button', { name: `${t.lots.unregister} ${t.lots.count(1)}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.unregisterDialog.title(1) });
    expect(dialog).toHaveTextContent(t.unregisterDialog.last);
    await user.click(within(dialog).getByRole('button', { name: t.unregisterDialog.proceed }));

    expect(await screen.findByText(t.unregistered.done('SYN-CAP', ITEM))).toBeInTheDocument();
    expect(await screen.findByText(t.tally.empty)).toBeInTheDocument();
    expect(server.sent.find((each) => each.path.endsWith(':unregister-lots'))?.body).toMatchObject({
      lotIds: [9001],
    });
  });
});

describe('US2-2 입하 마감', () => {
  it('US2-2 품목 시트 [이 품목만 마감] → 확인 창 → 마감, 품목은 「마감됨」 · ✕ 와 단추가 사라진다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scan(A(1));
    await openItem(user, 'SYN-CAP');
    await user.click(
      await screen.findByRole('button', { name: `${t.close.one} ${t.lots.count(1)}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.closeDialog.titleOne(ITEM) });
    expect(dialog).toHaveTextContent('합성 공급사 SYN01');
    expect(dialog).toHaveTextContent(t.closeDialog.summaryOne(1, '1,000 EA'));
    expect(dialog).not.toHaveTextContent('마감하면');
    await user.click(within(dialog).getByRole('button', { name: t.closeDialog.confirm }));

    expect(
      await screen.findByText(t.closeDialog.toastOne('SYN-CAP', ITEM, true)),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: `${t.close.one} ${t.lots.count(1)}` }),
      ).toBeNull(),
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: t.lots.editSupplierLot(A(1)) })).toBeDisabled();
    expect(screen.queryByText(/P\/O|IQC 요청 SYN/u)).toBeNull();
    expect(server.sent.find((each) => each.path.endsWith(':close-receipt'))?.body).toMatchObject({
      versionNo: 2,
    });

    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.emptyOpen));
  });

  it('[모두 입하 마감]은 입하 중인 품목을 모두 마감한다 — 마감 뒤 같은 품목을 찍으면 입하 중에 새 줄', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scanDone(A(1));
    await scanDone(B(1));
    await user.click(await screen.findByRole('button', { name: t.close.all(2, 2) }));
    const dialog = await screen.findByRole('dialog', { name: '2품목 2개 입하 마감합니다.' });
    expect(dialog).not.toHaveTextContent('마감하면');
    expect(dialog).not.toHaveTextContent('마감할까요');
    expect(within(dialog).getByRole('button', { name: t.closeDialog.cancel })).toHaveTextContent(
      '취소',
    );
    await user.click(within(dialog).getByRole('button', { name: t.closeDialog.confirm }));

    expect(await screen.findByText(t.closeDialog.toastAll(2))).toBeInTheDocument();
    expect(server.sent.filter((each) => each.path.endsWith(':close-receipt'))).toHaveLength(1);
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.emptyOpen));
    expect(screen.queryByRole('button', { name: /^전체 마감/u })).toBeNull();

    expect(doneToggle()).toHaveTextContent(t.tally.total(2, 2));
    await user.click(doneToggle());
    expect(tallyCodes()).toEqual(['1 SYN-RES', '2 SYN-CAP']);

    await scan(A(2));
    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-CAP']));
    expect(doneToggle()).toHaveAttribute('aria-expanded', 'false');

    await scan(B(1));
    await screen.findByRole('region', { name: t.last.duplicate });
    expect(doneToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(rowOf('SYN-RES')).toHaveAttribute('data-duplicate', 'true');
  });

  it('검사 불필요 품목의 마감 확인 창에도 마감 뒤 안내 문장이 없다', async () => {
    const user = userEvent.setup();
    mount(createServer({ inspectionRequired: false, iqcDefaultSkipApplies: true }));

    await scan(A(1));
    await openItem(user, 'SYN-CAP');
    await user.click(
      await screen.findByRole('button', { name: `${t.close.one} ${t.lots.count(1)}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.closeDialog.titleOne(ITEM) });

    expect(dialog).toHaveTextContent(t.closeDialog.summaryOne(1, '1,000 EA'));
    expect(dialog).not.toHaveTextContent('마감하면');
    expect(dialog).not.toHaveTextContent('IQC');
  });
});

describe('US2-6 공급사 LOT 번호 시트', () => {
  it('US2-6 품목 화면 줄마다 「없음」 · 누르면 시트 · 「나머지에도」 저장이 바로 반영된다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scanDone(A(1));
    await scan(A(2));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1, 2)));
    const lots = await openItem(user, 'SYN-CAP');
    expect(within(lots).getAllByText(t.lots.noSupplierLot)).toHaveLength(2);
    const row = within(lots).getByText('0001').closest('tr') as HTMLElement;
    expect(within(row).getByText('1')).toBeInTheDocument();
    expect(within(row).getByRole('checkbox', { name: t.lots.check(A(1)) })).toBeInTheDocument();
    expect(within(lots).queryByText(A(1))).toBeNull();

    await user.click(within(row).getByRole('button', { name: t.lots.editSupplierLot(A(1)) }));
    const sheet = await screen.findByRole('dialog', { name: t.sheet.title });
    expect(sheet).toHaveTextContent(`SYN-CAP ${ITEM}`);
    await user.type(within(sheet).getByRole('textbox', { name: t.sheet.label }), 'SYN-SL-77');
    await user.click(
      within(sheet).getByRole('checkbox', { name: new RegExp(t.sheet.applyRest(1), 'u') }),
    );
    await user.click(within(sheet).getByRole('button', { name: t.sheet.save }));

    expect(await screen.findByText(t.sheet.saved('SYN-SL-77', 2))).toBeInTheDocument();
    expect(server.sent.find((each) => each.method === 'PATCH')?.body).toEqual({
      lotIds: [9001, 9002],
      supplierLotNo: 'SYN-SL-77',
    });
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: t.lots.label })).getAllByText('SYN-SL-77'),
      ).toHaveLength(2),
    );
  });

  it('US2-6 늦은 저장(그사이 마감) 409 — 시트를 닫고 스캔 화면에 「이미 마감된 입하」', async () => {
    const user = userEvent.setup();
    mount(createServer({ supplierLotLocked: true }));

    await scan(A(1));
    const lots = await openItem(user, 'SYN-CAP');
    await user.click(
      await within(lots).findByRole('button', { name: t.lots.editSupplierLot(A(1)) }),
    );
    const sheet = await screen.findByRole('dialog', { name: t.sheet.title });
    await user.type(within(sheet).getByRole('textbox', { name: t.sheet.label }), 'X');
    await user.click(within(sheet).getByRole('button', { name: t.sheet.save }));

    expect(await screen.findByText(t.last.closedBody)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.sheet.title })).toBeNull();
  });
});

describe('US2-14 오프라인', () => {
  it('US2-14 오프라인 스캔은 등록하지 않고 전송 대기 — 마감은 막히고, 연결되면 같은 키로 보내 표에 넣는다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scan(A(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.close.all(1, 1) })).toBeEnabled(),
    );

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.setOffline(true);
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    await scan(A(2));

    expect(await screen.findByText(t.offline.title(1))).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.last.offline })).toHaveTextContent(
      t.last.offlineBody,
    );
    expect(signals()).toEqual(['confirm', 'warn']);
    const closeAll = screen.getByRole('button', { name: t.close.all(1, 1) });
    expect(closeAll).toBeDisabled();
    expect(closeAll).toHaveAccessibleDescription(t.close.blockedOffline);

    await scan(A(2));
    expect(await screen.findByText(t.reject.alreadyQueued)).toBeInTheDocument();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    server.setOffline(false);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });

    expect(await screen.findByText(t.offline.flushed(1, 1, 0))).toBeInTheDocument();
    await waitFor(() => expect(rowOf('SYN-CAP')).toHaveTextContent('2,000EA'));
    expect(screen.queryByText(t.offline.title(1))).toBeNull();
    expect(screen.queryByText(t.reject.alreadyQueued)).toBeNull();
    expect(receives(server.sent)).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: t.close.all(1, 2) }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
