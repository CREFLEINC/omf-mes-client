import type {
  MaterialReadinessItem,
  MaterialReadinessLine,
  MaterialReadinessWorkOrder,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PLANT, SETTINGS } from '../production-warehouse-replenishment/test-fixtures';
import { MaterialReadinessScreen } from './screen';

const t = messages.materialReadiness;

const line = (overrides: Partial<MaterialReadinessLine>): MaterialReadinessLine => ({
  productionWarehouseId: 7001,
  productionWarehouseCode: 'SYN-PW-A',
  productionWarehouseName: '합성 생산창고 A',
  itemId: 601,
  itemCode: 'SYN-IT-1',
  itemName: '합성 커버',
  uomCode: 'EA',
  requiredQty: 80,
  lineLeftoverQty: 0,
  stockQty: 0,
  inTransitQty: 0,
  pendingIssueQty: 16,
  shortageQty: 64,
  materialWarehouseQty: 300,
  carryUnit: { unitName: '대차', qtyPerUnit: 12 },
  statusCode: 'SHORT',
  ...overrides,
});

const order = (
  id: number,
  overrides: Partial<MaterialReadinessWorkOrder>,
): MaterialReadinessWorkOrder => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionDate: '2026-12-23',
  arrivalDueDate: '2026-12-21',
  dueCode: 'TODAY',
  itemId: 900,
  itemCode: 'SYN-FG-1',
  itemName: '합성 제품',
  orderQty: 80,
  uomCode: 'EA',
  statusCode: 'SHORT',
  lines: [line({})],
  ...overrides,
});

const ORDERS = [
  order(1, { urgent: true }),
  order(2, { dueCode: 'LATER', lines: [line({ shortageQty: 80, pendingIssueQty: 0 })] }),
  order(3, {
    statusCode: 'READY',
    urgent: true,
    lines: [line({ stockQty: 80, shortageQty: 0, statusCode: 'READY' })],
  }),
];

const ITEMS: MaterialReadinessItem[] = [
  {
    ...line({ inTransitQty: 12, requiredQty: 240, shortageQty: 144 }),
    arrivalDueDate: '2026-12-21',
    dueCode: 'TODAY',
    usages: [
      {
        workOrderId: 1,
        workOrderNo: 'SYN-WO-1',
        productionDate: '2026-12-23',
        arrivalDueDate: '2026-12-21',
        itemCode: 'SYN-FG-1',
        itemName: '합성 제품',
        requiredQty: 80,
        remainingQty: 64,
      },
    ],
  },
];

const setup = (route = '/production/material-readiness', returnPendingQty = 0) => {
  const pend = <Row extends MaterialReadinessLine>(row: Row): Row => ({ ...row, returnPendingQty });
  const posted: unknown[] = [];
  const requested: URL[] = [];
  const page = { page: 1, size: 50, total: 3 };
  const at = (request: Request, method: string, path: string): boolean =>
    request.method === method && new URL(request.url).pathname === path;
  const fetch = createStubFetch([
    {
      match: (r) => at(r, 'GET', '/mdm/plants'),
      respond: () => jsonResponse({ items: [PLANT], page: { page: 1, size: 200, total: 1 } }),
    },
    {
      match: (r) => at(r, 'GET', '/logistics/replenishment-settings'),
      respond: () => jsonResponse(SETTINGS),
    },
    {
      match: (r) => at(r, 'GET', '/logistics/material-readiness/work-orders'),
      respond: (r) => {
        requested.push(new URL(r.url));
        return jsonResponse({
          items: ORDERS.map((row) => ({ ...row, lines: row.lines.map(pend) })),
          page,
          statusCounts: { SHORT: 2, INCOMING: 0, READY: 1 },
        });
      },
    },
    {
      match: (r) => at(r, 'GET', '/logistics/material-readiness/items'),
      respond: () =>
        jsonResponse({
          items: ITEMS.map(pend),
          page,
          statusCounts: { SHORT: 1, INCOMING: 0, READY: 0 },
        }),
    },
    {
      match: (r) => at(r, 'POST', '/logistics/material-readiness/requests'),
      respond: async (r) => {
        posted.push(await r.json());
        return jsonResponse(
          { issueRequestNos: ['SYN-MIR-1'], requestedItemCount: 1 },
          { status: 201 },
        );
      },
    },
    {
      match: () => true,
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
    },
  ]);
  renderWithProviders(<MaterialReadinessScreen />, {
    fetch,
    route,
    withSessionProvider: true,
    session: null,
  });
  return { posted, requested, user: userEvent.setup() };
};

