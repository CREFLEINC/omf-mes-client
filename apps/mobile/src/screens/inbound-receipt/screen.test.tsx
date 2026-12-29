import type {
  InboundLotDetail,
  InboundLotMaterialLot,
  InboundLotReceive,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { plantShortDateTime } from '../../patterns/plant-time';
import { signal } from '../../patterns/scan-feedback';
import { useWorkerSession } from '../../patterns/worker-session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { TODAY_CARDS_KEY } from './today-cards';
import { InboundReceiptScreen } from './screen';

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const claims = vi.hoisted(() => ({ plantId: null as number | null }));

vi.mock('../../patterns/plant', () => ({
  currentPlantId: () => claims.plantId,
  readPlantId: () => Promise.resolve(claims.plantId),
  rememberPlant: () => Promise.resolve(),
  forgetPlant: () => Promise.resolve(),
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
  boxes?: { boxCount: number; qtyPerBox: number };
  unit?: 'LOT' | 'BOX';
  lookupRefused?: boolean;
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

  const refusalOf = (lotNo: string): string | null =>
    options.voided?.includes(lotNo) === true
      ? 'VOIDED'
      : options.notMaterial?.includes(lotNo) === true
        ? 'NOT_MATERIAL_LOT'
        : options.receivedElsewhere?.[lotNo] !== undefined || registered.has(lotNo)
          ? 'ALREADY_RECEIVED'
          : options.fullyReceived?.[lotNo] !== undefined
            ? 'PURCHASE_ORDER_FULLY_RECEIVED'
            : null;

  const routes = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/logistics/material-lots/lookup',
      respond: (request) => {
        const lotNo = new URL(request.url).searchParams.get('lotNo') ?? '';
        const { item, supplier } = pairOf(lotNo);
        const reasonCode = refusalOf(lotNo);

        if (options.lookupRefused === true) {
          return jsonResponse(
            { errors: [{ scope: 'screen', code: 'UNAUTHORIZED' }] },
            { status: 401 },
          );
        }

        return jsonResponse({
          lot: {
            lotId: 8700,
            lotNo,
            lotQty: 1000,
            labelQty: 1000,
            uomCode: 'EA',
            ...(options.boxes ?? {}),
            ...(options.unit === undefined ? {} : { lotUnitCode: options.unit }),
          },
          supplier: { supplierId: 1, code: supplier, name: `합성 공급사 ${supplier}` },
          item: { itemId: 1, code: item, name: '합성 자재', baseUomCode: 'EA' },
          tab: 'PRINTED',
          receivable: { eligible: reasonCode === null, reasonCode },
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/logistics/inbound-lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/logistics/inbound-lots:receive',
      respond: async (request) => {
        const entry = await record(request);
        const body = entry.body as InboundLotReceive;
        const first = body.lots[0];
        const lotNo = first !== undefined && 'lotNo' in first ? first.lotNo : '';
        const receivedQty = first?.receivedQty ?? 1000;
        const boxes =
          first?.boxCount === undefined
            ? (options.boxes ?? {})
            : { boxCount: first.boxCount, qtyPerBox: first.qtyPerBox };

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
          lotQty: receivedQty,
          ...boxes,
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
        open.receivedQty += receivedQty;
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
                    lotQty: receivedQty,
                    ...boxes,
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
  await waitFor(() => expect(lastScan()).toHaveTextContent(code));
};

const scanRaw = async (code: string): Promise<void> => {
  const field = (await screen.findByLabelText(t.scan.label)) as HTMLInputElement;

  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const registerButton = (): Promise<HTMLElement> =>
  screen.findByRole('button', { name: t.confirm.register });

const scan = async (code: string): Promise<void> => {
  await scanRaw(code);
  fireEvent.click(await registerButton());
};

const enter = (name: string, value: string): void => {
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
};

const receives = (sent: readonly Sent[]) =>
  sent.filter((entry) => entry.path === '/logistics/inbound-lots:receive');

const ITEM = '합성 자재';

const lastScan = (): HTMLElement => screen.getByRole('status', { name: t.scan.results });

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
  claims.plantId = null;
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

describe('US2-1 스캔하고 확인하면 등록', () => {
  it('US2-1 라벨마다 `:receive` 1건(원소 하나 · 멱등 키 하나 · 사번) — 방금 찍은 칸과 이번 입하 개수', async () => {
    const server = createServer();
    mount(server);

    await scan(A(1));
    await waitFor(() => expect(lastScan()).toHaveTextContent(ITEM));
    await scan(A(2));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(2)));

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
    expect(last.queryByText('합성 공급사 SYN01')).toBeNull();
    expect(last.getByText(A(2))).toBeInTheDocument();

    const row = rowOf('SYN-CAP');
    expect(row).toHaveAttribute('data-current', 'true');
    expect(row.children[1]).toHaveClass('receive-tally__when');
    expect(row.children[1]).toHaveTextContent(
      plantShortDateTime('2026-11-11T01:00:00Z').replace(' ', ''),
    );
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(row).toHaveTextContent('2,000EA');
    expect(signals()).toEqual(['confirm', 'confirm']);
  });

  it('박스마다 번호를 매긴 라벨은 확인 없이 등록한다 — 앞 스캔을 등록하는 동안 이어서 스캔한 라벨도 차례로 등록된다', async () => {
    claims.plantId = 1;
    const server = createServer({ unit: 'BOX' });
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

    await scanRaw(A(1));
    await waitFor(() => expect(gates).toHaveLength(1));
    await scanRaw(A(2));
    await settle();
    await scanRaw(A(3));
    await settle();
    expect(gates).toHaveLength(1);

    gates[0]?.();
    await waitFor(() => expect(gates).toHaveLength(2));
    gates[1]?.();
    await waitFor(() => expect(gates).toHaveLength(3));
    gates[2]?.();

    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(3)));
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
    expect(tally()).toHaveTextContent(t.tally.total(3));
    expect(signals()).toEqual(['confirm', 'warn', 'warn']);
  });

  it('방금 찍은 칸은 ✕ 로 내리고, 표와 등록은 그대로다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });
    await scan(B(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-RES', ITEM) });

    await user.click(within(lastScan()).getByRole('button', { name: t.last.dismiss }));

    expect(lastScan()).toBeEmptyDOMElement();
    expect(tallyCodes()).toEqual(['1 SYN-CAP', '2 SYN-RES']);
    expect(receives(server.sent)).toHaveLength(2);
  });

  it('거부 칸도 ✕ 로 내린다', async () => {
    const user = userEvent.setup();
    mount(createServer({ voided: [A(9)] }));

    await scan(A(9));
    const rejected = await screen.findByRole('region', { name: t.last.rejected });
    await user.click(within(rejected).getByRole('button', { name: t.last.dismiss }));

    expect(screen.queryByRole('region', { name: t.last.rejected })).toBeNull();
  });

  it('이 기기에서 스캔한 수를 「N건 Scan」으로 센다', async () => {
    mount(createServer());

    await scan(A(1));

    const here = await screen.findByRole('region', { name: t.tally.here });
    expect(within(here).getByRole('heading', { level: 2 })).toHaveTextContent(
      `${t.tally.here} ${t.tally.total(1)}`,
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
    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-CAP', '2 SYN-RES']));
    first.unmount();

    mount(server);

    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-CAP', '2 SYN-RES']));
    expect(tally()).toHaveTextContent(t.tally.total(2));
    expect(receives(server.sent)).toHaveLength(2);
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

  it('입하 표에 이미 있는 라벨은 서버에 보내지 않고 회색으로 몇 번 줄인지 알린다', async () => {
    const server = createServer();
    mount(server);

    await scan(A(1));
    await screen.findByRole('button', { name: t.tally.open('SYN-CAP', ITEM) });
    await scanRaw(A(1));

    const last = await screen.findByRole('region', { name: t.last.duplicate });
    expect(within(last).getByText(`SYN-CAP ${ITEM}`)).toBeInTheDocument();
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

    expect(lastScan().querySelectorAll('.last-scan')).toHaveLength(1);
    expect(screen.queryByText(t.reject.voided)).toBeNull();
  });

  it('G1 자재 관리 LOT 이 아닌 라벨도 까닭별 문구로 거부한다', async () => {
    mount(createServer({ notMaterial: [B(5)] }));

    await scan(B(5));

    expect(await screen.findByText(t.reject.notMaterialLot)).toBeInTheDocument();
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
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1)));
    expect(tallyCodes()).toEqual(['1 SYN-CAP']);

    await user.click(doneToggle());
    expect(tallyCodes()).toEqual(['1 SYN-CAP', '1 SYN-CAP']);
    expect(
      within(tally()).getByRole('columnheader', { name: t.tally.columns.closedAt }),
    ).toBeInTheDocument();
  });
});

describe('#3200 입하 확인', () => {
  const BOXES = { boxCount: 20, qtyPerBox: 50 };
  const confirmHead = (): Promise<HTMLElement> =>
    screen.findByRole('region', { name: t.confirm.label });
  const lotsSent = (sent: readonly Sent[]) =>
    receives(sent).map((entry) => (entry.body as InboundLotReceive).lots);

  beforeEach(() => {
    claims.plantId = 1;
  });

  it('스캔하면 등록하지 않고 품목 · 라벨 수량 · 박스당 수량과 라벨의 박스 수를 보인다 — [입하 등록]을 눌러야 등록한다', async () => {
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));

    const head = await confirmHead();
    expect(head).toHaveTextContent('SYN-CAP');
    expect(head).toHaveTextContent(ITEM);
    expect(head).toHaveTextContent(`${t.confirm.labelQty}1,000 EA`);
    expect(head).toHaveTextContent(`${t.confirm.qtyPerBox}50 EA`);
    expect(screen.getByRole('textbox', { name: t.confirm.boxes })).toHaveValue('20');
    expect(screen.queryByRole('region', { name: t.tally.label })).toBeNull();
    expect(receives(server.sent)).toHaveLength(0);

    fireEvent.click(await registerButton());

    await waitFor(() => expect(lotsSent(server.sent)).toEqual([[{ lotNo: A(1) }]]));
    const last = within(await screen.findByRole('region', { name: t.last.ok }));
    expect(last.getByText('1,000')).toBeInTheDocument();
    expect(last.getByText(t.last.boxes('20'))).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.confirm.label })).toBeNull();
  });

  it('박스 수를 줄이면 부족한 박스와 수량을 보이고, 확인 창 없이 받은 수량 · 박스 수 · 박스당 수량을 보낸다', async () => {
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));
    await confirmHead();
    enter(t.confirm.boxes, '14');

    expect(screen.getByText(t.confirm.short).parentElement).toHaveTextContent(
      `${t.confirm.short} ${t.confirm.boxCount('6')} 300 EA`,
    );
    expect(screen.getByText(t.confirm.legendQty).parentElement).toHaveTextContent('700 EA');

    fireEvent.click(await registerButton());

    await waitFor(() =>
      expect(lotsSent(server.sent)).toEqual([
        [{ lotNo: A(1), receivedQty: 700, boxCount: 14, qtyPerBox: 50 }],
      ]),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    const last = within(await screen.findByRole('region', { name: t.last.ok }));
    expect(last.getByText('700')).toBeInTheDocument();
    expect(last.getByText(t.last.boxes('14'))).toBeInTheDocument();
    expect(last.getByText(t.last.short(`${t.confirm.boxCount('6')} 300 EA`))).toBeInTheDocument();
    await waitFor(() => expect(rowOf('SYN-CAP')).toHaveTextContent('700EA'));
  });

  it('박스 수를 늘리면 라벨보다 많은 수량도 받는다', async () => {
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));
    await confirmHead();
    enter(t.confirm.boxes, '22');

    expect(screen.getByText(t.confirm.more).parentElement).toHaveTextContent(
      `${t.confirm.more} ${t.confirm.boxCount('2')} 100 EA`,
    );
    fireEvent.click(await registerButton());

    await waitFor(() =>
      expect(lotsSent(server.sent)).toEqual([
        [{ lotNo: A(1), receivedQty: 1100, boxCount: 22, qtyPerBox: 50 }],
      ]),
    );
  });

  it('[수량으로 입력]으로 바꾸면 받은 수량만 보내고 박스 수는 올림해 보인다', async () => {
    const user = userEvent.setup();
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));
    await confirmHead();
    await user.click(screen.getByRole('button', { name: t.confirm.byQty }));

    expect(screen.getByRole('textbox', { name: t.confirm.qty })).toHaveValue('1000');
    enter(t.confirm.qty, '730');
    expect(screen.getByText(t.confirm.legendBoxes).parentElement).toHaveTextContent(
      t.confirm.boxCount('15'),
    );
    expect(screen.getByRole('button', { name: t.confirm.byBox })).toBeInTheDocument();
    fireEvent.click(await registerButton());

    await waitFor(() =>
      expect(lotsSent(server.sent)).toEqual([[{ lotNo: A(1), receivedQty: 730 }]]),
    );
  });

  it('박스당 수량이 없는 라벨은 수량으로 입력하고, 입력 방식을 바꾸는 단추가 없다', async () => {
    mount(createServer());

    await scanRaw(A(1));
    const head = await confirmHead();

    expect(head).not.toHaveTextContent(t.confirm.qtyPerBox);
    expect(screen.getByRole('textbox', { name: t.confirm.qty })).toHaveValue('1000');
    expect(screen.queryByRole('button', { name: t.confirm.byQty })).toBeNull();
    expect(screen.queryByRole('button', { name: t.confirm.byBox })).toBeNull();
  });

  it('틀린 박스 수는 등록 단추를 막는다', async () => {
    mount(createServer({ boxes: BOXES }));

    await scanRaw(A(1));
    await confirmHead();
    enter(t.confirm.boxes, '0');

    expect(await registerButton()).toBeDisabled();
    expect(screen.getByText(t.confirm.invalidBoxes)).toBeInTheDocument();
  });

  it('[취소]와 뒤로가기는 등록하지 않고 입하 표로 돌아간다', async () => {
    const user = userEvent.setup();
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));
    await confirmHead();
    await user.click(screen.getByRole('button', { name: t.confirm.cancel }));

    expect(screen.queryByRole('region', { name: t.confirm.label })).toBeNull();
    expect(screen.getByText(t.tally.empty)).toBeInTheDocument();

    await scanRaw(A(1));
    await confirmHead();
    act(() => {
      runBackStep();
    });

    await waitFor(() => expect(screen.queryByRole('region', { name: t.confirm.label })).toBeNull());
    expect(receives(server.sent)).toHaveLength(0);
  });

  it('확인하는 동안 다른 라벨을 스캔하면 알리고 등록하지 않는다 — 같은 라벨은 그대로 둔다', async () => {
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));
    await confirmHead();
    await scanRaw(A(1));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 250);
    });
    expect(screen.queryByText(t.confirm.busy)).toBeNull();
    await scanRaw(B(1));

    expect(await screen.findByText(t.confirm.busy)).toBeInTheDocument();
    expect(await confirmHead()).toHaveTextContent('SYN-CAP');
    expect(receives(server.sent)).toHaveLength(0);

    fireEvent.click(await registerButton());

    await waitFor(() => expect(lotsSent(server.sent)).toEqual([[{ lotNo: A(1) }]]));
  });

  it('등록할 수 없는 라벨은 확인 없이 바로 거부한다', async () => {
    const server = createServer({ boxes: BOXES, voided: [A(9)] });
    mount(server);

    await scanRaw(A(9));

    const last = within(await screen.findByRole('region', { name: t.last.rejected }));
    expect(last.getByText(t.reject.voided)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.confirm.label })).toBeNull();
    expect(receives(server.sent)).toHaveLength(1);
  });

  it('라벨을 찾지 못하면 라벨에 적힌 품목과 수량으로 확인한다', async () => {
    const server = createServer({ boxes: BOXES, lookupRefused: true });
    mount(server);

    await scanRaw(A(1));
    const head = await confirmHead();

    expect(head).toHaveTextContent('SYN-CAP');
    expect(head).not.toHaveTextContent(ITEM);
    expect(screen.getByRole('textbox', { name: t.confirm.qty })).toHaveValue('1000');

    fireEvent.click(await registerButton());

    await waitFor(() => expect(lotsSent(server.sent)).toEqual([[{ lotNo: A(1) }]]));
  });

  it('연결이 끊겨도 받은 박스 수를 전송 대기에 함께 싣는다', async () => {
    const server = createServer({ boxes: BOXES });
    mount(server);

    await scanRaw(A(1));
    await confirmHead();
    enter(t.confirm.boxes, '14');
    server.setOffline(true);
    fireEvent.click(await registerButton());

    expect(await screen.findByText(t.offline.title(1))).toBeInTheDocument();

    server.setOffline(false);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() =>
      expect(lotsSent(server.sent)).toEqual([
        [{ lotNo: A(1), receivedQty: 700, boxCount: 14, qtyPerBox: 50 }],
      ]),
    );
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
    await user.click(await screen.findByRole('button', { name: t.close.one(2) }));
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
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(2)));
    await user.click(await screen.findByRole('button', { name: t.last.undoLabel(A(2)) }));

    expect(await screen.findByText(t.unregistered.done('SYN-CAP', ITEM))).toBeInTheDocument();
    expect(screen.getByText(`SYN-CAP ${ITEM} 등록을 취소했습니다`)).toBeInTheDocument();
    expect(server.sent.find((each) => each.path.endsWith(':unregister-lots'))?.body).toMatchObject({
      lotIds: [9002],
    });
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1)));

    await scan(A(3));
    await user.click(await screen.findByRole('button', { name: t.last.undoLabel(A(3)) }));
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(1)));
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

  it('US2-9 ✕ 는 확인 없이 바로 푼다 — 마지막 LOT 을 풀면 시트가 닫히고 줄이 사라진다', async () => {
    const user = userEvent.setup();
    const server = createServer();
    mount(server);

    await scan(A(1));
    const lots = await openItem(user, 'SYN-CAP');
    const x = await within(lots).findByRole('button', { name: t.lots.unregister });
    expect(x).toHaveAccessibleName('해제');
    await user.click(x);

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
    await user.click(await screen.findByRole('button', { name: t.close.one(1) }));
    const dialog = await screen.findByRole('dialog', { name: t.closeDialog.titleOne(ITEM) });
    expect(dialog).toHaveTextContent('합성 공급사 SYN01');
    expect(dialog).toHaveTextContent(t.closeDialog.summaryOne(1, '1,000 EA'));
    expect(dialog).not.toHaveTextContent('마감하면');
    await user.click(within(dialog).getByRole('button', { name: t.closeDialog.confirm }));

    expect(
      await screen.findByText(t.closeDialog.toastOne('SYN-CAP', ITEM, true)),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: t.close.one(1) })).toBeNull());
    expect(screen.queryByRole('button', { name: t.lots.unregister })).toBeNull();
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
    expect(server.sent.filter((each) => each.path.endsWith(':close-receipt'))).toHaveLength(2);
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.emptyOpen));
    expect(screen.queryByRole('button', { name: /^전체 마감/u })).toBeNull();

    expect(doneToggle()).toHaveTextContent(t.tally.total(2));
    await user.click(doneToggle());
    expect(tallyCodes()).toEqual(['1 SYN-CAP', '2 SYN-RES']);

    await scan(A(2));
    await waitFor(() => expect(tallyCodes()).toEqual(['1 SYN-CAP']));
    expect(doneToggle()).toHaveAttribute('aria-expanded', 'false');

    await scanRaw(B(1));
    await screen.findByRole('region', { name: t.last.duplicate });
    expect(doneToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(rowOf('SYN-RES')).toHaveAttribute('data-duplicate', 'true');
  });

  it('검사 불필요 품목의 마감 확인 창에도 마감 뒤 안내 문장이 없다', async () => {
    const user = userEvent.setup();
    mount(createServer({ inspectionRequired: false, iqcDefaultSkipApplies: true }));

    await scan(A(1));
    await openItem(user, 'SYN-CAP');
    await user.click(await screen.findByRole('button', { name: t.close.one(1) }));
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
    await waitFor(() => expect(tally()).toHaveTextContent(t.tally.total(2)));
    const lots = await openItem(user, 'SYN-CAP');
    expect(within(lots).getAllByText(t.lots.noSupplierLot)).toHaveLength(2);
    const row = within(lots).getByText('0001').closest('tr') as HTMLElement;
    expect(within(row).getByText('1')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: t.lots.unregister })).toBeInTheDocument();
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

    await scanRaw(A(2));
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
