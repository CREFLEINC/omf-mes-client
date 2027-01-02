import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkerSession } from '../../patterns/worker-session';
import {
  createStubFetch,
  jsonResponse,
  createTestQueryClient,
  renderWithProviders,
  itemTextsRoute,
} from '../../test/api-harness';
import { materialInputKeys } from './queries';
import { MaterialInputScreen } from './screen';

const t = messages.materialInput;
const tone = vi.hoisted(() => ({ played: 0 }));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
}));

const page = (total: number) => ({ page: 1, size: 200, total });

const RUNNING = {
  workOrderId: 36,
  workOrderNo: 'WO-36',
  statusCode: 'IN_PROGRESS',
  plannedEquipmentId: 7,
  plannedEquipmentCode: 'EQ-07',
  plannedEquipmentName: '사출 7호기',
  itemId: 55,
  itemCode: 'FG-100',
  itemName: '케이스 하부',
};

const NOT_STARTED = {
  workOrderId: 37,
  workOrderNo: 'WO-37',
  statusCode: 'RELEASED',
  plannedEquipmentId: 8,
  plannedEquipmentCode: 'EQ-08',
  plannedEquipmentName: '사출 8호기',
  itemCode: 'FG-200',
};

const ORDERS = [RUNNING, NOT_STARTED];

const MOLDED = { ...RUNNING, plannedMoldId: 2 };

const MOLDS = [
  { moldId: 2, moldCode: 'MD-02', moldName: '하부 금형', availableShotCount: 1200 },
  { moldId: 3, moldCode: 'MD-03', moldName: '상부 금형', availableShotCount: 800 },
];

const LOTS: Record<string, { lotId: number; itemId: number }> = {
  'A-LOT1': { lotId: 201, itemId: 10 },
  'B-LOT9': { lotId: 909, itemId: 99 },
};

interface Stored {
  materialConsumptionId: number;
  lotId: number;
  lotNo: string;
  itemId: number;
  inputQty: number;
}

interface Sent {
  path: string;
  headers: Headers;
  body: Record<string, unknown>;
}

interface MountOptions {
  consumed?: Stored[];
  orders?: typeof ORDERS;
  check?: Record<string, unknown>;
  previousMoldId?: number | null;
  moldRefused?: boolean;
  shotsLeft?: number;
  moldConfirmedAt?: string;
  confirmRefused?: string;
  replyOnce?: (() => Response)[];
}

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();
  useEffect(() => {
    if (worker === null) signIn({ workerNo: '900028', workerName: '합성 작업자' });
  }, [signIn, worker]);
  return worker === null ? null : children;
};

