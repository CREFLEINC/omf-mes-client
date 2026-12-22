import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { ReworkResultRegisterScreen } from './screen';
import { popGateDeniedText } from '../../patterns/pop-process-gate';

const t = messages.reworkResultRegister;

const TERMINAL_ID = 7001;
const PROCESS_ID = 3001;
const NONCONFORMANCE_ID = 9001;

const WORK_ORDER = {
  workOrderId: 8801,
  workOrderNo: 'SYN-WO-R012',
  productionPlanId: 4001,
  routingOperationId: 3001,
  itemId: 5001,
  itemCode: 'SYN-FG-1001',
  orderQty: 160,
  uomId: 11,
  workOrderTypeCode: 'REWORK',
  statusCode: 'SYN_RELEASED',
  priorityNo: 1,
  reworkSourceNonconformanceId: NONCONFORMANCE_ID,
  reworkSourceLotId: 6001,
  reworkSourceWorkOrderId: 8800,
};

let uomQuery: URLSearchParams | null = null;

let plannedRows: (typeof WORK_ORDER)[] = [];

let releasedTotal = 1;

const productionLot = (lotId: number, lotNo: string) => ({
  lotId,
  lotNo,
  initialQty: 80,
  uomId: 11,
  sourceTypeCode: 'WORK_ORDER',
  sourceId: WORK_ORDER.workOrderId,
  lifecycleStatusCode: 'WAITING',
});

let productionLots: ReturnType<typeof productionLot>[] = [];
let productionLotsFail = false;

const stubFetch: StubFetch = async (request) => {
  const url = new URL(request.url);

  if (url.pathname === '/production/work-orders') {
    const planned = url.searchParams.get('statusCode') === 'PLANNED';

    if (planned) {
      return jsonResponse({
        items: plannedRows,
        page: { page: 1, size: 20, total: plannedRows.length },
      });
    }

    const page = Number(url.searchParams.get('page') ?? '1');

    return jsonResponse({
      items: [
        page === 1 ? WORK_ORDER : { ...WORK_ORDER, workOrderId: 8899, workOrderNo: 'SYN-WO-R099' },
      ],
      page: { page, size: 20, total: releasedTotal },
    });
  }

  if (url.pathname === `/quality/nonconformances/${String(NONCONFORMANCE_ID)}`) {
    return jsonResponse({
      nonconformanceId: NONCONFORMANCE_ID,
      nonconformanceNo: 'SYN-NC-0071',
      description: '합성 외관 결함',
    });
  }

  if (
    url.pathname === `/quality/nonconformances/${String(NONCONFORMANCE_ID)}/disposition-decisions`
  ) {
    return jsonResponse({
      items: [
        {
          dispositionDecisionId: 1,
          dispositionTypeCode: 'REWORK',
          decisionQty: 160,
          uomId: 11,
          decidedBy: 900001,
          decidedAt: '2026-08-07T09:12:00+09:00',
          followUpQty: 0,
        },
      ],
      page: { page: 1, size: 20, total: 1 },
    });
  }

  if (url.pathname === '/trace/lots') {
    if (productionLotsFail) return jsonResponse({}, { status: 500 });

    return jsonResponse({
      items: productionLots,
      page: { page: 1, size: 200, total: productionLots.length },
    });
  }

  if (url.pathname === '/trace/lots/6001') {
    return jsonResponse({
      lot: {
        lotId: 6001,
        lotNo: 'SYN-LOT-0288',
        itemId: 5001,
        lotTypeCode: 'PRODUCT',
        plantId: 1,
        initialQty: 160,
        uomId: 11,
        statusCode: 'NORMAL',
        held: false,
      },
    });
  }

  if (url.pathname === '/mdm/uoms') {
    uomQuery = url.searchParams;

    return jsonResponse({
      items: [
        { uomId: 11, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true },
        { uomId: 12, uomCode: 'KG', uomName: '킬로그램', decimalScale: 3, isActive: true },
      ],
      page: { page: 1, size: 200, total: 2 },
    });
  }

  if (url.pathname === `/mdm/terminals/${String(TERMINAL_ID)}/processes`) {
    return jsonResponse({
      items: [{ processId: PROCESS_ID, canInputResult: true }],
      page: { page: 1, size: 20, total: 1 },
    });
  }

  if (url.pathname === '/quality/defect-codes') {
    return jsonResponse({
      items: [{ defectCodeId: 31, defectCode: 'D-SCR', defectName: '스크래치' }],
      page: { page: 1, size: 100, total: 1 },
    });
  }

  throw new Error(`스텁에 없는 요청입니다: ${url.pathname}`);
};

