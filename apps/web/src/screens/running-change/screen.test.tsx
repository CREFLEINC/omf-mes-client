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
import { popGateDeniedText, popGateUnidentifiedText } from '../../patterns/pop-process-gate';

const DENIED_TEXT = popGateDeniedText({ processName: null }, 'canInputMaterial');

const t = messages.runningChange;
const UNIDENTIFIED_TEXT = popGateUnidentifiedText(t.disabled.unidentified, null);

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
  {
    match: (request) => pathOf(request).startsWith('/mdm/items/'),
    respond: (request) =>
      jsonResponse({
        item: { itemId: Number(pathOf(request).split('/').at(-1)), itemCode: 'ITEM-SAMPLE' },
        editability: { editable: true },
      }),
  },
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

const renderScreen = (options: Options = {}, identity: PopIdentity = IDENTIFIED) =>
  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <RunningChangeScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: createStubFetch(routes(options)), route: ENTRY_ROUTE },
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

describe('러닝체인지 화면 — 읽기', () => {
  it('현재 투입과 지금 물린 금형을 세운다', async () => {
    renderScreen();

    expect(await screen.findByText('ITEM-SAMPLE')).toBeInTheDocument();
    expect(await screen.findByText(OLD_LOT_NO)).toBeInTheDocument();
    expect(await screen.findByText(/MD-SAMPLE-11/)).toBeInTheDocument();
  });

  it('현재 투입 조회 실패를 빈 상태가 아니라 오류로 낸다', async () => {
    renderScreen({ inputsFail: true });

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(t.current.empty)).not.toBeInTheDocument();
  });

  it('작업지시가 없으면 사유를 말하고 조회하지 않는다', async () => {
    renderWithProviders(
      <PopIdentityProvider value={IDENTIFIED}>
        <RunningChangeScreen />
      </PopIdentityProvider>,
      { fetch: createStubFetch(routes({})), route: '/pop/running-change' },
    );

    expect(await screen.findByText(t.header.workOrderMissing)).toBeInTheDocument();
    expect(screen.getByText(t.current.noWorkOrder)).toBeInTheDocument();
  });

  it('머리줄에 [작업으로 돌아가기]를 두지 않는다', async () => {
    renderWithProviders(
      <PopIdentityProvider value={IDENTIFIED}>
        <RunningChangeScreen />
      </PopIdentityProvider>,
      { fetch: createStubFetch(routes({})), route: ENTRY_ROUTE },
    );

    await screen.findByRole('heading', { name: t.title });
    expect(screen.queryByText(`W/O ${String(WORK_ORDER_ID)}`)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '생산 작업으로' })).not.toBeInTheDocument();
  });

  it('작업지시 없이 들어오면 [생산 작업으로]를 두지 않는다', async () => {
    renderWithProviders(
      <PopIdentityProvider value={IDENTIFIED}>
        <RunningChangeScreen />
      </PopIdentityProvider>,
      { fetch: createStubFetch(routes({})), route: '/pop/running-change' },
    );

    expect(await screen.findByText(t.header.workOrderMissing)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '생산 작업으로' })).not.toBeInTheDocument();
  });

  it('세션이 없어도 화면은 서고 그 사실을 본문이 말한다', async () => {
    renderScreen({ noSession: true });

    expect(await screen.findByText(t.current.moldNoSession)).toBeInTheDocument();
    expect(screen.queryByText('세션 없음')).not.toBeInTheDocument();
  });

  it('교체 사유를 받아 오면 고를 수 있다', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByLabelText(t.replace.reasonLabel)).toBeEnabled();
    });
    expect(screen.queryByText(t.replace.reasonEmpty)).not.toBeInTheDocument();
  });

  it('고객이 아직 채우지 않았으면 잠그고 그 사실을 말한다', async () => {
    renderScreen({ noChangeReasons: true });

    expect(await screen.findByText(t.replace.reasonEmpty)).toBeInTheDocument();
    expect(screen.getByLabelText(t.replace.reasonLabel)).toBeDisabled();
  });
});

describe('러닝체인지 화면 — 수량 키패드', () => {
  it('키패드가 화면에 늘 서 있고, 누른 값이 수량 칸에 곧바로 들어간다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const qty = await screen.findByRole('textbox', { name: t.replace.qtyLabel });
    const pad = screen.getByRole('group', { name: messages.popUniform.keypad.region });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(pad).getByRole('button', { name: '7' }));

    expect(qty).toHaveValue('7');
  });

  it('수량 칸을 누르고 키보드로 쳐도 같은 규칙으로 들어간다', async () => {
    const user = userEvent.setup();
    renderScreen();

    const qty = await screen.findByRole('textbox', { name: t.replace.qtyLabel });
    await user.click(qty);
    await user.keyboard('0a15');
    expect(qty).toHaveValue('15');

    await user.keyboard('{Backspace}');
    expect(qty).toHaveValue('1');
  });
});

