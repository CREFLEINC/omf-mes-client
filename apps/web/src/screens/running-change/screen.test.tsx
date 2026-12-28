import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
  itemTextsRoute,
} from '../../test/api-harness';

import {
  MOLD_ID,
  NEW_LOT_NO,
  OLD_CONSUMPTION_ID,
  OLD_LOT_NO,
  PROCESS_ID,
  TERMINAL_ID,
  WORKER_NO,
  WORK_ORDER_ID,
  WORK_SESSION_ID,
  makeConsumption,
  makeLot,
  makeMold,
} from './fixtures';
import { PuToastHost } from '../../patterns/pop-uniform';
import { RunningChangeScreen } from './screen';

const t = messages.runningChange;

const ENTRY_ROUTE = `/pop/running-change?workOrderId=${String(WORK_ORDER_ID)}`;

const IDENTIFIED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

const pathOf = (request: Request): string => new URL(request.url).pathname;

const LOT_STATUS_VALUE = {
  codeValueId: 2,
  code: 'INSPECTION_PENDING',
  codeName: '검사 대기',
  isActive: true,
};

interface Options {
  canInputMaterial?: boolean;
  gateFails?: boolean;
  noProcessRow?: boolean;
  inputsFail?: boolean;
  inputs?: ReturnType<typeof makeConsumption>[];
  noSession?: boolean;
  noChangeReasons?: boolean;
  partialOnly?: boolean;
  noLotStatuses?: boolean;
  heldPart?: boolean;
  inactiveLotStatus?: boolean;
  writes?: Request[];
  writeStatus?: number;
  writeBody?: unknown;
  writeFails?: boolean;
  processRows?: unknown[];
  workOrderProcess?: { processId: number; processName: string };
}

const scannedLot = (options: Options) =>
  options.heldPart === true
    ? makeLot({ held: true, statusCode: LOT_STATUS_VALUE.code })
    : makeLot();

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) =>
      options.workOrderProcess !== undefined &&
      request.method === 'GET' &&
      pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO',
        ...options.workOrderProcess,
      }),
  },
  {
    match: (request) => pathOf(request).startsWith('/mdm/terminals/'),
    respond: () => {
      if (options.gateFails === true)
        return jsonResponse({ message: '조회 실패' }, { status: 500 });
      if (options.noProcessRow === true) return jsonResponse({ items: [] });
      if (options.processRows !== undefined) return jsonResponse({ items: options.processRows });

      return jsonResponse({
        items: [{ processId: PROCESS_ID, canInputMaterial: options.canInputMaterial ?? true }],
      });
    },
  },
  {
    match: (request) =>
      request.method === 'GET' && pathOf(request) === '/production/material-consumptions',
    respond: () => {
      if (options.inputsFail === true)
        return jsonResponse({ message: '조회 실패' }, { status: 500 });

      const items = options.inputs ?? [makeConsumption()];

      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    },
  },
  {
    match: (request) =>
      request.method === 'POST' && pathOf(request) === '/production/material-consumptions',
    respond: (request) => {
      options.writes?.push(request.clone());

      if (options.writeFails === true) throw new TypeError('연결 끊김');

      const status = options.writeStatus ?? 201;

      return status >= 400
        ? jsonResponse(options.writeBody ?? { code: 'INVALID_STATE', message: '받지 않았습니다' }, {
            status,
          })
        : jsonResponse(makeConsumption({ materialConsumptionId: 55002 }), { status });
    },
  },
  {
    match: (request) => pathOf(request) === '/production/work-sessions',
    respond: () =>
      jsonResponse({
        items:
          options.noSession === true
            ? []
            : [
                {
                  workSessionId: WORK_SESSION_ID,
                  workOrderId: WORK_ORDER_ID,
                  sessionNo: 2,
                  terminalId: TERMINAL_ID,
                  moldId: MOLD_ID,
                  startedAt: '2026-09-02T08:00:00+09:00',
                  statusCode: 'SAMPLE',
                },
              ],
        page: { page: 1, size: 20, total: 1 },
      }),
  },
  {
    match: (request) => pathOf(request).startsWith('/mdm/molds/'),
    respond: () =>
      jsonResponse({ mold: makeMold(), editability: { editable: true }, labelIssueCount: 0 }),
  },
  {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: (request) => {
      const query = new URL(request.url).searchParams;
      if (query.get('lotNo') === NEW_LOT_NO) {
        return jsonResponse({
          items: [scannedLot(options)],
          page: { page: 1, size: 20, total: 1 },
        });
      }

      if (options.partialOnly === true && query.get('q') !== null) {
        return jsonResponse({
          items: [scannedLot(options)],
          page: { page: 1, size: 20, total: 1 },
        });
      }

      return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
    },
  },
  {
    match: (request) => pathOf(request).startsWith('/trace/lots/'),
    respond: (request) => {
      const lotId = Number(pathOf(request).split('/').at(-1));

      return jsonResponse({
        lot: makeLot({ lotId, lotNo: lotId === makeLot().lotId ? NEW_LOT_NO : OLD_LOT_NO }),
        externalIdentifiers: [],
        holds: [],
      });
    },
  },
  itemTextsRoute(() => ({ itemCode: 'ITEM-SAMPLE' })),
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: (request) => {
      const query = new URL(request.url).searchParams;

      if (query.get('codeGroupCode') === 'LOT_STATUS') {
        const all =
          options.noLotStatuses === true
            ? []
            : [
                {
                  ...LOT_STATUS_VALUE,
                  isActive: options.inactiveLotStatus !== true,
                },
              ];
        const items =
          query.get('includeInactive') === 'true' ? all : all.filter((value) => value.isActive);

        return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
      }

      return jsonResponse({
        items: options.noChangeReasons
          ? []
          : [{ codeValueId: 1, code: 'DEFECT', codeName: '부품 불량' }],
        page: { page: 1, size: 100, total: options.noChangeReasons ? 0 : 1 },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/uoms',
    respond: () =>
      jsonResponse({
        items: [{ uomId: 11, uomCode: 'EA' }],
        page: { page: 1, size: 200, total: 1 },
      }),
  },
];

const renderScreen = (
  options: Options = {},
  identity: PopIdentity = IDENTIFIED,
  first: StubRoute[] = [],
) =>
  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <RunningChangeScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: createStubFetch([...first, ...routes(options)]), route: ENTRY_ROUTE },
  );