const mount = (options: MountOptions = {}) => {
  const consumed: Stored[] = [...(options.consumed ?? [])];
  const sent: Sent[] = [];
  const replies = [...(options.replyOnce ?? [])];
  const running = { workSessionId: 900 };
  const queryClient = createTestQueryClient();
  let nextId = 5000;
  const pathIs =
    (path: string, method = 'GET') =>
    (request: Request) =>
      request.method === method && new URL(request.url).pathname === path;
  const note = async (request: Request) => {
    const body = (await request.clone().json()) as Record<string, unknown>;
    sent.push({ path: new URL(request.url).pathname, headers: request.headers, body });
    return body;
  };

  const fetch = createStubFetch([
    {
      match: pathIs('/production/work-orders'),
      respond: () => {
        const items = options.orders ?? ORDERS;
        return jsonResponse({ items, page: page(items.length) });
      },
    },
    {
      match: pathIs('/production/work-orders/36'),
      respond: () => jsonResponse({ ...MOLDED, previousMoldId: options.previousMoldId ?? null }),
    },
    {
      match: pathIs('/mdm/molds/2'),
      respond: () =>
        options.moldRefused === true
          ? jsonResponse(
              { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '거절' }] },
              { status: 403 },
            )
          : jsonResponse({
              mold: { ...MOLDS[0], availableShotCount: options.shotsLeft ?? 1200 },
            }),
    },
    {
      match: pathIs('/mdm/molds'),
      respond: (request) => {
        const q = new URL(request.url).searchParams.get('q') ?? '';
        const items = MOLDS.filter((mold) => mold.moldCode.includes(q));
        return jsonResponse({ items, page: page(items.length) });
      },
    },
    itemTextsRoute(() => ({ erpSpec: ' PC BLACK 2T ' })),
    {
      match: pathIs('/mdm/equipments'),
      respond: () =>
        jsonResponse({
          items: [
            { equipmentId: 7, equipmentCode: 'EQ-07', equipmentName: '사출 7호기' },
            { equipmentId: 8, equipmentCode: 'EQ-08', equipmentName: '사출 8호기' },
          ],
          page: page(2),
        }),
    },
    {
      match: pathIs('/mdm/uoms'),
      respond: () => jsonResponse({ items: [{ uomId: 3, uomCode: 'KG' }], page: page(1) }),
    },
    {
      match: pathIs('/production/work-sessions'),
      respond: () =>
        jsonResponse({
          items: [
            {
              ...running,
              workOrderId: 36,
              sessionNo: 1,
              terminalId: 1,
              startedAt: '2026-12-25T08:00:00+07:00',
              statusCode: 'RUNNING',
              ...(options.moldConfirmedAt === undefined
                ? {}
                : { moldConfirmedAt: options.moldConfirmedAt }),
            },
          ],
          page: page(1),
        }),
    },
    {
      match: pathIs('/production/work-sessions/900:confirm-mold', 'POST'),
      respond: async (request) => {
        await note(request);
        const reply = replies.shift()?.();
        if (reply !== undefined) return reply;
        if (options.confirmRefused !== undefined) {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'moldId',
                  code: 'INVALID',
                  message: options.confirmRefused,
                },
              ],
            },
            { status: 400 },
          );
        }
        return jsonResponse({
          workSessionId: 900,
          workOrderId: 36,
          sessionNo: 1,
          terminalId: 1,
          startedAt: '2026-12-25T08:00:00+07:00',
          statusCode: 'RUNNING',
          moldId: 2,
          moldConfirmedAt: '2026-12-26T03:00:00.000Z',
        });
      },
    },
    {
      match: pathIs('/production/work-orders/36/issued-lots'),
      respond: () =>
        jsonResponse({
          items: [
            {
              lotId: 201,
              lotNo: 'A-LOT1',
              itemId: 10,
              itemCode: 'RM-A',
              itemName: '자재 A',
              lotTypeCode: 'MATERIAL',
              uomId: 3,
              uomCode: 'KG',
              issuedQty: 50,
              remainingQty: 50,
            },
          ],
          pendingIssues: [],
          requirements: [
            {
              itemId: 10,
              itemCode: 'RM-A',
              itemName: '자재 A',
              requiredQty: 100,
              uomId: 3,
              uomCode: 'KG',
            },
          ],
        }),
    },
    {
      match: pathIs('/production/material-consumptions'),
      respond: () =>
        jsonResponse({
          items: consumed.map((one) => ({
            ...one,
            workOrderId: 36,
            consumptionTypeCode: 'NORMAL',
            uomId: 3,
            uomCode: 'KG',
            itemCode: 'RM-A',
            itemName: '자재 A',
            occurredAt: '2026-12-25T09:00:00+07:00',
          })),
          page: page(consumed.length),
        }),
    },
    {
      match: pathIs('/trace/lots'),
      respond: (request) => {
        const lotNo = new URL(request.url).searchParams.get('lotNo') ?? '';
        const found = LOTS[lotNo];
        const items =
          found === undefined ? [] : [{ ...found, lotNo, uomId: 3, lotTypeCode: 'MATERIAL' }];
        return jsonResponse({ items, page: page(items.length) });
      },
    },
    {
      match: pathIs('/production/work-orders/36/input-check'),
      respond: () =>
        jsonResponse(options.check ?? { accepted: true, remainingQty: 50, uomCode: 'KG' }),
    },
    {
      match: pathIs('/production/material-consumptions', 'POST'),
      respond: async (request) => {
        const body = await note(request);
        const reply = replies.shift()?.();
        if (reply !== undefined) return reply;
        nextId += 1;
        const made = {
          materialConsumptionId: nextId,
          lotId: Number(body.lotId),
          lotNo: 'A-LOT1',
          itemId: Number(body.itemId),
          inputQty: Number(body.inputQty),
        };
        consumed.push(made);
        return jsonResponse(made, { status: 201 });
      },
    },
    {
      match: (request) =>
        request.method === 'POST' &&
        /^\/production\/material-consumptions\/\d+:cancel$/.test(new URL(request.url).pathname),
      respond: async (request) => {
        await note(request);
        const reply = replies.shift()?.();
        if (reply !== undefined) return reply;
        const id = Number(/(\d+):cancel$/.exec(new URL(request.url).pathname)?.[1]);
        consumed.splice(
          consumed.findIndex((one) => one.materialConsumptionId === id),
          1,
        );
        return jsonResponse({});
      },
    },
  ]);

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <MaterialInputScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch, queryClient },
  );

  return { sent, running, queryClient };
};