describe('러닝체인지 화면 — 단말 게이팅', () => {
  it('플래그가 열려 있으면 등록이 열린다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await fillReplacement(user);

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it('플래그가 닫혀 있으면 막고 「권한이 없다」고 말한다', async () => {
    renderScreen({ canInputMaterial: false });

    expect(await screen.findByText(DENIED_TEXT)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('이 공정의 구성 행이 아예 없으면 닫힌 것과 같이 다룬다', async () => {
    renderScreen({ noProcessRow: true });

    expect(await screen.findByText(DENIED_TEXT)).toBeInTheDocument();
  });

  it('게이팅 조회가 실패하면 다른 문장과 다시 시도 경로를 준다', async () => {
    renderScreen({ gateFails: true });

    expect(await screen.findByText(t.disabled.unavailable)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.retry })).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('단말을 모르면 사유를 말하고 막는다', async () => {
    renderScreen({}, { terminalId: null, processes: null, equipment: null, workerNo: WORKER_NO });

    expect(await screen.findByText(UNIDENTIFIED_TEXT)).toBeInTheDocument();
  });

  it('사번을 모르면 맨 위 공용 띠로 말하고 막는다', async () => {
    renderScreen(
      {},
      {
        terminalId: TERMINAL_ID,
        processes: [{ processId: PROCESS_ID }],
        equipment: null,
        workerNo: null,
      },
    );

    expect(await screen.findByText(messages.popChrome.workerMissing)).toBeInTheDocument();
    expect(
      screen.queryByText(
        '사번이 확인되지 않아 교체를 등록할 수 없습니다. 사번 인증을 먼저 하세요.',
      ),
    ).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });
});

describe('러닝체인지 화면 — 교체 대상 모집단', () => {
  it('고를 수 있는 것은 현재 투입에 선 줄뿐이다', async () => {
    const user = userEvent.setup();
    renderScreen({
      inputs: [
        makeConsumption(),
        makeConsumption({ materialConsumptionId: 55009, lotId: makeLot().lotId }),
      ],
    });

    await screen.findByText(OLD_LOT_NO);
    await user.click(screen.getByLabelText(t.replace.targetLabel));

    const names = (await screen.findAllByRole('option')).map((option) => option.textContent ?? '');
    expect(names).toHaveLength(2);
    expect(names[0]).toContain(OLD_LOT_NO);
    expect(names[1]).toContain(NEW_LOT_NO);
  });

  it('현재 투입은 투입일시로 줄 세우고 정렬을 바꿀 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen({
      inputs: [
        makeConsumption({ occurredAt: '2026-09-02T09:12:00+07:00' }),
        makeConsumption({
          materialConsumptionId: 55009,
          lotId: makeLot().lotId,
          occurredAt: '2026-09-03T10:30:00+07:00',
        }),
      ],
    });

    await screen.findByText(OLD_LOT_NO);
    const lots = (): string[] =>
      within(screen.getByRole('list', { name: t.panes.current }))
        .getAllByRole('listitem')
        .map((row) => row.textContent ?? '');

    expect(lots()[0]).toContain(NEW_LOT_NO);
    expect(lots()[0]).toContain('09-03 10:30');
    expect(lots()[1]).toContain(OLD_LOT_NO);

    await user.click(
      screen.getByRole('button', { name: new RegExp(messages.popUniform.order.newest) }),
    );

    expect(lots()[0]).toContain(OLD_LOT_NO);
    expect(lots()[0]).toContain('09-02 09:12');
  });

  it('보류 칩을 공통코드 표시명으로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({ heldPart: true });

    await screen.findByText(OLD_LOT_NO);
    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);

    expect(await screen.findByText(LOT_STATUS_VALUE.codeName)).toBeInTheDocument();
    expect(screen.queryByText(LOT_STATUS_VALUE.code)).not.toBeInTheDocument();
  });

  it('미사용으로 바뀐 상태도 표시명으로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({ heldPart: true, inactiveLotStatus: true });

    await screen.findByText(OLD_LOT_NO);
    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);

    expect(await screen.findByText(LOT_STATUS_VALUE.codeName)).toBeInTheDocument();
  });

  it('표시명을 못 받으면 코드와 함께 표시명이 없다고 적는다', async () => {
    const user = userEvent.setup();
    renderScreen({ heldPart: true, noLotStatuses: true });

    await screen.findByText(OLD_LOT_NO);
    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);

    expect(
      await screen.findByText(t.replace.statusUnknown(LOT_STATUS_VALUE.code)),
    ).toBeInTheDocument();
  });

  it('읽은 코드가 곧 LOT 번호면 번호를 한 번만 적는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByText(OLD_LOT_NO);
    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);

    expect(await screen.findByText(t.replace.partLabel)).toBeInTheDocument();
    expect(screen.queryByText(/→/)).not.toBeInTheDocument();
  });

  it('부분 검색으로 다른 번호가 걸리면 읽은 코드와 찾은 번호를 함께 적는다', async () => {
    const user = userEvent.setup();
    renderScreen({ partialOnly: true });

    await screen.findByText(OLD_LOT_NO);
    await user.type(screen.getByLabelText(t.scan.label), 'EXT-0031{Enter}');

    expect(
      await screen.findByText(t.scan.outcomes.partResolved('EXT-0031', NEW_LOT_NO)),
    ).toBeInTheDocument();
  });

  it('현재 투입이 비면 고를 것이 없고 등록도 막힌다', async () => {
    renderScreen({ inputs: [] });

    expect(await screen.findByText(t.current.empty)).toBeInTheDocument();
    expect(screen.getByLabelText(t.replace.targetLabel)).toBeDisabled();
    expect(submitButton()).toBeDisabled();
  });
});

