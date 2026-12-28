import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { HUB_ACTIONS_ID } from '../../patterns/hub-actions';
import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { PqcInspectionRegisterScreen } from './screen';

const t = messages.pqcInspectionRegister;

const REQUEST = {
  inspectionRequestId: 7101,
  inspectionRequestNo: 'IR-PQC-7101',
  inspectionTypeCode: 'PQC',
  inspectionPlanVersionId: null,
  targetTypeCode: 'WORK_ORDER',
  targetId: 701,
  itemId: 101,
  lotId: null,
  workOrderId: 701,
  targetQty: 5,
  uomId: 1,
  statusCode: 'REQUESTED',
  requestedAt: '2026-10-16T09:00:00+09:00',
  versionNo: 1,
};

const JUDGMENTS = [
  { codeValueId: 1, code: 'ACCEPTED', codeName: '합격', displayOrder: 1, isActive: true },
  { codeValueId: 2, code: 'REJECTED', codeName: '불합격', displayOrder: 2, isActive: true },
];

const ROUND = {
  inspectionResultId: 9101,
  inspectionResultNo: 'IRS-9101',
  inspectionRequestId: 7101,
  inspectionRound: 1,
  inspectedQty: 5,
  acceptedQty: 3,
  rejectedQty: 0,
  heldQty: 2,
  uomId: 1,
  inspectorId: 1,
  inspectedAt: '2026-10-16T09:00:00+09:00',
  statusCode: 'DRAFT',
  versionNo: 1,
};

interface RenderOptions {
  skipped?: boolean;
  completed?: boolean;
  rounds?: object[] | (() => object[]);
  roundsFail?: boolean;
  holdSave?: boolean;
  queueItems?: object[];
  noProduction?: boolean;
  requestFiles?: string[];
}

