import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { ReworkResultRegisterScreen } from './screen';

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

  it('단위 조회가 상한을 실어 첫 쪽에서 잘리지 않는다', async () => {
    const { user } = renderScreen();
    await pickWorkOrder(user);

    await waitFor(() => {
      expect(uomQuery).not.toBeNull();
    });

    expect(Number(uomQuery?.get('size'))).toBeGreaterThanOrEqual(100);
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
});
