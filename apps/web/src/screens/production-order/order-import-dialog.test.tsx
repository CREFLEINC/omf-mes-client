import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { OrderImportDialog } from './order-import-dialog';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const TITLES = [
  '착수예정일',
  '제조오더번호',
  '품목',
  '품목명',
  '오더수량',
  '생산수량',
  '완료예정일',
  '오더단위',
  '오더상태',
  '공정',
];

const line = (orderNo: string, itemCode: string, itemName: string, qty: number | string) => [
  new Date(Date.UTC(2026, 6, 13)),
  orderNo,
  itemCode,
  itemName,
  qty,
  0,
  new Date(Date.UTC(2026, 6, 14)),
  'EA',
  'Release',
  '010',
];

const excelFile = async (
  lines: ExcelJS.CellValue[][],
  titles: string[] = TITLES,
): Promise<File> => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('생산오더');
  sheet.getRow(3).values = titles;
  lines.forEach((values, index) => {
    sheet.getRow(4 + index).values = values;
  });
  return new File([await workbook.xlsx.writeBuffer()], 'erp-wo.xlsx', { type: XLSX_TYPE });
};

interface SentBody {
  plantId: number;
  lines: { productionOrderNo: string; storageLocationCode: string | null }[];
}

const mount = (
  answer: (path: string, body: SentBody) => unknown = () => ({
    lineCount: 0,
    errorLineCount: 0,
    lines: [],
  }),
) => {
  const posts: { path: string; body: SentBody; key: string | null }[] = [];
  const view = renderWithProviders(
    <OrderImportDialog
      plants={[{ value: '31', label: '검증 공장 31' }]}
      plantUnavailableMessage="담당 공장이 지정되지 않았습니다."
      onClose={vi.fn()}
    />,
    {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (request.method === 'POST') {
          const body = (await request.json()) as SentBody;
          posts.push({ path: url.pathname, body, key: request.headers.get('Idempotency-Key') });
          return jsonResponse(answer(url.pathname, body));
        }
        if (url.pathname.endsWith('/mdm/warehouses')) {
          return jsonResponse({
            items: [
              {
                warehouseId: 1,
                warehouseCode: 'WH40',
                warehouseName: '제품 창고',
                warehouseTypeCode: 'FINISHED',
                isActive: true,
                isDefect: false,
                isExternal: false,
              },
              {
                warehouseId: 2,
                warehouseCode: 'WH21',
                warehouseName: '생산 창고',
                warehouseTypeCode: 'PRODUCTION',
                isActive: true,
                isDefect: false,
                isExternal: false,
              },
            ],
            page: { page: 1, size: 100, total: 2 },
          });
        }
        return jsonResponse({ items: [], page: { total: 0 } });
      },
    },
  );
  return { posts, ...view };
};

const upload = async (user: ReturnType<typeof userEvent.setup>, file: File): Promise<void> => {
  await user.upload(screen.getByLabelText('엑셀 선택', { selector: 'input' }), file);
};

const chooseWarehouse = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: '입고 창고' }));
  await user.click(await screen.findByRole('option', { name: 'WH40 제품 창고' }));
};

it('엑셀을 읽어 줄을 보여 주고, 고른 줄만 입고 창고와 함께 검사한다', async () => {
  const { posts } = mount((_path, body) => ({
    lineCount: body.lines.length,
    errorLineCount: 1,
    lines: body.lines.map((sent, index) => ({
      index,
      productionOrderNo: sent.productionOrderNo,
      itemId: 1,
      itemName: null,
      warehouseName: '제품 창고',
      productionOrderId: null,
      errors: [
        {
          scope: 'field',
          field: 'productionOrderNo',
          code: 'UNIQUE_VIOLATION',
          message: '이미 등록된 ERP W/O 번호입니다.',
        },
      ],
    })),
  }));
  const user = userEvent.setup();

  await upload(
    user,
    await excelFile([
      line('PD-0001', 'ITEM-A', '제품 가', 66),
      line('PD-0002', 'ITEM-B', '제품 나', 21),
      line('PD-0003', 'ITEM-B', '제품 나', 22),
    ]),
  );

  const table = await screen.findByRole('table', { name: 'ERP W/O 줄' });
  expect(within(table).getAllByRole('row')).toHaveLength(4);
  expect(screen.getByRole('status')).toHaveTextContent('읽은 줄 3건, 선택 0건');
  expect(screen.getByRole('button', { name: '검사' })).toBeDisabled();
  expect(screen.getByText('등록할 줄을 선택하세요.')).toBeVisible();

  await user.click(screen.getByRole('checkbox', { name: 'PD-0002 선택' }));
  expect(screen.getByText('입고 창고를 선택하세요.')).toBeVisible();
  expect(screen.queryByRole('option', { name: 'WH21 생산 창고' })).toBeNull();
  await chooseWarehouse(user);
  await user.click(screen.getByRole('button', { name: '검사' }));

  expect(await screen.findByText('이미 등록된 ERP W/O 번호입니다.')).toBeVisible();
  expect(screen.getByText('오류가 있는 줄이 1건 있습니다.')).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]?.path).toBe('/planning/production-order-imports:validate');
  expect(posts[0]?.body.plantId).toBe(31);
  expect(posts[0]?.body.lines).toEqual([
    {
      productionOrderNo: 'PD-0002',
      itemCode: 'ITEM-B',
      orderQty: 21,
      uomCode: 'EA',
      plannedStartDate: '2026-07-13',
      dueDate: '2026-07-14',
      operationNo: '010',
      storageLocationCode: 'WH40',
      orderStatus: 'Release',
      producedQty: 0,
    },
  ]);
});