const renderScreen = (options: RenderOptions = {}) => {
  const saves: Request[] = [];
  const order: string[] = [];
  const queueQueries: URLSearchParams[] = [];
  let releaseSave: () => void = () => undefined;

  const stubFetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/quality/inspection-requests' && url.searchParams.has('workOrderId')) {
      queueQueries.push(url.searchParams);
      const items = url.searchParams.get('workOrderId') === '701' ? [REQUEST] : [];
      return jsonResponse({ items, page: { page: 1, size: 5, total: items.length } });
    }
    if (path === '/quality/inspection-requests') {
      queueQueries.push(url.searchParams);
      const items = options.queueItems ?? [REQUEST];
      return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
    }
    if (path === '/quality/inspection-requests/7101')
      return jsonResponse(
        options.skipped === true
          ? { ...REQUEST, statusCode: 'SKIPPED', skipBasisCode: 'DEFAULT' }
          : options.completed === true
            ? { ...REQUEST, statusCode: 'COMPLETED' }
            : REQUEST,
      );
    if (path === '/trace/lots') {
      const lotNo = url.searchParams.get('lotNo');
      const workOrderId = url.searchParams.get('workOrderId');
      const lots = [
        {
          lotId: 801,
          lotNo: 'M-LOT-0701',
          sourceTypeCode: 'WORK_ORDER',
          sourceId: 701,
          lifecycleStatusCode: 'WAITING',
        },
        {
          lotId: 803,
          lotNo: 'M-LOT-0701B',
          sourceTypeCode: 'WORK_ORDER',
          sourceId: 701,
          lifecycleStatusCode: 'ACTIVE',
        },
        {
          lotId: 804,
          lotNo: 'M-LOT-0701X',
          sourceTypeCode: 'WORK_ORDER',
          sourceId: 701,
          lifecycleStatusCode: 'VOIDED',
        },
        {
          lotId: 802,
          lotNo: 'M-LOT-0799',
          sourceTypeCode: 'WORK_ORDER',
          sourceId: 799,
          lifecycleStatusCode: 'WAITING',
        },
      ].filter((lot) =>
        lotNo !== null ? lot.lotNo === lotNo : String(lot.sourceId) === workOrderId,
      );
      return jsonResponse({ items: lots, page: { page: 1, size: 5, total: lots.length } });
    }
    if (path === '/production/work-orders') {
      const q = (url.searchParams.get('q') ?? '').toUpperCase();
      const items = [
        { workOrderId: 701, workOrderNo: 'WO-20261016-0701', itemId: 101 },
        { workOrderId: 702, workOrderNo: 'WO-20261016-0702', itemId: 101 },
      ].filter((row) => row.workOrderNo.includes(q));
      return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
    }
    if (path === '/trace/lots/805') {
      return jsonResponse({ lot: { lotId: 805, lotNo: 'M-LOT-DIRECT-0805' } });
    }
    if (path === '/production/work-orders/701') {
      return jsonResponse({
        workOrderId: 701,
        workOrderNo: 'WO-20261016-0701',
        itemId: 101,
        ...(options.noProduction === true ? { progress: { goodQty: 0 } } : {}),
      });
    }
    if (path === '/mdm/items') {
      return jsonResponse({
        items: [
          {
            itemId: 101,
            itemCode: 'F534F50200',
            itemName: '합성 품목',
            itemTypeCode: 'FG',
            isActive: true,
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      });
    }
    if (path === '/mdm/items/101') {
      return jsonResponse({ item: { itemId: 101, itemCode: 'F534F50200', itemName: '합성 품목' } });
    }
    if (path === '/mdm/code-values') {
      return jsonResponse({ items: JUDGMENTS, page: { page: 1, size: 200, total: 2 } });
    }
    if (path === '/mdm/uoms') {
      return jsonResponse({ items: [{ uomId: 1, uomCode: 'EA', uomName: '개' }] });
    }
    if (path === '/quality/inspection-results' && request.method === 'GET') {
      if (options.roundsFail === true)
        return jsonResponse({ message: '조회 실패' }, { status: 500 });
      const rounds =
        typeof options.rounds === 'function' ? options.rounds() : (options.rounds ?? []);
      return jsonResponse({ items: rounds, page: { page: 1, size: 100, total: rounds.length } });
    }
    if (path === '/quality/inspection-results/9101/measurements') {
      return jsonResponse({ items: [], page: { page: 1, size: 500, total: 0 } });
    }
    if (path === '/app/attachments' && request.method === 'POST') {
      order.push('attachment');
      return jsonResponse({ attachmentId: 1 }, { status: 201 });
    }
    if (path === '/app/attachments' && request.method === 'GET') {
      const items =
        url.searchParams.get('targetTypeCode') === 'INSPECTION_REQUEST'
          ? (options.requestFiles ?? []).map((fileName, index) => ({
              attachmentId: 9500 + index,
              targetId: 7101,
              fileName,
              contentType: 'application/pdf',
              byteSize: 2048,
              uploadedAt: '2026-10-16T01:00:00Z',
              uploadedBy: 9,
            }))
          : [];
      return jsonResponse({ items });
    }
    if (path === '/quality/inspection-results' && request.method === 'POST') {
      order.push('result');
      saves.push(request.clone());
      if (options.holdSave === true) {
        await new Promise<void>((resolve) => {
          releaseSave = resolve;
        });
      }
      return jsonResponse({ inspectionResultId: 9101 }, { status: 201 });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  renderWithProviders(
    <SessionProvider>
      <PqcInspectionRegisterScreen />
    </SessionProvider>,
    {
      route: '/quality/pqc-inspections',
      fetch: stubFetch,
      session: {
        userId: 8101,
        loginId: 'TST-LOGIN-01',
        userName: '합성 사용자',
        scopes: [{ businessUnitId: 8301 }],
        mustChangePassword: false,
        roles: [],
        permissions: [],
      },
    },
  );

  return { saves, order, queueQueries, releaseSave: () => releaseSave() };
};

const web = t.web;

const td = messages.iqcInboundLot.drawer;

const openAddDrawer = async (
  user: ReturnType<typeof userEvent.setup>,
  pane: ReturnType<typeof within>,
  round = 1,
) => {
  const add = await pane.findByRole('button', { name: web.results.add });
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  return within(await screen.findByRole('dialog', { name: td.addTitle(round) }));
};

const judgmentButton = (drawer: ReturnType<typeof within>, name: string): HTMLElement =>
  within(drawer.getByRole('group', { name: web.judgmentBox })).getByRole('button', { name });

const fillRequired = async (
  user: ReturnType<typeof userEvent.setup>,
  drawer: ReturnType<typeof within>,
): Promise<void> => {
  for (const name of [web.quantity.rejected, web.quantity.held]) {
    await user.clear(drawer.getByRole('textbox', { name }));
    await user.type(drawer.getByRole('textbox', { name }), '0');
  }
  await user.click(judgmentButton(drawer, '합격'));
};

const READY_ROUND = { ...ROUND, acceptedQty: 5, heldQty: 0, overallJudgmentCode: 'ACCEPTED' };

const openRequest = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByText(REQUEST.inspectionRequestNo));
  return within(await screen.findByRole('region', { name: t.detail.paneLabel }));
};