const renderScreen = (workerNo: string | null = '100027', route = '/pop/rework-results') => {
  const rendered = renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: TERMINAL_ID,
        processes: [{ processId: PROCESS_ID }],
        equipment: null,
        workerNo,
      }}
    >
      <ReworkResultRegisterScreen />
    </PopIdentityProvider>,
    { fetch: stubFetch, route },
  );

  return { ...rendered, user: userEvent.setup() };
};

const renderWithFractionalUom = () => {
  const rendered = renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: TERMINAL_ID,
        processes: [{ processId: PROCESS_ID }],
        equipment: null,
        workerNo: '100027',
      }}
    >
      <ReworkResultRegisterScreen />
    </PopIdentityProvider>,
    {
      fetch: async (request) => {
        const url = new URL(request.url);

        if (url.pathname === '/production/work-orders') {
          if (url.searchParams.get('statusCode') === 'PLANNED') {
            return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
          }

          return jsonResponse({
            items: [{ ...WORK_ORDER, uomId: 12 }],
            page: { page: 1, size: 20, total: 1 },
          });
        }

        return stubFetch(request);
      },
      route: '/pop/rework-results',
    },
  );

  return { ...rendered, user: userEvent.setup() };
};

const renderWithoutDisposition = () => {
  const rendered = renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: TERMINAL_ID,
        processes: [{ processId: PROCESS_ID }],
        equipment: null,
        workerNo: '100027',
      }}
    >
      <ReworkResultRegisterScreen />
    </PopIdentityProvider>,
    {
      fetch: async (request) => {
        const url = new URL(request.url);

        if (
          url.pathname ===
          `/quality/nonconformances/${String(NONCONFORMANCE_ID)}/disposition-decisions`
        ) {
          return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
        }

        return stubFetch(request);
      },
      route: '/pop/rework-results',
    },
  );

  return { ...rendered, user: userEvent.setup() };
};

const pickWorkOrder = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: new RegExp(WORK_ORDER.workOrderNo) }));
  await screen.findByRole('list', { name: t.steps.label });
};

const goDefectStep = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => expect(screen.getByRole('button', { name: t.confirm })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: t.confirm }));
  await screen.findByLabelText(t.quantities.defectQty);
};

const key = (name: string) => screen.getByRole('button', { name });