describe('자재 준비 현황', () => {
  it('W/O마다 준비된 자재 수와 상태를 보이고, 부족한 W/O만 요청 대상으로 잡는다', async () => {
    setup();

    const list = await screen.findByRole('table', { name: t.orders.label });
    expect(within(list).getByText(t.due.TODAY)).toBeInTheDocument();
    expect(within(list).getByText('1 / 1')).toBeInTheDocument();
    expect(within(list).getByRole('checkbox', { name: t.orders.check('SYN-WO-1') })).toBeChecked();
    expect(within(list).getByRole('checkbox', { name: t.orders.check('SYN-WO-3') })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.orders.request(2) })).toBeEnabled();
  });

  it('자재가 모자란 긴급 W/O에만 긴급을 보인다', async () => {
    setup();

    const list = await screen.findByRole('table', { name: t.orders.label });
    const marks = within(list).getAllByText(messages.common.urgent);

    expect(marks).toHaveLength(1);
    expect(marks[0]?.closest('tr')).toHaveTextContent('SYN-WO-1');
  });

  it('여러 W/O의 같은 자재는 부족을 합친 뒤 운반 단위로 한 번만 올림해 요청한다', async () => {
    const { posted, user } = setup();

    await user.click(await screen.findByRole('button', { name: t.orders.request(2) }));

    const confirm = await screen.findByRole('dialog', { name: t.confirm.title });
    expect(posted).toHaveLength(0);
    expect(within(confirm).getByText('144 EA')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: t.confirm.submit }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      plantId: PLANT.plantId,
      lines: [
        {
          productionWarehouseId: 7001,
          itemId: 601,
          requestedQty: 144,
          carryUnitCount: 12,
          workOrderId: null,
        },
      ],
    });
    expect(await screen.findByText(t.requested(1))).toBeInTheDocument();
  });

  it('반납 입고 대기 수량을 열에 보이고, 요청 전에 경고한다', async () => {
    const { posted, user } = setup('/production/material-readiness?view=item', 40);

    const list = await screen.findByRole('table', { name: t.items.label });
    expect(
      within(list).getByRole('columnheader', { name: t.items.columns.returnPending }),
    ).toBeInTheDocument();
    expect(within(list).getByRole('cell', { name: '40' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.items.request(1) }));
    const confirm = within(await screen.findByRole('dialog', { name: t.confirm.title }));
    expect(confirm.getByText(t.confirm.returnPending('합성 커버 40 EA'))).toBeInTheDocument();
    await user.click(confirm.getByRole('button', { name: t.confirm.close }));
    expect(posted).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.items.request(1) }));
    await user.click(await screen.findByRole('button', { name: t.confirm.submit }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ lines: [{ itemId: 601, requestedQty: 144 }] });
  });

  it('반납 입고 대기가 없으면 경고하지 않는다', async () => {
    const { user } = setup('/production/material-readiness?view=item');

    await user.click(await screen.findByRole('button', { name: t.items.request(1) }));
    const confirm = within(await screen.findByRole('dialog', { name: t.confirm.title }));
    expect(confirm.queryByText(new RegExp(t.items.columns.returnPending))).not.toBeInTheDocument();
  });

  it('상태 칩을 누르면 그 상태만 조회한다', async () => {
    const { requested, user } = setup();

    await screen.findByRole('table', { name: t.orders.label });
    await user.click(screen.getByRole('button', { name: /준비 완료/ }));

    await waitFor(() => expect(requested.at(-1)?.searchParams.get('statusCode')).toBe('READY'));
  });
});
