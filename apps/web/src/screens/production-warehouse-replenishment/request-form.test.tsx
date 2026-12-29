import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { MANAGED, managedItem, request, SETTINGS, setupScreen, writesTo } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const tr = t.request;

const NEW = '/production/warehouse-replenishment?new=1';

type User = ReturnType<typeof setupScreen>['user'];

const form = () => within(screen.getByRole('dialog', { name: tr.title }));
const findForm = async () => within(await screen.findByRole('dialog', { name: tr.title }));

const table = async () => within(await screen.findByRole('table', { name: tr.title }));
const rowOf = async (index: number) => {
  const rows = (await table()).getAllByRole('rowgroup').slice(1);
  const row = rows[index];
  if (row === undefined) throw new Error(`${String(index + 1)}번 줄이 없다`);
  return within(row);
};

const pickItem = async (user: User, row: number, label: string) => {
  await user.click(await screen.findByRole('combobox', { name: tr.itemLabel(row) }));
  await user.click(await screen.findByRole('option', { name: label }));
};

const pickWarehouse = async (user: User, label: string) => {
  await user.click(
    await (await findForm()).findByRole('combobox', { name: tr.productionWarehouse }),
  );
  await user.click(await screen.findByRole('option', { name: label }));
};

const TAPE_A = managedItem(3, {
  itemId: 603,
  itemCode: 'SYN-IT-3',
  itemName: '합성 테이프',
  uomCode: 'EA',
  belowPoint: false,
});
const COPPER_B = managedItem(4, {
  productionWarehouseId: 7002,
  productionWarehouseCode: 'SYN-PW-B',
  productionWarehouseName: '합성 생산창고 B',
  sourceWarehouseId: 7102,
  sourceWarehouseCode: 'SYN-MW-2',
  sourceWarehouseName: '합성 자재창고 2',
});

const pickSource = async (user: User, row: number, label: string) => {
  await user.click(screen.getByRole('combobox', { name: tr.sourceLabel(row) }));
  await user.click(await screen.findByRole('option', { name: label }));
};