describe('ReworkResultRegisterScreen — 본문 통일 시안(#295)', () => {
  afterEach(() => {
    plannedRows = [];
    releasedTotal = 1;
  });

  it('주소의 workOrderId 로 그 재작업 W/O 를 고른 채로 연다', async () => {
    renderScreen('100027', `/pop/rework-results?workOrderId=${String(WORK_ORDER.workOrderId)}`);

    await screen.findByRole('list', { name: t.steps.label });
    expect(
      screen.getByRole('button', { name: new RegExp(WORK_ORDER.workOrderNo) }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('배포 전 지시는 표식과 함께 보이되 고를 수 없다', async () => {
    plannedRows = [
      { ...WORK_ORDER, workOrderId: 8802, workOrderNo: 'SYN-WO-R013', statusCode: 'PLANNED' },
    ];
    const { user } = renderScreen();

    expect(await screen.findByText('SYN-WO-R013')).toBeInTheDocument();
    expect(screen.getByText(t.notReleased)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /SYN-WO-R013/ })).toBeNull();
    expect(screen.getByRole('button', { name: /SYN-WO-R012/ })).toBeEnabled();

    await user.click(screen.getByText(t.notReleased));

    expect(screen.getByText(t.pickTitle)).toBeInTheDocument();
  });

  it('배포 전 줄은 배포된 줄을 모두 불러온 뒤 맨 끝에 이어 보인다', async () => {
    releasedTotal = 1;
    plannedRows = [
      { ...WORK_ORDER, workOrderId: 8802, workOrderNo: 'SYN-WO-R013', statusCode: 'PLANNED' },
    ];
    renderScreen();

    const planned = await screen.findByText('SYN-WO-R013');
    const released = screen.getByText(WORK_ORDER.workOrderNo);
    expect(released.compareDocumentPosition(planned)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('배포된 줄이 더 남아 있으면 배포 전 줄을 아직 섞지 않는다', async () => {
    releasedTotal = 120;
    plannedRows = [
      { ...WORK_ORDER, workOrderId: 8802, workOrderNo: 'SYN-WO-R013', statusCode: 'PLANNED' },
    ];
    renderScreen();

    expect(await screen.findByText(WORK_ORDER.workOrderNo)).toBeInTheDocument();
    expect(screen.queryByText('SYN-WO-R013')).toBeNull();
  });

  it('사번을 모르면 맨 위 공용 띠로 말하고 저장이 잠긴다', async () => {
    const { user } = renderScreen(null);
    await pickWorkOrder(user);

    expect(await screen.findByText(messages.popChrome.workerMissing)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();
  });

  it('미전송 건이 없으면 미전송 표시가 없다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    expect(screen.queryByText(t.pending(0))).not.toBeInTheDocument();
  });

  it('고르기 전에는 가운데가 빈 화면, 고른 뒤에도 목록이 남고 고른 줄이 표시된다', async () => {
    const { user } = renderScreen();

    expect(await screen.findByRole('heading', { name: t.workOrders })).toBeInTheDocument();
    expect(screen.getByText(t.pickTitle)).toBeInTheDocument();
    expect(key('7')).toBeDisabled();

    await pickWorkOrder(user);

    expect(screen.getByRole('heading', { name: t.workOrders })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /SYN-WO-R012/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(t.pickTitle)).toBeNull();
  });

  it('고른 W/O 를 한 번 더 누르면 선택이 풀리고 가운데가 빈 화면으로 돌아간다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);
    const row = screen.getByRole('button', { name: /SYN-WO-R012/ });
    expect(row).toHaveAttribute('aria-pressed', 'true');

    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(t.pickTitle)).toBeInTheDocument();
  });

  it('정보 띠가 기존 LOT 번호 · 처분 · 근거 세 줄로 선다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await screen.findByText(t.sourceLotValue('SYN-LOT-0288', '160', 'EA'));
    const band = screen.getByRole('group', { name: t.workOrders });
    expect(band).toHaveTextContent(t.nonconformanceValue('SYN-NC-0071', '합성 외관 결함'));
    expect(band).toHaveTextContent(t.dispositionValue('160', 'EA', '08-07'));
    expect(band).not.toHaveTextContent('6001');
  });

  it('① [확인]으로 ②에 가고, [이전]·단계 줄로 돌아가도 값이 남는다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    expect(screen.getByLabelText(t.quantities.goodQty)).toBeInTheDocument();
    expect(screen.getByLabelText(t.quantities.holdQty)).toBeInTheDocument();
    expect(screen.getByLabelText(t.quantities.scrapQty)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.quantities.defectQty)).toBeNull();
    expect(screen.getByRole('button', { name: t.reset })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.save })).toBeNull();
    expect(screen.queryByRole('button', { name: t.prev })).toBeNull();
    expect(screen.queryByRole('button', { name: /^불량 등록/ })).toBeNull();

    await user.click(key('7'));
    await goDefectStep(user);

    expect(screen.queryByLabelText(t.quantities.goodQty)).toBeNull();
    expect(screen.getByLabelText(t.defectCode)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.save })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.confirm })).toBeNull();
    expect(screen.queryByRole('button', { name: t.reset })).toBeNull();
    await user.click(key('3'));
    expect(screen.getByLabelText(t.quantities.defectQty)).toHaveValue('3');

    await user.click(screen.getByRole('button', { name: t.prev }));
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('7');

    await goDefectStep(user);
    expect(screen.getByLabelText(t.quantities.defectQty)).toHaveValue('3');
    await user.click(
      within(screen.getByRole('list', { name: t.steps.label })).getByRole('button', {
        name: new RegExp(t.steps.input),
      }),
    );
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('7');
  });

  it('단계 줄로 ②에 앞질러 갈 수 없다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);
    await user.click(key('7'));

    const flow = screen.getByRole('list', { name: t.steps.label });
    expect(within(flow).queryByRole('button')).toBeNull();
    await user.click(within(flow).getByText(t.steps.defect));
    expect(screen.queryByLabelText(t.quantities.defectQty)).toBeNull();
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('7');
  });

  it('[확인]은 저장하지 않고, [실적 저장]이 불량 수량까지 실어 한 번 보낸다', async () => {
    const posts: Record<string, unknown>[] = [];
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (request.method === 'POST') {
            posts.push((await request.clone().json()) as Record<string, unknown>);
            return jsonResponse({ productionResultId: 1 }, { status: 201 });
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);

    await goDefectStep(user);
    expect(posts).toHaveLength(0);
    expect(screen.getByRole('button', { name: t.save })).toBeDisabled();

    await user.click(key('4'));
    await user.click(screen.getByLabelText(new RegExp(`^${t.defectCode}`)));
    await user.click(await screen.findByRole('option', { name: /D-SCR/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ workOrderId: WORK_ORDER.workOrderId, defectQty: 4 });
    globalThis.localStorage.clear();
  });

  it('키패드는 고른 칸에 숫자를 넣는다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await user.click(key('7'));
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('7');

    await user.click(screen.getByLabelText(t.quantities.holdQty));
    await user.click(key('3'));

    expect(screen.getByLabelText(t.quantities.holdQty)).toHaveValue('3');
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('7');

    await user.click(screen.getByRole('button', { name: messages.popUniform.keypad.clearAll }));
    expect(screen.getByLabelText(t.quantities.holdQty)).toHaveValue('');
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('7');
  });

  it('키보드로 친 수량이 칸에 들어간다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await user.type(screen.getByLabelText(t.quantities.goodQty), '01a2.5');

    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('125');
  });

  it('개 단위에는 소수점 키가 꺼져 있다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    expect(key('.')).toBeDisabled();
  });

  it('소수를 받는 단위에는 소수점 키가 켜진다', async () => {
    const { user } = renderWithFractionalUom();
    await pickWorkOrder(user);

    await waitFor(() => {
      expect(key('.')).toBeEnabled();
    });
  });

  it('수량 칸에 단위가 붙고 합계가 칩으로 든다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await screen.findByText(t.keypad.unit('EA'));
    expect(document.querySelectorAll('.pu-unit')).toHaveLength(3);
    await waitFor(() => {
      expect(screen.getByText(`${t.total} 0 / 160`)).toBeInTheDocument();
    });
  });

  it('합계에 따라 안내 줄이 바뀌고 넘치면 [확인]·저장이 잠긴다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    expect(screen.queryByText('실적을 입력해 주세요.')).toBeNull();

    await user.click(key('5'));
    expect(await screen.findByText(t.partial(155, 'EA'))).toBeInTheDocument();
    expect(screen.getByText(t.progressValue('5', '160', 'EA'))).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.quantities.goodQty), '00');
    expect(await screen.findByText(t.exceeded(160, 'EA'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();

    await user.clear(screen.getByLabelText(t.quantities.goodQty));
    await user.type(screen.getByLabelText(t.quantities.goodQty), '150');
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.type(screen.getByLabelText(t.quantities.defectQty), '20');
    expect(await screen.findByText(t.exceeded(160, 'EA'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.save })).toBeDisabled();
  });

  it('처분이 없으면 넣는 대로 넘침으로 막힌다', async () => {
    const { user } = renderWithoutDisposition();
    await pickWorkOrder(user);

    await user.click(key('7'));

    expect(await screen.findByText(t.exceeded(0, 'EA'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();
  });

  it('입력이 없으면 「입력 초기화」가 잠기고 수량을 치면 열린다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    const resetButton = () => screen.getByRole('button', { name: t.reset });

    expect(resetButton()).toBeDisabled();

    await user.click(key('7'));
    expect(resetButton()).toBeEnabled();

    await user.click(resetButton());
    expect(resetButton()).toBeDisabled();
    expect(screen.getByLabelText(t.quantities.goodQty)).toHaveValue('');
  });

  it('불량이 있으면 불량 코드를 골라야 저장이 열린다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);
    await goDefectStep(user);

    await user.type(screen.getByLabelText(t.quantities.defectQty), '3');

    expect(screen.getByRole('button', { name: t.save })).toBeDisabled();
    const codeField = () => screen.getByLabelText(new RegExp(`^${t.defectCode}`));
    expect(codeField().closest('.pu-field')?.querySelector('.req')).not.toBeNull();
    expect(codeField()).toHaveAttribute('aria-invalid', 'true');

    await user.click(codeField());
    await user.click(await screen.findByRole('option', { name: /D-SCR/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.save })).toBeEnabled();
    });
    expect(codeField()).not.toHaveAttribute('aria-invalid');
  });

  it('불량 코드를 불러오지 못하면 사정을 말하고 코드 없이도 저장이 열린다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (new URL(request.url).pathname === '/quality/defect-codes') {
            return jsonResponse({ title: 'down' }, { status: 500 });
          }

          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);
    await goDefectStep(user);

    expect(await screen.findByText(t.defectCodeLoadFailed)).toBeInTheDocument();
    await user.type(screen.getByLabelText(t.quantities.defectQty), '3');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.save })).toBeEnabled();
    });
  });

  it('단위 조회가 상한을 실어 첫 쪽에서 잘리지 않는다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await waitFor(() => {
      expect(uomQuery).not.toBeNull();
    });

    expect(Number(uomQuery?.get('size'))).toBeGreaterThanOrEqual(100);
  });

  it('저장하면 저장 단추가 잠긴다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await user.click(key('5'));
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeDisabled());
  });

  it('저장이 서버에 닿으면 목록을 다시 읽고, 입력 초기화 때 줄어든 잔량을 보인다', async () => {
    globalThis.localStorage.clear();
    let followUpQty = 0;
    let openListCalls = 0;
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          if (request.method === 'POST' && url.pathname === '/production/production-results') {
            const body = (await request.clone().json()) as { goodQty: number };
            followUpQty += body.goodQty;
            return jsonResponse({ productionResultId: 1 }, { status: 201 });
          }
          if (
            url.pathname ===
            `/quality/nonconformances/${String(NONCONFORMANCE_ID)}/disposition-decisions`
          ) {
            return jsonResponse({
              items: [
                {
                  dispositionDecisionId: 1,
                  dispositionTypeCode: 'REWORK',
                  decisionQty: 160,
                  uomId: 11,
                  decidedBy: 900001,
                  decidedAt: '2026-08-07T09:12:00+09:00',
                  followUpQty,
                },
              ],
              page: { page: 1, size: 20, total: 1 },
            });
          }
          if (
            url.pathname === '/production/work-orders' &&
            url.searchParams.get('open') === 'true'
          ) {
            openListCalls += 1;
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);
    await user.click(key('5'));
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    const listCallsBeforeSave = openListCalls;
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(followUpQty).toBe(5));
    await waitFor(() => expect(openListCalls).toBeGreaterThan(listCallsBeforeSave));
    expect(screen.getByText(`${t.total} 5 / 160`)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.prev }));
    await user.click(screen.getByRole('button', { name: t.reset }));

    expect(await screen.findByText(`${t.total} 0 / 155`)).toBeInTheDocument();
    globalThis.localStorage.clear();
  });
});