describe('PqcInspectionRegisterScreen (W-03-11)', () => {
  it('결과 창에 적던 것이 있으면 [취소] 때 한 번 묻고, 묻는 창 [취소]면 그대로, [닫기]면 닫는다(#356)', async () => {
    const user = userEvent.setup();
    renderScreen();
    const pane = await openRequest(user);
    const drawer = await openAddDrawer(user, pane);

    await user.click(drawer.getByRole('button', { name: td.cancel }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: td.addTitle(1) })).not.toBeInTheDocument(),
    );

    const again = await openAddDrawer(user, pane);
    await user.type(again.getByRole('textbox', { name: web.quantity.rejected }), '1');
    await user.click(again.getByRole('button', { name: td.cancel }));
    expect(await screen.findByText(messages.common.unsavedLeave.body)).toBeInTheDocument();

    const ask = screen
      .getByText(messages.common.unsavedLeave.body)
      .closest('dialog') as HTMLElement;
    await user.click(within(ask).getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(again.getByRole('textbox', { name: web.quantity.rejected })).toHaveValue('1');

    await user.click(again.getByRole('button', { name: td.cancel }));
    await user.click(
      await screen.findByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: td.addTitle(1) })).not.toBeInTheDocument(),
    );
  });

  it('[제출]은 필수 칸이 차야 눌리고, 작성중(DRAFT)으로 바로 저장한다 — 사번 헤더를 싣지 않는다(#356)', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen();
    const pane = await openRequest(user);
    const drawer = await openAddDrawer(user, pane);

    expect(drawer.getByRole('button', { name: td.save })).toBeDisabled();
    await fillRequired(user, drawer);
    await waitFor(() => expect(drawer.getByRole('button', { name: td.save })).toBeEnabled());
    await user.click(drawer.getByRole('button', { name: td.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    const [saved] = saves;
    expect(saved?.headers.get('X-Worker-No')).toBeNull();
    expect(saved?.headers.get('Idempotency-Key')).toBeTruthy();
    const body = (await saved?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      inspectionRequestId: 7101,
      inspectedQty: 5,
      acceptedQty: 5,
      rejectedQty: 0,
      heldQty: 0,
      uomId: 1,
      statusCode: 'DRAFT',
      overallJudgmentCode: 'ACCEPTED',
    });
    expect(body.previousResultId).toBeUndefined();
    expect(await screen.findByText(td.added)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('[검사 결과 추가]로 이어 쓴 뒤 제출은 같은 작성중 저장을 보내고 「N회차 검사 결과를 고쳤습니다.」를 알린다(#356)', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({ rounds: [READY_ROUND] });
    const pane = await openRequest(user);

    const edit = pane.getByRole('button', { name: web.results.add });
    await waitFor(() => expect(edit).toBeEnabled());
    await user.click(edit);
    const drawer = within(await screen.findByRole('dialog', { name: td.editTitle(1) }));
    await user.clear(drawer.getByRole('textbox', { name: web.quantity.held }));
    await user.type(drawer.getByRole('textbox', { name: web.quantity.held }), '1');
    expect(drawer.getByRole('button', { name: td.save })).toBeDisabled();
    await user.type(
      drawer.getByRole('textbox', {
        name: new RegExp(messages.oqcInspection.result.judgmentChange.reason, 'u'),
      }),
      '재측정 확인',
    );
    await waitFor(() => expect(drawer.getByRole('button', { name: td.save })).toBeEnabled());
    await user.click(drawer.getByRole('button', { name: td.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    const body = (await saves[0]?.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ statusCode: 'DRAFT', acceptedQty: 4, heldQty: 1 });
    expect(await screen.findByText(td.updated(1))).toBeInTheDocument();
  });

  it('[판정 확정]은 저장된 작성중 결과를 그대로 확정(CONFIRMED)으로 보내고, 서버에 닿으면 목록을 다시 묻는다(리뷰 m5 · #356)', async () => {
    const user = userEvent.setup();
    const { saves, queueQueries } = renderScreen({ rounds: [READY_ROUND] });
    const pane = await openRequest(user);

    const confirm = pane.getByRole('button', { name: web.actions.confirm });
    await waitFor(() => expect(confirm).toBeEnabled());
    const before = queueQueries.length;
    await user.click(confirm);
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(messages.judgmentConfirm.pqcLotState.release)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: messages.judgmentConfirm.confirm }));

    await waitFor(() => expect(saves).toHaveLength(1));
    const [saved] = saves;
    expect(saved?.headers.get('X-Worker-No')).toBeNull();
    const body = (await saved?.json()) as Record<string, unknown>;
    expect(body).toEqual({
      inspectionRequestId: 7101,
      inspectedQty: 5,
      acceptedQty: 5,
      rejectedQty: 0,
      heldQty: 0,
      uomId: 1,
      inspectedAt: READY_ROUND.inspectedAt,
      statusCode: 'CONFIRMED',
      overallJudgmentCode: 'ACCEPTED',
    });
    await waitFor(() => expect(queueQueries.length).toBeGreaterThan(before));
  });

  it('#533 허용 수를 넘긴 불합격 수량을 합격으로 확정하려면 판정 변경 사유를 넣어야 한다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({
      rounds: [{ ...READY_ROUND, acceptedQty: 4, rejectedQty: 1 }],
    });
    const pane = await openRequest(user);

    const confirm = pane.getByRole('button', { name: web.actions.confirm });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    const dialog = within(await screen.findByRole('dialog'));
    const send = dialog.getByRole('button', { name: messages.judgmentConfirm.confirm });
    expect(send).toBeDisabled();
    await user.type(
      dialog.getByRole('textbox', {
        name: new RegExp(messages.oqcInspection.result.judgmentChange.reason, 'u'),
      }),
      '재측정 결과 이상 없음',
    );
    await user.click(send);

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await saves[0]?.json()).toMatchObject({
      statusCode: 'CONFIRMED',
      overallJudgmentCode: 'ACCEPTED',
      judgmentChangeReason: '재측정 결과 이상 없음',
    });
  });

  it('#533 결과 창에서 불합격을 합격으로 바꾸면 판정 아래에 사유 칸이 뜨고, 넣은 사유를 결과에 싣는다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen();
    const pane = await openRequest(user);
    const drawer = await openAddDrawer(user, pane);
    const name = new RegExp(messages.oqcInspection.result.judgmentChange.reason, 'u');

    await fillRequired(user, drawer);
    expect(drawer.queryByRole('textbox', { name })).toBeNull();
    await user.clear(drawer.getByRole('textbox', { name: web.quantity.rejected }));
    await user.type(drawer.getByRole('textbox', { name: web.quantity.rejected }), '1');
    if (judgmentButton(drawer, '합격').getAttribute('aria-pressed') !== 'true')
      await user.click(judgmentButton(drawer, '합격'));

    expect(drawer.getByRole('button', { name: td.save })).toBeDisabled();
    await user.type(drawer.getByRole('textbox', { name }), '한도 견본 확인');
    await user.click(drawer.getByRole('button', { name: td.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await saves[0]?.json()).toMatchObject({
      statusCode: 'DRAFT',
      overallJudgmentCode: 'ACCEPTED',
      remarks: '[판정 변경 사유] 한도 견본 확인',
    });
  });

  it('#533 결과 창에서 사유를 넣은 결과는 확정할 때 다시 묻지 않고 그 사유로 확정한다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({
      rounds: [
        {
          ...READY_ROUND,
          acceptedQty: 4,
          rejectedQty: 1,
          remarks: '[판정 변경 사유] 한도 견본 확인\n현장 비고',
        },
      ],
    });
    const pane = await openRequest(user);

    const confirm = pane.getByRole('button', { name: web.actions.confirm });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryByRole('textbox')).toBeNull();
    await user.click(dialog.getByRole('button', { name: messages.judgmentConfirm.confirm }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await saves[0]?.json()).toMatchObject({
      statusCode: 'CONFIRMED',
      remarks: '현장 비고',
      judgmentChangeReason: '한도 견본 확인',
    });
  });

  it('#533 확정된 의뢰는 [재검사 추가]로 앞 차수를 이은 새 결과를 만든다', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({
      completed: true,
      rounds: [{ ...READY_ROUND, statusCode: 'CONFIRMED' }],
    });
    const pane = await openRequest(user);

    const reinspect = await pane.findByRole('button', { name: web.results.reinspect });
    await waitFor(() => expect(reinspect).toBeEnabled());
    expect(pane.queryByRole('button', { name: web.results.add })).toBeNull();
    await user.click(reinspect);
    const drawer = within(await screen.findByRole('dialog', { name: td.addTitle(2) }));
    await fillRequired(user, drawer);
    await waitFor(() => expect(drawer.getByRole('button', { name: td.save })).toBeEnabled());
    await user.click(drawer.getByRole('button', { name: td.save }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await saves[0]?.json()).toMatchObject({ statusCode: 'DRAFT', previousResultId: 9101 });
  });

  it('결과 창 [판정 확정]은 작성중으로 저장한 뒤 확인 창 없이 바로 확정한다 — IQC 와 같다(#493)', async () => {
    const user = userEvent.setup();
    const { saves } = renderScreen({ rounds: [READY_ROUND] });
    const pane = await openRequest(user);

    const add = pane.getByRole('button', { name: web.results.add });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    const drawer = within(await screen.findByRole('dialog', { name: td.editTitle(1) }));
    const confirm = drawer.getByRole('button', { name: messages.iqcInboundLot.confirm.open });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);

    await waitFor(() => expect(saves).toHaveLength(2));
    const bodies = (await Promise.all(saves.map((each) => each.json()))) as Record<
      string,
      unknown
    >[];
    expect(bodies.map((body) => body.statusCode)).toEqual(['DRAFT', 'CONFIRMED']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