describe('W-02-12 생산 창고 보충 — 보충 요청 작성(팝업)', () => {
  it('US1-2 관리 품목을 고르면 출고 창고가 관리 품목 값으로 채워지고, 출고 창고는 불량이 아닌 자재 창고만 코드로 보인다(#472)', async () => {
    const { user } = setupScreen({ route: NEW });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');

    const row = await rowOf(0);
    await waitFor(() =>
      expect(row.getByRole('combobox', { name: tr.sourceLabel(1) })).toHaveTextContent('SYN-MW-1'),
    );
    expect(row.getByRole('combobox', { name: tr.sourceLabel(1) })).toHaveTextContent('SYN-MW-1');
    await user.click(row.getByRole('combobox', { name: tr.sourceLabel(1) }));
    expect(await screen.findByRole('option', { name: 'SYN-MW-2' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'SYN-PW-A' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'SYN-PW-B' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'SYN-NG' })).not.toBeInTheDocument();
  });

  it('관리 품목이 아닌 자재도 품목 칸에서 고를 수 있다', async () => {
    const { user } = setupScreen({ route: NEW });

    await user.click(await screen.findByRole('combobox', { name: tr.itemLabel(1) }));
    expect(await screen.findByRole('option', { name: 'SYN-IT-1 · 합성 동선' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'SYN-IT-3 · 합성 테이프' })).toBeInTheDocument();
  });

  it('관리 품목이 아닌 자재는 출고 창고를 비워 두고 보내 서버가 고르게 한다', async () => {
    const { user, writes } = setupScreen({
      route: NEW,
      managed: [],
      respondWrite: (method, path) =>
        method === 'POST' && path === '/logistics/replenishment-requests'
          ? jsonResponse(
              { requests: [request(21, { lineCount: 1 })], skippedLines: [] },
              {
                status: 201,
              },
            )
          : undefined,
    });

    await pickWarehouse(user, 'SYN-PW-A 합성 생산창고 A');
    await pickItem(user, 1, 'SYN-IT-3 · 합성 테이프');
    const row = await rowOf(0);
    expect(row.getByRole('combobox', { name: tr.sourceLabel(1) })).toHaveTextContent(tr.sourceAuto);
    await user.type(row.getByRole('textbox', { name: tr.qtyLabel(1) }), '20');
    await user.click(form().getByRole('button', { name: tr.submit }));

    await screen.findByRole('dialog', { name: tr.result.title });
    const [post] = writesTo(writes, 'POST', '/logistics/replenishment-requests');
    expect(post?.body).toMatchObject({
      productionWarehouseId: 7001,
      lines: [{ itemId: 603, requestedQty: 20 }],
    });
    expect((post?.body as { lines: object[] }).lines[0]).not.toHaveProperty('sourceWarehouseId');
  });

  it('생산 창고를 고르기 전에 관리 품목이 아닌 자재를 고르면 생산 창고부터 고르라고 알린다', async () => {
    const { user } = setupScreen({ route: NEW });

    await pickItem(user, 1, 'SYN-IT-3 · 합성 테이프');

    expect(await screen.findByText(tr.warehouseFirst)).toBeInTheDocument();
    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      tr.warehousePlaceholder,
    );
  });

  it('#474 생산 창고가 둘 이상이면 고르지 않은 채 열리고, 불러오기는 막힌다', async () => {
    setupScreen({ route: NEW });

    expect(
      await (await findForm()).findByRole('combobox', { name: tr.productionWarehouse }),
    ).toHaveTextContent(tr.warehousePlaceholder);
    expect(screen.getByRole('button', { name: tr.loadBelow })).toBeDisabled();
  });

  it('#474 생산 창고가 하나면 그 창고로 열린다', async () => {
    const [first] = SETTINGS.warehouses;
    if (first === undefined) throw new Error('창고 없음');
    setupScreen({ route: NEW, settings: { ...SETTINGS, warehouses: [first] } });

    expect(
      await (await findForm()).findByRole('combobox', { name: tr.productionWarehouse }),
    ).toHaveTextContent('SYN-PW-A 합성 생산창고 A');
    await waitFor(() => expect(screen.getByRole('button', { name: tr.loadBelow })).toBeEnabled());
  });

  it('#474 창고를 고르기 전 한 생산 창고에만 등록된 품목을 고르면 그 창고로 정해진다', async () => {
    const { user } = setupScreen({ route: NEW });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');

    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      'SYN-PW-A 합성 생산창고 A',
    );
    expect(
      screen.queryByRole('dialog', { name: tr.warehouseChange.title }),
    ).not.toBeInTheDocument();
  });

  it('#474 여러 생산 창고에 등록된 품목은 창고 고르기 창 — 고르면 그 창고로 담고, 취소하면 담지 않는다', async () => {
    const { user } = setupScreen({ route: NEW, managed: [...MANAGED, COPPER_B] });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    const dialog = within(await screen.findByRole('dialog', { name: tr.warehousePick.title }));
    await user.click(dialog.getByRole('button', { name: tr.warehousePick.cancel }));
    expect(screen.getByRole('combobox', { name: tr.itemLabel(1) })).toHaveTextContent(
      tr.itemPlaceholder,
    );
    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      tr.warehousePlaceholder,
    );

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    const again = within(await screen.findByRole('dialog', { name: tr.warehousePick.title }));
    expect(again.getByRole('button', { name: tr.warehousePick.confirm })).toBeDisabled();
    await user.click(again.getByRole('radio', { name: 'SYN-PW-B 합성 생산창고 B' }));
    await user.click(again.getByRole('button', { name: tr.warehousePick.confirm }));

    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      'SYN-PW-B 합성 생산창고 B',
    );
    expect(screen.getByRole('combobox', { name: tr.sourceLabel(1) })).toHaveTextContent('SYN-MW-2');
  });

  it('#474 생산 창고를 고른 뒤에는 창고 고르기 창이 뜨지 않고 그 창고의 출고 창고를 채운다', async () => {
    const { user } = setupScreen({ route: NEW, managed: [...MANAGED, COPPER_B] });

    await pickWarehouse(user, 'SYN-PW-B 합성 생산창고 B');
    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');

    expect(screen.queryByRole('dialog', { name: tr.warehousePick.title })).not.toBeInTheDocument();
    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      'SYN-PW-B 합성 생산창고 B',
    );
  });

  it('#474 요청 품목이 있을 때 생산 창고를 직접 바꾸면 초기화 확인 — 취소하면 그대로, 변경하면 비운다', async () => {
    const { user } = setupScreen({ route: NEW });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await pickWarehouse(user, 'SYN-PW-B 합성 생산창고 B');
    const confirm = within(await screen.findByRole('dialog', { name: tr.warehouseChange.title }));
    expect(confirm.getByText(tr.warehouseChange.body)).toBeInTheDocument();
    expect(confirm.getByText(tr.warehouseChange.question)).toBeInTheDocument();
    await user.click(confirm.getByRole('button', { name: tr.warehouseChange.cancel }));
    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      'SYN-PW-A 합성 생산창고 A',
    );
    expect(screen.getByRole('combobox', { name: tr.itemLabel(1) })).toHaveTextContent(
      'SYN-IT-1 · 합성 동선',
    );

    await pickWarehouse(user, 'SYN-PW-B 합성 생산창고 B');
    const again = within(await screen.findByRole('dialog', { name: tr.warehouseChange.title }));
    await user.click(again.getByRole('button', { name: tr.warehouseChange.confirm }));
    expect(form().getByRole('combobox', { name: tr.productionWarehouse })).toHaveTextContent(
      'SYN-PW-B 합성 생산창고 B',
    );
    expect(screen.getByRole('combobox', { name: tr.itemLabel(1) })).toHaveTextContent(
      tr.itemPlaceholder,
    );
  });

  it('요청 구획의 뜻은 제목 옆 ⓘ, 창고별로 나뉜다는 것은 보내기 옆 ⓘ 로 읽힌다', async () => {
    setupScreen({ route: NEW });

    expect(await screen.findByRole('button', { name: tr.lead })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: tr.splitNote })).toBeInTheDocument();
    expect(screen.queryByText(tr.lead)).not.toBeInTheDocument();
  });

  it('US1-7 「생산 창고 쓸 수 있는 양」·「자재 창고 남은 수량」은 창고별 출고 예정 조회(includeUnplanned) 값이고, 행이 없는 쌍은 0 → 빨강 안내', async () => {
    const { user, gets } = setupScreen({ route: NEW, managed: [...MANAGED, TAPE_A] });

    await pickItem(user, 1, 'SYN-IT-3 · 합성 테이프');
    await pickSource(user, 1, 'SYN-MW-1');
    const row = await rowOf(0);
    await user.type(row.getByRole('textbox', { name: tr.qtyLabel(1) }), '5');
    await waitFor(() => expect(row.getAllByRole('cell')[6]).toHaveTextContent('0'));
    expect(row.getAllByRole('cell')[5]).toHaveTextContent('10');
    expect(screen.getByText(tr.noFree)).toHaveAttribute('data-tone', 'info');

    const stockQueries = gets.filter(
      (url) => url.pathname === '/logistics/material-issue-requests/planned-stock',
    );
    expect(stockQueries.every((url) => url.searchParams.get('includeUnplanned') === 'true')).toBe(
      true,
    );
    expect(stockQueries.map((url) => url.searchParams.get('sourceWarehouseId'))).toEqual(
      expect.arrayContaining(['7001', '7101']),
    );
  });

  it('US1-6 요청 수량이 자재 창고 남은 수량을 넘으면 줄 아래 노랑 안내 「남은 N 까지만, 나머지 M 부족」', async () => {
    const { user } = setupScreen({ route: NEW });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    const row = await rowOf(0);
    await user.type(row.getByRole('textbox', { name: tr.qtyLabel(1) }), '300');

    expect(row.getByText(tr.capped('260', '40'))).toHaveClass('is-warning');
    expect(form().getByRole('button', { name: tr.submit })).toBeEnabled();
  });

  it('US1-7 출고 창고 가용 수량이 0 이면 빨강 안내 「이 줄은 요청되지 않습니다」, 요청될 줄이 없으면 [보충 요청]이 잠긴다', async () => {
    const { user } = setupScreen({ route: NEW, managed: [...MANAGED, TAPE_A] });

    await pickItem(user, 1, 'SYN-IT-3 · 합성 테이프');
    await pickSource(user, 1, 'SYN-MW-2');
    const row = await rowOf(0);
    await user.type(row.getByRole('textbox', { name: tr.qtyLabel(1) }), '20');

    expect(screen.getByText(tr.noFree)).toHaveAttribute('data-tone', 'info');
    expect(form().getByRole('button', { name: tr.submit })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: tr.addLine }));
    await pickItem(user, 2, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(1)).getByRole('textbox', { name: tr.qtyLabel(2) }), '10');
    expect(form().getByRole('button', { name: tr.submit })).toBeEnabled();
  });

  it('[보충 대상 불러오기]는 기준 아래 품목을 「유지량 − 쓸 수 있는 양」으로 채운다', async () => {
    const { user } = setupScreen({ route: NEW });

    await pickWarehouse(user, 'SYN-PW-A 합성 생산창고 A');
    await waitFor(() => expect(screen.getByRole('button', { name: tr.loadBelow })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: tr.loadBelow }));

    const row = await rowOf(0);
    expect(await row.findByRole('textbox', { name: tr.qtyLabel(1) })).toHaveValue('880');
    expect(row.getByRole('combobox', { name: tr.sourceLabel(1) })).toHaveTextContent('SYN-MW-2');
    expect((await table()).getAllByRole('rowgroup')).toHaveLength(2);
  });

  it('US1-6 · US1-7 [보충 요청] 결과 창은 창고별 장 수 · 부족 · 건너뛴 줄을 보이고 [요청 보기]로 그 요청을 고른다', async () => {
    const { user, writes } = setupScreen({
      route: NEW,
      managed: [...MANAGED, TAPE_A],
      respondWrite: (method, path) =>
        method === 'POST' && path === '/logistics/replenishment-requests'
          ? jsonResponse(
              {
                requests: [
                  request(21, { lineCount: 1, shortageQtyTotal: 40 }),
                  request(22, {
                    sourceWarehouseId: 7102,
                    sourceWarehouseName: '합성 자재창고 2',
                    lineCount: 1,
                  }),
                ],
                skippedLines: [
                  { itemId: 603, sourceWarehouseId: 7102, requestedQty: 20, freeQty: 0 },
                ],
              },
              { status: 201 },
            )
          : undefined,
    });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '300');
    await user.click(screen.getByRole('button', { name: tr.addLine }));
    await pickItem(user, 2, 'SYN-IT-3 · 합성 테이프');
    await pickSource(user, 2, 'SYN-MW-2');
    await user.type((await rowOf(1)).getByRole('textbox', { name: tr.qtyLabel(2) }), '20');
    await user.click(form().getByRole('button', { name: tr.submit }));

    const result = within(await screen.findByRole('dialog', { name: tr.result.title }));
    expect(result.getByText(tr.result.created(2))).toBeInTheDocument();
    expect(
      result.getByText(tr.result.request('합성 자재창고 1', 'SYN-MIR-21', 1)),
    ).toBeInTheDocument();
    expect(
      result.getByText(tr.result.request('합성 자재창고 2', 'SYN-MIR-22', 1)),
    ).toBeInTheDocument();
    expect(result.getByText(tr.result.shortage('SYN-MIR-21', '40'))).toBeInTheDocument();
    expect(result.getByText(tr.result.skipped('SYN-IT-3 합성 테이프', '20'))).toBeInTheDocument();

    const [post] = writesTo(writes, 'POST', '/logistics/replenishment-requests');
    expect(post?.body).toMatchObject({
      productionWarehouseId: 7001,
      lines: [
        { itemId: 601, requestedQty: 300, sourceWarehouseId: 7101 },
        { itemId: 603, requestedQty: 20, sourceWarehouseId: 7102 },
      ],
    });

    await user.click(result.getByRole('button', { name: tr.result.showRequest }));
    const detail = within(await screen.findByRole('region', { name: t.detail.label }));
    expect(await detail.findByRole('heading', { name: 'SYN-MIR-21' })).toBeInTheDocument();
  });

  it('US1-7 모든 줄의 남은 수량이 0 이라 409 PLANNED_STOCK_CONFLICT 면 「요청하지 못했습니다」 안내', async () => {
    const { user } = setupScreen({
      route: NEW,
      respondWrite: () =>
        jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'PLANNED_STOCK_CONFLICT', message: 'conflict' }],
            plannedStockConflicts: [],
          },
          { status: 409 },
        ),
    });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '10');
    await user.click(form().getByRole('button', { name: tr.submit }));

    await waitFor(() => expect(screen.getByText(tr.conflict)).toBeInTheDocument());
    expect(screen.queryByRole('dialog', { name: tr.result.title })).not.toBeInTheDocument();
  });

  it('같은 창고로 이미 요청한 품목이면 수량을 보이고, 추가 요청을 눌러야 보낸다', async () => {
    const { user, writes } = setupScreen({
      route: NEW,
      incomingQty: { 601: 150 },
    });
    const sent = () => writesTo(writes, 'POST', '/logistics/replenishment-requests');

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '10');
    await user.click(form().getByRole('button', { name: tr.submit }));

    const dialog = within(await screen.findByRole('dialog', { name: tr.already.title }));
    expect(dialog.getByText('150 KG')).toBeInTheDocument();
    expect(dialog.getByText('10 KG')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: tr.already.cancel }));
    expect(sent()).toHaveLength(0);

    await user.click(form().getByRole('button', { name: tr.submit }));
    const again = within(await screen.findByRole('dialog', { name: tr.already.title }));
    await user.click(again.getByRole('button', { name: tr.already.confirm }));

    await screen.findByRole('dialog', { name: tr.result.title });
    expect(sent()).toHaveLength(1);
  });

  it('반납 입고 대기만 있어도 경고하고, 추가 요청을 눌러야 보낸다', async () => {
    const { user, writes } = setupScreen({ route: NEW, returnPendingQty: { 601: 40 } });
    const sent = () => writesTo(writes, 'POST', '/logistics/replenishment-requests');

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '10');
    await user.click(form().getByRole('button', { name: tr.submit }));

    const dialog = within(await screen.findByRole('dialog', { name: tr.already.returnTitle }));
    expect(dialog.getByText('40 KG')).toBeInTheDocument();
    expect(dialog.queryByText(tr.already.body)).not.toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.click(dialog.getByRole('button', { name: tr.already.cancel }));
    expect(sent()).toHaveLength(0);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) })).toHaveValue('10');

    await user.click(form().getByRole('button', { name: tr.submit }));
    await user.click(await screen.findByRole('button', { name: tr.already.confirm }));

    await screen.findByRole('dialog', { name: tr.result.title });
    expect(sent()).toHaveLength(1);
  });

  it('추가 요청을 보내는 동안 작성 창을 다시 띄우지 않고, 실패하면 작성 창에서 알린다', async () => {
    let answer: (response: Response) => void = () => undefined;
    const { user } = setupScreen({
      route: NEW,
      returnPendingQty: { 601: 40 },
      respondWrite: () => new Promise<Response>((resolve) => (answer = resolve)),
    });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '10');
    await user.click(form().getByRole('button', { name: tr.submit }));
    await user.click(await screen.findByRole('button', { name: tr.already.confirm }));

    expect(screen.getAllByRole('dialog')).toEqual([
      screen.getByRole('dialog', { name: tr.already.returnTitle }),
    ]);

    await waitFor(() => {
      answer(jsonResponse({ errors: [] }, { status: 500 }));
      expect(
        screen.queryByRole('dialog', { name: tr.already.returnTitle }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) })).toHaveValue('10');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '0');
    expect(screen.queryByRole('dialog', { name: tr.already.returnTitle })).not.toBeInTheDocument();
  });

  it('이미 요청한 수량을 확인하지 못하면 보내지 않는다', async () => {
    const { user, writes } = setupScreen({
      route: NEW,
      incomingQty: jsonResponse({ errors: [] }, { status: 500 }),
    });

    await pickItem(user, 1, 'SYN-IT-1 · 합성 동선');
    await user.type((await rowOf(0)).getByRole('textbox', { name: tr.qtyLabel(1) }), '10');
    await user.click(form().getByRole('button', { name: tr.submit }));

    expect(await screen.findByText(tr.already.failed)).toBeInTheDocument();
    expect(writesTo(writes, 'POST', '/logistics/replenishment-requests')).toHaveLength(0);
  });
});