const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.replace.submit });

const fillReplacement = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);
  await screen.findByText(t.replace.partLabel);

  await user.click(screen.getByLabelText(t.replace.targetLabel));
  await user.click(await screen.findByRole('option', { name: /ITEM-SAMPLE/ }));

  const pad = screen.getByRole('group', { name: messages.popUniform.keypad.region });

  for (const digit of ['1', '2', '0']) {
    await user.click(within(pad).getByRole('button', { name: digit }));
  }
};

beforeEach(() => {
  globalThis.localStorage.clear();
});

describe('러닝체인지 화면 — 교체 등록', () => {
  it('교체 대상과 멱등 키·사번 헤더를 실어 한 건을 보낸다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ writes });

    await fillReplacement(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    const request = writes[0];
    expect(request?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(request?.headers.get('Idempotency-Key')).toBeTruthy();

    const body = (await request?.json()) as Record<string, unknown>;
    expect(body.replacedConsumptionId).toBe(OLD_CONSUMPTION_ID);
    expect(body.inputQty).toBe(120);
    expect(body.workSessionId).toBe(WORK_SESSION_ID);
    expect(body).not.toHaveProperty('consumptionTypeCode');
    expect(body).not.toHaveProperty('changeReasonCode');
  });

  it('담은 뒤에는 이 회차의 입력이 비워져 같은 교체가 두 번 담기지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    renderScreen({ writes });

    await fillReplacement(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });

    expect(screen.queryByText(t.replace.partLabel)).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('앞 LOT 을 조회하는 동안 새 LOT 을 스캔하면 새 LOT 으로만 등록한다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];
    const late = makeLot({ lotId: 90999, lotNo: 'LOT-SAMPLE-LATE' });
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderScreen({ writes }, IDENTIFIED, [
      {
        match: (request) => new URL(request.url).searchParams.get('lotNo') === late.lotNo,
        respond: async () => {
          await held;

          return jsonResponse({ items: [late], page: { page: 1, size: 20, total: 1 } });
        },
      },
    ]);
    const field = screen.getByLabelText(t.scan.label);

    await user.type(field, `${late.lotNo}{Enter}`);
    await user.clear(field);
    await fillReplacement(user);
    release();
    await user.click(submitButton());

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(await writes[0]?.json()).toMatchObject({ lotId: makeLot().lotId });
  });

  it('등록 전에 다른 LOT 을 스캔하면 조회가 끝날 때까지 앞 LOT 으로 등록할 수 없다', async () => {
    const user = userEvent.setup();
    renderScreen({}, IDENTIFIED, [
      {
        match: (request) => new URL(request.url).searchParams.get('lotNo') === 'LOT-SAMPLE-LATE',
        respond: () => new Promise(() => undefined),
      },
    ]);

    await fillReplacement(user);
    expect(submitButton()).toBeEnabled();
    const field = screen.getByLabelText(t.scan.label);
    await user.clear(field);
    await user.type(field, 'LOT-SAMPLE-LATE{Enter}');

    expect(submitButton()).toBeDisabled();
  });
});