type User = ReturnType<typeof userEvent.setup>;

const scan = async (user: User, label: string, value: string) => {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  await user.type(field, `${value}{Enter}`);
};

const openOrder = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: t.list.open('WO-36') }));
  await screen.findByText('RM-A');
};

const inputs = (sent: Sent[]) =>
  sent.filter((one) => one.path === '/production/material-consumptions');
const cancels = (sent: Sent[]) => sent.filter((one) => one.path.endsWith(':cancel'));
const moldConfirms = (sent: Sent[]) => sent.filter((one) => one.path.endsWith(':confirm-mold'));

beforeEach(() => {
  tone.played = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

const START = Date.parse('2026-12-31T01:00:00Z');

const hoursLater = (hours: number): void => {
  vi.setSystemTime(START + hours * 3_600_000);
};

const lost = (): never => {
  throw new TypeError('Failed to fetch');
};
const broken = () => jsonResponse({ message: 'x' }, { status: 503 });
const refused = () => jsonResponse({ message: 'x' }, { status: 400 });

const written = ({ path, headers, body }: Sent) => ({
  path,
  key: headers.get('Idempotency-Key'),
  body,
});

const expectFresh = (next: Sent, before: Sent): void => {
  expect(next.path).toBe(before.path);
  expect(next.headers.get('Idempotency-Key')).not.toBe(before.headers.get('Idempotency-Key'));
  expect(next.body.occurredAt).not.toBe(before.body.occurredAt);
};

describe('PDA 자재 투입', () => {
  it('설비 코드를 스캔하면 그 설비에서 작업 중인 W/O 가 열린다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('button', { name: t.list.open('WO-36') });

    await scan(user, t.list.scan, 'EQ-07');

    expect(await screen.findByLabelText(t.order.scan)).toBeInTheDocument();
    expect(screen.getByText('WO-36')).toBeInTheDocument();
  });

  it('작업 시작 전 W/O 는 설비를 스캔해도 열리지 않고 목록에서도 열 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('button', { name: t.list.open('WO-36') });

    await scan(user, t.list.scan, 'EQ-08');

    expect(await screen.findByText(t.list.equipmentIdle('사출 8호기'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.list.notStarted(1) }));
    expect(screen.getByText('FG-200')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.list.open('WO-37') })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.order.scan)).not.toBeInTheDocument();
  });

  it('작업 중 W/O 가 여럿인 설비를 스캔하면 그 설비 것만 남기고 전체 보기로 되돌린다', async () => {
    const user = userEvent.setup();
    mount({
      orders: [
        ...ORDERS,
        { ...RUNNING, workOrderId: 38, workOrderNo: 'WO-38' },
        { ...RUNNING, workOrderId: 39, workOrderNo: 'WO-39', plannedEquipmentId: 9 },
      ],
    });
    await screen.findByRole('button', { name: t.list.open('WO-39') });

    await scan(user, t.list.scan, 'EQ-07');

    expect(await screen.findByText(t.list.equipmentMany('사출 7호기', 2))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.list.open('WO-38') })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.list.open('WO-39') })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.order.scan)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.list.showAll }));

    expect(screen.getByRole('button', { name: t.list.open('WO-39') })).toBeInTheDocument();
  });

  it('LOT 을 스캔하면 남은 양에서 이미 투입한 양을 뺀 수량으로 투입을 등록한다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      consumed: [
        { materialConsumptionId: 4001, lotId: 201, lotNo: 'A-LOT1', itemId: 10, inputQty: 20 },
      ],
    });
    await openOrder(user);

    await scan(user, t.order.scan, 'A-LOT1');

    await waitFor(() => {
      expect(inputs(sent)).toHaveLength(1);
    });
    const [request] = inputs(sent);
    expect(request?.body).toMatchObject({
      workOrderId: 36,
      workSessionId: 900,
      itemId: 10,
      lotId: 201,
      inputQty: 30,
      uomId: 3,
      inputPathCode: 'SCAN',
    });
    expect(request?.headers.get('X-Worker-No')).toBe('900028');
    expect(request?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(await screen.findByText(t.result.done(t.amount('30', 'KG')))).toBeInTheDocument();
  });

  it('미리 판정에서 거절되면 투입을 등록하지 않고 사유를 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      check: { accepted: false, code: 'INVALID', message: '자재 명세에 없는 품목입니다' },
    });
    await openOrder(user);

    await scan(user, t.order.scan, 'B-LOT9');

    expect(await screen.findByText('자재 명세에 없는 품목입니다')).toBeInTheDocument();
    expect(inputs(sent)).toHaveLength(0);
    expect(tone.played).toBe(1);
  });

  it('없는 LOT 은 투입을 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);

    await scan(user, t.order.scan, 'NO-LOT');

    expect(await screen.findByText(t.result.notFound('NO-LOT'))).toBeInTheDocument();
    expect(inputs(sent)).toHaveLength(0);
  });

  it('남은 양을 다 투입한 LOT 은 다시 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      consumed: [
        { materialConsumptionId: 4001, lotId: 201, lotNo: 'A-LOT1', itemId: 10, inputQty: 50 },
      ],
    });
    await openOrder(user);

    await scan(user, t.order.scan, 'A-LOT1');

    expect(await screen.findByText(t.result.already)).toBeInTheDocument();
    expect(inputs(sent)).toHaveLength(0);
  });

  it('방금 투입을 취소하면 그 투입 기록의 취소를 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await scan(user, t.order.scan, 'A-LOT1');

    await user.click(await screen.findByRole('button', { name: t.result.undo }));

    await waitFor(() => {
      expect(cancels(sent)).toHaveLength(1);
    });
    expect(cancels(sent)[0]?.path).toBe('/production/material-consumptions/5001:cancel');
    expect(cancels(sent)[0]?.body).toMatchObject({ reasonCode: 'WRONG_LOT' });
    expect(await screen.findByText(t.result.cancelled('RM-A'))).toBeInTheDocument();
  });

  it('수량을 수정하면 앞 투입을 취소하고 새 수량으로 다시 등록한다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();
    await openOrder(user);
    await scan(user, t.order.scan, 'A-LOT1');
    const field = await screen.findByLabelText(t.qty.label);
    await user.click(field);
    await user.clear(field);
    await user.type(field, '12.5');
    await user.click(screen.getByRole('button', { name: t.qty.save }));

    await waitFor(() => {
      expect(inputs(sent)).toHaveLength(2);
    });
    expect(cancels(sent)[0]?.body).toMatchObject({ reasonCode: 'WRONG_QTY' });
    expect(inputs(sent)[1]?.body).toMatchObject({ lotId: 201, inputQty: 12.5 });
    expect(sent.map((one) => one.path)).toEqual([
      '/production/material-consumptions',
      '/production/material-consumptions/5001:cancel',
      '/production/material-consumptions',
    ]);
  });

  it('품목 라인에서 고른 투입 기록만 취소한다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      consumed: [
        { materialConsumptionId: 4001, lotId: 201, lotNo: 'A-LOT1', itemId: 10, inputQty: 10 },
        { materialConsumptionId: 4002, lotId: 202, lotNo: 'A-LOT2', itemId: 10, inputQty: 15 },
      ],
    });
    await openOrder(user);

    await user.click(await screen.findByRole('button', { name: t.table.cancel('RM-A') }));
    await user.click(screen.getByRole('button', { name: t.cancelDialog.choose('A-LOT2') }));
    await user.click(
      screen.getByRole('button', { name: `${t.cancelDialog.proceed} ${t.cancelDialog.count(1)}` }),
    );

    await waitFor(() => {
      expect(cancels(sent)).toHaveLength(1);
    });
    expect(cancels(sent)[0]?.path).toBe('/production/material-consumptions/4002:cancel');
  });

  it('같은 LOT 의 투입 두 건을 취소하면 알림에 LOT 번호를 한 번만 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      consumed: [
        { materialConsumptionId: 4001, lotId: 201, lotNo: 'A-LOT1', itemId: 10, inputQty: 10 },
        { materialConsumptionId: 4002, lotId: 201, lotNo: 'A-LOT1', itemId: 10, inputQty: 15 },
      ],
    });
    await openOrder(user);

    await user.click(await screen.findByRole('button', { name: t.table.cancel('RM-A') }));
    for (const record of screen.getAllByRole('button', { name: t.cancelDialog.choose('A-LOT1') })) {
      await user.click(record);
    }
    await user.click(
      screen.getByRole('button', { name: `${t.cancelDialog.proceed} ${t.cancelDialog.count(2)}` }),
    );

    await waitFor(() => {
      expect(cancels(sent)).toHaveLength(2);
    });
    expect(await screen.findByText(t.result.cancelled('RM-A'))).toBeInTheDocument();
    expect(screen.getAllByText('A-LOT1')).toHaveLength(1);
  });

  it('계획 금형을 스캔하면 금형 확인을 남기고 장착 완료로 바꾸며 투입은 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ orders: [MOLDED] });
    await openOrder(user);
    expect(await screen.findByText(t.mold.toScan)).toBeInTheDocument();

    await scan(user, t.order.scanWithMold, 'MD-02');

    expect(await screen.findByText(t.mold.confirmed('MD-02'))).toBeInTheDocument();
    expect(screen.getByText(t.mold.mounted)).toBeInTheDocument();
    expect(screen.getByLabelText(t.order.scan)).toBeInTheDocument();
    expect(inputs(sent)).toHaveLength(0);
    expect(moldConfirms(sent)).toHaveLength(1);
    expect(moldConfirms(sent)[0]?.body).toMatchObject({ moldId: 2 });
    expect(moldConfirms(sent)[0]?.body.occurredAt).toEqual(expect.any(String));
    expect(moldConfirms(sent)[0]?.headers.get('X-Worker-No')).toBe('900028');
  });

  it('금형 확인이 거절되면 사유를 보이고 스캔 필요로 둔다', async () => {
    const user = userEvent.setup();
    mount({ orders: [MOLDED], confirmRefused: '이 W/O의 금형이 아닙니다.' });
    await openOrder(user);
    await screen.findByText(t.mold.toScan);

    await scan(user, t.order.scanWithMold, 'MD-02');

    expect(await screen.findByText('이 W/O의 금형이 아닙니다.')).toBeInTheDocument();
    expect(screen.getByText(t.mold.toScan)).toBeInTheDocument();
    expect(tone.played).toBe(1);
  });

  it('이미 금형을 확인한 작업은 스캔 없이 장착 완료로 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ orders: [MOLDED], moldConfirmedAt: '2026-12-26T03:00:00.000Z' });
    await openOrder(user);

    expect(await screen.findByText(t.mold.mounted)).toBeInTheDocument();
    expect(moldConfirms(sent)).toHaveLength(0);
  });

  it('적정 타수를 넘은 금형은 장착을 확인하면서 교체 안내를 보인다', async () => {
    const user = userEvent.setup();
    mount({ orders: [MOLDED], shotsLeft: 0 });
    await openOrder(user);
    await screen.findByText(t.mold.toScan);

    await scan(user, t.order.scanWithMold, 'MD-02');

    expect(await screen.findByText(t.mold.shotCountExceeded)).toBeInTheDocument();
    expect(screen.getByText(t.mold.mounted)).toBeInTheDocument();
  });

  it('계획과 다른 금형을 스캔하면 거절하고 스캔 필요로 둔다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ orders: [MOLDED] });
    await openOrder(user);
    await screen.findByText(t.mold.toScan);

    await scan(user, t.order.scanWithMold, 'MD-03');

    expect(await screen.findByText(t.mold.other)).toBeInTheDocument();
    expect(screen.getByText(t.mold.planned('MD-02'))).toBeInTheDocument();
    expect(screen.getByText(t.mold.scanned('MD-03'))).toBeInTheDocument();
    expect(screen.getByText(t.mold.toScan)).toBeInTheDocument();
    expect(inputs(sent)).toHaveLength(0);
    expect(moldConfirms(sent)).toHaveLength(0);
    expect(tone.played).toBe(1);
  });

  it('앞 작업과 같은 금형이면 스캔 없이 장착 완료로 보인다', async () => {
    const user = userEvent.setup();
    mount({ orders: [MOLDED], previousMoldId: 2 });
    await openOrder(user);

    expect(await screen.findByText(t.mold.mounted)).toBeInTheDocument();
    expect(screen.getByLabelText(t.order.scan)).toBeInTheDocument();
  });

  it('금형 조회가 거절되면 금형 줄 없이 자재 투입만 받는다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ orders: [MOLDED], moldRefused: true });
    await openOrder(user);

    await scan(user, t.order.scan, 'A-LOT1');

    await waitFor(() => {
      expect(inputs(sent)).toHaveLength(1);
    });
    expect(screen.queryByText(t.mold.toScan)).not.toBeInTheDocument();
  });
});