describe('ReworkResultRegisterScreen — 공정이 여럿인 단말', () => {
  const OTHER_PROCESS_ID = PROCESS_ID + 1;
  const renderMulti = (canInputResult: boolean) => {
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: OTHER_PROCESS_ID }, { processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          if (url.pathname === `/mdm/terminals/${String(TERMINAL_ID)}/processes`) {
            return jsonResponse({
              items: [
                {
                  processId: OTHER_PROCESS_ID,
                  processName: '합성 조립',
                  canInputResult: !canInputResult,
                },
                { processId: PROCESS_ID, processName: '합성 재작업', canInputResult },
              ],
            });
          }
          if (url.pathname === '/production/work-orders') {
            if (url.searchParams.get('statusCode') === 'PLANNED') {
              return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
            }
            return jsonResponse({
              items: [{ ...WORK_ORDER, processId: PROCESS_ID, processName: '합성 재작업' }],
              page: { page: 1, size: 20, total: 1 },
            });
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    return user;
  };

  it('고르기 전에는 막는 문구를 내지 않는다', async () => {
    renderMulti(false);

    await screen.findByText(WORK_ORDER.workOrderNo);
    expect(screen.queryByText(t.gateUnidentified)).toBeNull();
    expect(
      screen.queryByText(popGateDeniedText({ processName: '합성 재작업' }, 'canInputResult')),
    ).toBeNull();
  });

  it('고른 W/O 의 공정으로 판정해 저장이 열린다', async () => {
    const user = renderMulti(true);
    await pickWorkOrder(user);

    await user.type(await screen.findByLabelText(t.quantities.goodQty), '3');
    await goDefectStep(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.save })).toBeEnabled();
    });
    expect(screen.queryByText(t.gateUnidentified)).toBeNull();
  });

  it('고른 W/O 공정의 실적 입력이 꺼져 있으면 공정 이름과 켜는 곳을 말하며 막는다', async () => {
    const user = renderMulti(false);
    await pickWorkOrder(user);

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 재작업' }, 'canInputResult')),
    ).toBeInTheDocument();
    await user.type(await screen.findByLabelText(t.quantities.goodQty), '3');
    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();
  });
});