it('검색으로 줄을 좁혀 모두 고르고, 확인 창을 거쳐 등록한 줄은 다시 고를 수 없다', async () => {
  const { posts, queryClient } = mount((_path, body) => ({
    lineCount: body.lines.length,
    errorLineCount: 1,
    lines: body.lines.map((sent, index) => ({
      index,
      productionOrderNo: sent.productionOrderNo,
      itemId: 1,
      itemName: '제품 나',
      warehouseName: '제품 창고',
      productionOrderId: index === 0 ? 9001 : null,
      errors:
        index === 0
          ? []
          : [{ scope: 'field', field: 'itemCode', code: 'INVALID', message: '없는 품목입니다.' }],
    })),
  }));
  const worklistKey = ['production-orders', 'worklist', {}];
  queryClient.setQueryData(worklistKey, { items: [], page: { total: 0 } });
  const user = userEvent.setup();

  await upload(
    user,
    await excelFile([
      line('PD-0001', 'ITEM-A', '제품 가', 66),
      line('PD-0002', 'ITEM-B', '제품 나', 21),
      line('PD-0003', 'ITEM-B', '제품 나', 22),
    ]),
  );
  await screen.findByRole('table', { name: 'ERP W/O 줄' });
  await user.type(screen.getByRole('searchbox', { name: 'ERP W/O 줄 검색' }), 'item-b');
  expect(screen.queryByRole('checkbox', { name: 'PD-0001 선택' })).toBeNull();
  await user.click(screen.getByRole('checkbox', { name: '보이는 줄 모두 선택' }));
  expect(screen.getByRole('status')).toHaveTextContent('읽은 줄 3건, 선택 2건');
  await chooseWarehouse(user);

  await user.click(screen.getByRole('button', { name: '등록' }));
  const confirm = await screen.findByRole('dialog', { name: 'ERP W/O 등록' });
  expect(within(confirm).getByText(/선택한 2줄을 ERP W\/O 로 등록합니다/)).toBeVisible();
  expect(within(confirm).getByText(/몇 분 안에 W\/O 가 자동으로 배포됩니다/)).toBeVisible();
  expect(posts).toHaveLength(0);
  await user.click(within(confirm).getByRole('button', { name: '등록' }));

  expect(
    await screen.findByText('1건을 등록했습니다. 1건은 오류가 있어 등록하지 않았습니다.'),
  ).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]?.path).toBe('/planning/production-order-imports');
  expect(posts[0]?.key).toMatch(/\S+/);
  expect(posts[0]?.body.lines.map((sent) => sent.productionOrderNo)).toEqual([
    'PD-0002',
    'PD-0003',
  ]);
  expect(screen.getByText('등록 완료')).toBeVisible();
  expect(screen.getByText('없는 품목입니다.')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'PD-0002 선택' })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: 'PD-0003 선택' })).toBeChecked();
  expect(screen.getByRole('status')).toHaveTextContent('읽은 줄 3건, 선택 1건');
  await waitFor(() => expect(queryClient.getQueryState(worklistKey)?.isInvalidated).toBe(true));
});

it('읽지 못한 칸이 있는 줄은 고를 수 없고, 제목 줄이 없는 파일은 알린다', async () => {
  mount();
  const user = userEvent.setup();

  await upload(user, await excelFile([line('PD-0001', 'ITEM-A', '제품 가', '백 개')]));
  expect(await screen.findByText('읽지 못한 칸: 오더수량')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'PD-0001 선택' })).toBeDisabled();

  await upload(user, await excelFile([['a', 'b']], ['이름', '수량']));
  expect(await screen.findByText(/엑셀에서 ERP W\/O 줄을 찾지 못했습니다/)).toBeVisible();
  expect(screen.queryByRole('table', { name: 'ERP W/O 줄' })).toBeNull();
});

it('담당 공장을 확정할 수 없으면 사유만 보여 준다', () => {
  renderWithProviders(
    <OrderImportDialog
      plants={[]}
      plantUnavailableMessage="담당 공장이 지정되지 않았습니다."
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByText('담당 공장이 지정되지 않았습니다.')).toBeVisible();
  expect(screen.queryByRole('button', { name: '엑셀 선택' })).toBeNull();
});