describe('PDA 자재 투입 — 다시 보내기', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    hoursLater(0);
  });

  const repeat = async (sent: Sent[], times: number, send: () => Promise<void>) => {
    for (let count = 1; count <= times; count += 1) {
      hoursLater(count);
      await send();
      await waitFor(() => {
        expect(sent).toHaveLength(count);
      });
    }
  };

  it('투입 결과를 모르면 처음 보낸 그대로, 거절된 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ replyOnce: [lost, broken, refused] });
    await openOrder(user);

    await repeat(sent, 4, () => scan(user, t.order.scan, 'A-LOT1'));

    const [first, second, third, afterRefusal] = sent as [Sent, Sent, Sent, Sent];
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
  });

  it('투입 결과를 모르는 사이 작업 세션이 바뀌어도 처음 보낸 그대로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent, running, queryClient } = mount({ replyOnce: [lost] });
    await openOrder(user);

    await scan(user, t.order.scan, 'A-LOT1');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    running.workSessionId = 901;
    await act(() => queryClient.invalidateQueries({ queryKey: materialInputKeys.sessions(36) }));
    expect(queryClient.getQueryData(materialInputKeys.sessions(36))).toMatchObject([
      { workSessionId: 901 },
    ]);
    await scan(user, t.order.scan, 'A-LOT1');
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });

    expect(sent[0]?.body.workSessionId).toBe(900);
    expect(written(sent[1]!)).toEqual(written(sent[0]!));
  });

  it('금형 확인 결과를 모르면 처음 보낸 그대로, 거절되거나 성공한 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ orders: [MOLDED], replyOnce: [lost, broken, refused] });
    await openOrder(user);
    await screen.findByText('MD-02');

    await repeat(sent, 5, () =>
      scan(user, sent.length < 4 ? t.order.scanWithMold : t.order.scan, 'MD-02'),
    );

    const [first, second, third, afterRefusal, afterSuccess] = sent as [
      Sent,
      Sent,
      Sent,
      Sent,
      Sent,
    ];
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
    expectFresh(afterSuccess, afterRefusal);
  });

  it('투입 취소 결과를 모르면 처음 보낸 그대로, 거절된 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      consumed: [
        { materialConsumptionId: 4001, lotId: 201, lotNo: 'A-LOT1', itemId: 10, inputQty: 10 },
      ],
      replyOnce: [lost, broken, refused],
    });
    await openOrder(user);

    await repeat(sent, 4, async () => {
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      await user.click(await screen.findByRole('button', { name: t.table.cancel('RM-A') }));
      const record = screen.getByRole('button', { name: t.cancelDialog.choose('A-LOT1') });
      if (record.getAttribute('aria-pressed') !== 'true') await user.click(record);
      await user.click(
        screen.getByRole('button', {
          name: `${t.cancelDialog.proceed} ${t.cancelDialog.count(1)}`,
        }),
      );
    });

    const [first, second, third, afterRefusal] = sent as [Sent, Sent, Sent, Sent];
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
  });

  it('투입 취소의 사유가 달라지면 새 키로 보낸다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({ replyOnce: [() => undefined as never, lost] });
    await openOrder(user);
    await scan(user, t.order.scan, 'A-LOT1');
    await user.click(await screen.findByRole('button', { name: t.result.undo }));
    await waitFor(() => {
      expect(cancels(sent)).toHaveLength(1);
    });

    hoursLater(1);
    const field = await screen.findByLabelText(t.qty.label);
    await user.click(field);
    await user.clear(field);
    await user.type(field, '12.5');
    await user.click(screen.getByRole('button', { name: t.qty.save }));
    await waitFor(() => {
      expect(cancels(sent)).toHaveLength(2);
    });

    const [first, second] = cancels(sent) as [Sent, Sent];
    expect(first.body.reasonCode).toBe('WRONG_LOT');
    expect(second.body.reasonCode).toBe('WRONG_QTY');
    expectFresh(second, first);
  });
});