describe('러닝체인지 화면 — 교체 등록', () => {
  it('교체 대상을 고르기 전에는 등록이 막힌다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByText(OLD_LOT_NO);
    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);
    await screen.findByText(t.replace.partLabel);

    expect(screen.getByRole('combobox', { name: t.replace.targetLabel })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(submitButton()).toBeDisabled();
  });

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

  it('담자마자 성공을 말하고 미전송 건수를 헤더가 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({ writeStatus: 500 });

    await fillReplacement(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.replace.done)).toBeInTheDocument();
  });

  it('단말 권한으로 서버가 거부하면(401) 서버 문구를 그대로 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({
      writeStatus: 401,
      writeBody: {
        errors: [
          {
            scope: 'screen',
            code: 'PERMISSION_DENIED',
            message:
              '이 단말에는 이 W/O 공정의 자재 투입 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「자재 투입」을 켜세요.',
          },
        ],
      },
    });

    await fillReplacement(user);
    await user.click(submitButton());

    expect(
      await screen.findByText(
        '이 단말에는 이 W/O 공정의 자재 투입 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「자재 투입」을 켜세요.',
        { exact: false },
      ),
    ).toBeInTheDocument();
  });

  it('서버가 거부하면 그 사유를 낸다', async () => {
    const user = userEvent.setup();
    renderScreen({ writeStatus: 400 });

    await fillReplacement(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.replace.rejected)).toBeInTheDocument();
  });

  it('서버에 닿지 못하면 미전송 건수가 헤더에 선다', async () => {
    const user = userEvent.setup();
    renderScreen({ writeFails: true });

    await fillReplacement(user);
    await user.click(submitButton());

    expect(await screen.findByText(t.header.unsynced(1))).toBeInTheDocument();
  });

  it('다시 읽기 시작하면 지난 회차의 거부 배너가 사라진다', async () => {
    const user = userEvent.setup();
    renderScreen({ writeStatus: 400 });

    await fillReplacement(user);
    await user.click(submitButton());
    expect(await screen.findByText(t.replace.rejected)).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);

    await waitFor(() => {
      expect(screen.queryByText(t.replace.rejected)).not.toBeInTheDocument();
    });
  });

  it('다시 읽어 집지 못하면 앞서 담은 부품이 남지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.type(screen.getByLabelText(t.scan.label), `${NEW_LOT_NO}{Enter}`);
    await screen.findByText(t.replace.partLabel);

    await user.type(screen.getByLabelText(t.scan.label), 'LOT-SAMPLE-NONE{Enter}');
    await screen.findByText(t.scan.outcomes.notFound);

    expect(screen.queryByText(t.replace.partLabel)).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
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
});

describe('러닝체인지 화면 — 공정이 여럿인 단말', () => {
  const OTHER_PROCESS_ID = PROCESS_ID + 1;
  const MULTI: PopIdentity = {
    ...IDENTIFIED,
    processes: [{ processId: OTHER_PROCESS_ID }, { processId: PROCESS_ID }],
  };
  const rows = (canInputMaterial: boolean) => [
    { processId: OTHER_PROCESS_ID, processName: '합성 조립', canInputMaterial: !canInputMaterial },
    { processId: PROCESS_ID, processName: '합성 사출', canInputMaterial },
  ];
  const workOrderProcess = { processId: PROCESS_ID, processName: '합성 사출' };

  it('W/O 의 공정으로 판정해 등록이 열린다', async () => {
    const user = userEvent.setup();
    renderScreen({ processRows: rows(true), workOrderProcess }, MULTI);
    await fillReplacement(user);

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  });

  it('작업지시를 읽지 못하면(401) 원인·조치 아래에 서버 이유를 덧붙인다', async () => {
    const reason = '단말 인증 범위 밖입니다.';
    renderWithProviders(
      <PopIdentityProvider value={MULTI}>
        <RunningChangeScreen />
      </PopIdentityProvider>,
      {
        fetch: createStubFetch([
          {
            match: (request) =>
              request.method === 'GET' &&
              pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
            respond: () =>
              jsonResponse(
                { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: reason }] },
                { status: 401 },
              ),
          },
          ...routes({ processRows: rows(true) }),
        ]),
        route: ENTRY_ROUTE,
      },
    );

    expect(
      await screen.findByText(popGateUnidentifiedText(t.disabled.unidentified, reason)),
    ).toBeInTheDocument();
  });

  it('W/O 공정의 자재 투입이 꺼져 있으면 공정 이름과 켜는 곳을 말하며 막는다', async () => {
    renderScreen({ processRows: rows(false), workOrderProcess }, MULTI);

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial')),
    ).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });
});