describe('ReworkResultRegisterScreen — 서버 거부', () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('단말 권한으로 서버가 거부하면(401) 서버 문구를 그대로 보인다', async () => {
    const message =
      '이 단말에는 이 W/O 공정의 실적 입력 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「실적 입력」을 켜세요.';
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (
            request.method === 'POST' &&
            new URL(request.url).pathname === '/production/production-results'
          ) {
            return jsonResponse(
              { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message }] },
              { status: 401 },
            );
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);
    await user.type(await screen.findByLabelText(t.quantities.goodQty), '3');
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.save }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(t.rejected)).toBeInTheDocument();
  });

  it('US3-2 최종 마감된 작업지시 실적 거절(400 STATE_LOCKED)은 서버 문구를 그대로 보인다', async () => {
    const message = '자재 정산을 마친 작업지시라 실적을 등록할 수 없습니다';
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (
            request.method === 'POST' &&
            new URL(request.url).pathname === '/production/production-results'
          ) {
            return jsonResponse(
              {
                errors: [{ scope: 'field', field: 'workOrderId', code: 'STATE_LOCKED', message }],
              },
              { status: 400 },
            );
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);
    await user.type(await screen.findByLabelText(t.quantities.goodQty), '3');
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.save }));

    expect(await screen.findByText(message, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(t.rejected)).toBeInTheDocument();
  });

  it('서버가 이유 없이 거부하면(404) 일반 문구 대신 할 일을 말한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (
            request.method === 'POST' &&
            new URL(request.url).pathname === '/production/production-results'
          ) {
            return jsonResponse({ message: 'Not Found' }, { status: 404 });
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);
    await user.type(await screen.findByLabelText(t.quantities.goodQty), '3');
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.save }));

    expect(await screen.findByText(t.rejectedHint)).toBeInTheDocument();
    expect(screen.queryByText(/Not Found/)).toBeNull();
    expect(screen.getByText(t.rejected)).toBeInTheDocument();
  });

  it('목록 조회가 단말 권한(401)으로 거부되면 「불러오지 못했다」와 서버 문구를 함께 보인다', async () => {
    const message = '단말 인증 범위 밖입니다.';
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          const url = new URL(request.url);
          if (
            url.pathname === '/production/work-orders' &&
            url.searchParams.get('statusCode') === 'PLANNED'
          ) {
            return jsonResponse(
              { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message }] },
              { status: 401 },
            );
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(t.loadError)).toBeInTheDocument();
  });
});

