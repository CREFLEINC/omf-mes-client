import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { ItemLinesView } from './item-lines-view';

vi.mock('../../patterns/item-text');

const link = (overrides: Record<string, unknown>) => ({
  itemProductionLineId: 1,
  plantId: 31,
  itemId: 501,
  itemCode: 'A3EPWY2',
  itemName: 'FS-534',
  productionLineId: 88,
  lineCode: 'OP1',
  lineName: 'FS-53x',
  nameVi: null,
  isDefault: true,
  priorityNo: 100,
  isActive: true,
  remarks: null,
  versionNo: 3,
  ...overrides,
});

const ROWS = [
  link({}),
  link({
    itemProductionLineId: 2,
    itemId: 502,
    itemCode: 'AAR5WY1',
    itemName: 'FS-540',
    productionLineId: 89,
    lineCode: 'OP2',
    lineName: 'FS-54x',
    isDefault: false,
    priorityNo: 200,
  }),
];

interface Sent {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  headers: Headers;
}

const mount = () => {
  const sent: Sent[] = [];
  renderWithProviders(
    <ItemLinesView
      plantId="31"
      plantName="OA Plant"
      enabled
      lineOptions={[
        { value: '88', label: 'OP1 FS-53x' },
        { value: '89', label: 'OP2 FS-54x' },
      ]}
      activeLineOptions={[
        { value: '88', label: 'OP1 FS-53x' },
        { value: '89', label: 'OP2 FS-54x' },
      ]}
      splitter={{ label: '폭 나누기', collapseLabel: '목록 접기', expandLabel: '목록 펴기' }}
    />,
    {
      fetch: async (request) => {
        const url = new URL(request.url);
        const body = request.method === 'GET' ? null : ((await request.json()) as unknown);
        sent.push({
          method: request.method,
          path: url.pathname,
          query: url.searchParams,
          body,
          headers: request.headers,
        });
        if (url.pathname.endsWith('/mdm/item-production-lines') && request.method === 'GET') {
          return jsonResponse({ items: ROWS, page: { page: 1, size: 50, total: 2 } });
        }
        if (url.pathname.endsWith('/mdm/item-production-lines') && request.method === 'POST') {
          return jsonResponse(link({ itemProductionLineId: 9, ...(body as object) }), {
            status: 201,
          });
        }
        if (url.pathname.includes('/mdm/item-production-lines/')) {
          return jsonResponse(link({ ...(body as object), versionNo: 4 }));
        }
        if (url.pathname.endsWith('/mdm/items')) {
          return jsonResponse({
            items: [{ itemId: 777, itemCode: 'A4F4WY2', itemName: 'SD-510', isActive: true }],
            page: { page: 1, size: 50, total: 1 },
          });
        }
        return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
      },
    },
  );
  return { sent };
};

const listRequests = (sent: Sent[]) =>
  sent.filter(
    (request) => request.method === 'GET' && request.path.endsWith('/mdm/item-production-lines'),
  );

it('공장의 생산 품목을 보여 주고 생산라인으로 거른다', async () => {
  const { sent } = mount();
  const user = userEvent.setup();

  const table = await screen.findByRole('table', { name: '생산 품목 목록' });
  expect(within(table).getByText('A3EPWY2')).toBeVisible();
  expect(within(table).getByText('AAR5WY1')).toBeVisible();
  expect(listRequests(sent)[0]?.query.get('plantId')).toBe('31');

  await user.click(screen.getByRole('combobox', { name: '생산라인' }));
  await user.click(await screen.findByRole('option', { name: 'OP2 FS-54x' }));
  await user.click(screen.getByRole('button', { name: '조회' }));

  await waitFor(() => {
    expect(listRequests(sent).at(-1)?.query.get('productionLineId')).toBe('89');
  });
});

it('고른 연결을 수정하면 판 번호를 If-Match 로 실어 보낸다', async () => {
  const { sent } = mount();
  const user = userEvent.setup();

  await user.click(await screen.findByRole('button', { name: 'AAR5WY1 OP2 선택' }));
  const detail = screen.getByRole('region', { name: '생산 품목 상세' });
  expect(within(detail).getByText('FS-540')).toBeVisible();
  await user.click(within(detail).getByRole('button', { name: '수정' }));

  const dialog = await screen.findByRole('dialog', { name: '생산 품목 수정' });
  const priority = within(dialog).getByRole('textbox', { name: /우선순위/ });
  await user.clear(priority);
  await user.type(priority, '50');
  await user.click(within(dialog).getByRole('button', { name: '저장' }));

  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: '생산 품목 수정' })).toBeNull();
  });
  const put = sent.find((request) => request.method === 'PUT');
  expect(put?.path).toMatch(/\/mdm\/item-production-lines\/2$/);
  expect(put?.headers.get('If-Match')).toBe('3');
  expect(put?.body).toEqual({
    productionLineId: 89,
    isDefault: false,
    priorityNo: 50,
    isActive: true,
    remarks: null,
  });
});

it('품목과 생산라인을 고르지 않으면 등록하지 않는다', async () => {
  const { sent } = mount();
  const user = userEvent.setup();

  await screen.findByRole('table', { name: '생산 품목 목록' });
  await user.click(screen.getByRole('button', { name: '생산 품목' }));
  const dialog = await screen.findByRole('dialog', { name: '생산 품목 등록' });
  await user.click(within(dialog).getByRole('button', { name: '저장' }));

  expect(within(dialog).getAllByText('필수 항목입니다.')).toHaveLength(2);
  expect(sent.some((request) => request.method === 'POST')).toBe(false);
});

it('품목과 생산라인을 골라 등록한다', async () => {
  const { sent } = mount();
  const user = userEvent.setup();

  await screen.findByRole('table', { name: '생산 품목 목록' });
  await user.click(screen.getByRole('button', { name: '생산 품목' }));
  const dialog = await screen.findByRole('dialog', { name: '생산 품목 등록' });

  await user.click(within(dialog).getByRole('combobox', { name: /품목/ }));
  await user.click(await screen.findByRole('option', { name: /A4F4WY2/ }));
  await user.click(within(dialog).getByRole('combobox', { name: /생산라인/ }));
  await user.click(await screen.findByRole('option', { name: 'OP1 FS-53x' }));
  await user.click(within(dialog).getByRole('button', { name: '저장' }));

  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: '생산 품목 등록' })).toBeNull();
  });
  const post = sent.find((request) => request.method === 'POST');
  expect(post?.headers.get('Idempotency-Key')).not.toBeNull();
  expect(post?.body).toEqual({
    plantId: 31,
    itemId: 777,
    productionLineId: 88,
    isDefault: true,
    priorityNo: 100,
    remarks: null,
  });
});