describe('ReworkResultRegisterScreen — OQC 불합격 재작업이 나눈 불량 LOT', () => {
  const saveWith = async (
    reworkSplit: Record<string, unknown> | null,
    extra: (request: Request) => Promise<Response | null> = () => Promise.resolve(null),
  ) => {
    globalThis.localStorage.clear();
    const user = userEvent.setup();
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (
            request.method === 'POST' &&
            new URL(request.url).pathname === '/production/production-results'
          ) {
            return jsonResponse({ productionResultId: 1, reworkSplit }, { status: 201 });
          }
          return (await extra(request)) ?? stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );
    await pickWorkOrder(user);
    await user.type(await screen.findByLabelText(t.quantities.goodQty), '3');
    await goDefectStep(user);
    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.save }));
    return user;
  };

  afterEach(() => {
    globalThis.localStorage.clear();
    delete window.pop;
  });

  const SPLIT = {
    lotId: 6101,
    lotNo: 'P00000120261217000001-S1',
    qty: 2,
    nonconformanceNo: 'NC-20261217-0002',
  };

  const labelRoutes = (issueStatus = 201) => {
    const sent: { path: string; body: unknown }[] = [];
    const handle = async (request: Request): Promise<Response | null> => {
      const path = new URL(request.url).pathname;
      if (path === '/app/printers') {
        return jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
            },
          ],
        });
      }
      if (path === '/mdm/code-values') {
        return jsonResponse({
          items: [
            {
              codeValueId: 1,
              codeGroupId: 9,
              code: 'DAMAGED',
              codeName: '라벨 손상',
              displayOrder: 1,
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        });
      }
      if (request.method === 'POST' && path === '/app/document-issues') {
        sent.push({ path, body: await request.clone().json() });
        return issueStatus === 201
          ? jsonResponse(
              {
                items: [
                  {
                    documentIssueLogId: 701,
                    documentTypeCode: 'PRODUCTION_LOT_LABEL',
                    target: { targetTypeCode: 'LOT', targetId: WORK_ORDER.reworkSourceLotId },
                    lotId: WORK_ORDER.reworkSourceLotId,
                    lotNo: 'P00000120261217000001',
                    issueSeq: 2,
                    issuedBy: 1,
                    issuedByName: '합성',
                    issuedAt: '2026-12-17T10:00:00+09:00',
                    printOutcome: 'PENDING',
                  },
                ],
              },
              { status: 201 },
            )
          : jsonResponse(
              { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '권한 없음' }] },
              { status: issueStatus },
            );
      }
      if (path === '/app/document-issues/701/rendition') {
        sent.push({ path, body: null });
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }
      if (path === '/app/document-issues/701:report-print') {
        sent.push({ path, body: await request.clone().json() });
        return jsonResponse({});
      }
      return null;
    };
    return { sent, handle };
  };

  const shellPrints = () => {
    const saved: string[] = [];
    window.pop = {
      rendition: {
        save: (_bytes: Uint8Array, label: string) => {
          saved.push(label);
          return Promise.resolve('/tmp/x.png');
        },
      },
    } as unknown as typeof window.pop;
    return saved;
  };

  it('나눴으면 사유를 받아 기존 LOT 라벨을 다시 발행하고 서버가 그린 라벨을 인쇄한다', async () => {
    const saved = shellPrints();
    const routes = labelRoutes();
    const user = await saveWith(SPLIT, routes.handle);

    await user.click(await screen.findByRole('button', { name: t.sourceLabel.reissue }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('radio', { name: '라벨 손상' }));
    await user.click(
      within(dialog).getByRole('button', { name: messages.popWorkHistory.bar.reprint }),
    );

    expect(await screen.findByText(t.sourceLabel.printed)).toBeInTheDocument();
    expect(routes.sent.find((each) => each.path === '/app/document-issues')?.body).toEqual({
      documentTypeCode: 'PRODUCTION_LOT_LABEL',
      targets: [
        {
          targetTypeCode: 'LOT',
          targetId: WORK_ORDER.reworkSourceLotId,
          lotId: WORK_ORDER.reworkSourceLotId,
        },
      ],
      reissueReasonCode: 'DAMAGED',
      printerName: 'syn-label-printer',
    });
    expect(routes.sent.map((each) => each.path)).toContain('/app/document-issues/701/rendition');
    expect(saved).toEqual(['P00000120261217000001']);
  });

  it('단말에 라벨 권한이 없으면(403) 그렇다고 말한다', async () => {
    shellPrints();
    const routes = labelRoutes(403);
    const user = await saveWith(SPLIT, routes.handle);

    await user.click(await screen.findByRole('button', { name: t.sourceLabel.reissue }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('radio', { name: '라벨 손상' }));
    await user.click(
      within(dialog).getByRole('button', { name: messages.popWorkHistory.bar.reprint }),
    );

    expect(await screen.findByText(t.sourceLabel.forbidden)).toBeInTheDocument();
  });

  it('새 불량 LOT 으로 나눴으면 LOT 번호 · 수량 · 부적합 번호를 보인다', async () => {
    await saveWith({
      lotId: 6101,
      lotNo: 'P00000120261217000001-S1',
      qty: 2,
      nonconformanceNo: 'NC-20261217-0002',
    });

    expect(await screen.findByText(t.split.title)).toBeInTheDocument();
    expect(
      screen.getByText(t.split.value('P00000120261217000001-S1', '2', 'EA', 'NC-20261217-0002')),
    ).toBeInTheDocument();
  });

  it('기존 LOT 이 통째로 불량이 됐으면 그렇다고 말한다', async () => {
    await saveWith({
      lotId: WORK_ORDER.reworkSourceLotId,
      lotNo: 'P00000120261217000001',
      qty: 3,
      nonconformanceNo: 'NC-20261217-0003',
    });

    expect(await screen.findByText(t.split.wholeTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.split.title)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.sourceLabel.reissue })).not.toBeInTheDocument();
  });

  it('나눈 것이 없으면 안내가 없다', async () => {
    await saveWith(null);

    await waitFor(() => expect(screen.getByRole('button', { name: t.save })).toBeDisabled());
    expect(screen.queryByText(t.split.title)).not.toBeInTheDocument();
    expect(screen.queryByText(t.split.wholeTitle)).not.toBeInTheDocument();
  });
});

describe('ReworkResultRegisterScreen — 양품을 담을 생산 LOT (#2474)', () => {
  afterEach(() => {
    productionLots = [];
    productionLotsFail = false;
    globalThis.localStorage.clear();
  });

  const renderCapturing = () => {
    const posts: Record<string, unknown>[] = [];
    renderWithProviders(
      <PopIdentityProvider
        value={{
          terminalId: TERMINAL_ID,
          processes: [{ processId: PROCESS_ID }],
          equipment: null,
          workerNo: '100027',
        }}
      >
        <ReworkResultRegisterScreen />
      </PopIdentityProvider>,
      {
        fetch: async (request) => {
          if (request.method === 'POST') {
            posts.push((await request.clone().json()) as Record<string, unknown>);
            return jsonResponse({ productionResultId: 1 }, { status: 201 });
          }
          return stubFetch(request);
        },
        route: '/pop/rework-results',
      },
    );

    return { posts, user: userEvent.setup() };
  };

  const lotField = () => screen.findByLabelText(new RegExp(`^${t.goodLot.label}`));

  it('여럿이면 골라야 넘어가고, 고른 LOT 에 양품을 담아 보낸다', async () => {
    productionLots = [productionLot(71, 'SYN-P-0001'), productionLot(72, 'SYN-P-0002')];
    const { posts, user } = renderCapturing();
    await pickWorkOrder(user);
    const field = await lotField();

    await user.type(screen.getByLabelText(t.quantities.goodQty), '5');
    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();

    await user.click(field);
    await user.click(
      await screen.findByRole('option', { name: t.goodLot.option('SYN-P-0002', '80', 'EA') }),
    );
    await goDefectStep(user);
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      goodQty: 5,
      lotAllocations: [{ lotId: 72, allocatedQty: 5 }],
    });
  });

  it('여럿이어도 양품이 없으면 고르지 않고 넘어간다', async () => {
    productionLots = [productionLot(71, 'SYN-P-0001'), productionLot(72, 'SYN-P-0002')];
    const { posts, user } = renderCapturing();
    await pickWorkOrder(user);
    await lotField();

    await user.type(screen.getByLabelText(t.quantities.scrapQty), '2');
    await goDefectStep(user);
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toHaveProperty('lotAllocations');
  });

  it.each([
    ['하나면', [productionLot(71, 'SYN-P-0001')]],
    ['없으면(OQC 불합격 재작업)', []],
  ])('%s 묻지 않고 LOT 을 싣지 않는다', async (_, lots) => {
    productionLots = lots;
    const { posts, user } = renderCapturing();
    await pickWorkOrder(user);

    await user.type(screen.getByLabelText(t.quantities.goodQty), '5');
    await goDefectStep(user);
    await user.click(screen.getByRole('button', { name: t.prev }));
    expect(screen.queryByLabelText(new RegExp(`^${t.goodLot.label}`))).toBeNull();
    await goDefectStep(user);
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toHaveProperty('lotAllocations');
  });

  it('불러오지 못하면 사정을 말하고 저장은 막지 않는다', async () => {
    productionLotsFail = true;
    const { user } = renderCapturing();
    await pickWorkOrder(user);

    expect(await screen.findByText(t.goodLot.loadFailed)).toBeInTheDocument();
    await user.type(screen.getByLabelText(t.quantities.goodQty), '5');
    await waitFor(() => expect(screen.getByRole('button', { name: t.confirm })).toBeEnabled());
  });
});
