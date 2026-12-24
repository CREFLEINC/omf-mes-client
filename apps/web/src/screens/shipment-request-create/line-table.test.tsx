import { messages } from '@omf-mes/i18n';
import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render as rtlRender, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { emptyLineDraft, lineDraftsFromSalesOrder } from './line-draft';
import type { AvailableQtyLookup } from './lookups';
import { LineTable } from './line-table';
import { salesOrderDetailFixture } from './fixtures';
import { toSalesOrderDetailView } from './types';
import { lineFieldId } from './validation';

import { ApiClientProvider } from '../../patterns/api-context';

const t = messages.shipmentRequestCreate;

const render = (ui: ReactElement, onRequest?: (url: string) => void) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const apiClient = createApiClient({
    baseUrl: 'http://test.invalid',
    fetch: (input: Request | string | URL) => {
      onRequest?.(input instanceof Request ? input.url : String(input));
      return Promise.resolve(
        new Response(JSON.stringify({ items: [], page: { page: 1, size: 50, total: 0 } }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  return rtlRender(ui, { wrapper });
};

const itemNames = {
  of: (itemId: number | null) =>
    itemId === null
      ? ({ kind: 'unknown' } as const)
      : ({ kind: 'named', label: 'SAMPLE-ITEM-01 · 합성 품목 가' } as const),
};
const uomLookup = {
  entries: [{ value: '8401', label: 'SAMPLE-UOM-EA · 개', isActive: true }],
  isError: false,
  isLoading: false,
};

const uomOptions = [{ value: '8401', label: 'SAMPLE-UOM-EA · 개' }];

const warehouseProps = {
  warehouseOptions: [
    {
      label: '합성 사업부 가 활성 창고(불량창고 제외)',
      options: [
        { value: '9101', label: '완제품창고 A (1공장)' },
        { value: '9102', label: '완제품창고 B (2공장)' },
      ],
    },
  ],
  hasBusinessUnit: true,
  onChangeWarehouse: vi.fn(),
  onSplit: vi.fn(),
  salesOrderNo: 'SAMPLE-SO-0001',
};

const noAvailableQty: AvailableQtyLookup = {
  of: () => ({ kind: 'unasked' }),
  refetchAll: () => undefined,
};

describe('LineTable — 지시서 경유', () => {
  const rows = lineDraftsFromSalesOrder(toSalesOrderDetailView(salesOrderDetailFixture).lines);

  it('품목코드 · 품목명을 두 칸 한 줄로, 요청 수량은 읽기 전용 글자로 보인다(상세 개선안 A)', () => {
    render(
      <LineTable
        mode="fromOrder"
        rows={rows}
        errors={{}}
        itemNames={itemNames}
        uomLookup={uomLookup}
        onSelectItem={vi.fn()}
        uomOptions={uomOptions}
        availableQty={noAvailableQty}
        onPatch={vi.fn()}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
    );

    expect(screen.getByText('SAMPLE-ITEM-01')).toBeInTheDocument();
    expect(screen.getByText('합성 품목 가')).toBeInTheDocument();
    expect(screen.queryByLabelText(t.lineTable.itemLabel(1))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.lineTable.requestedQtyLabel(1))).not.toBeInTheDocument();
  });
});

describe('LineTable — 단독 생성', () => {
  it('품목·단위 선택칸과 요청 수량 입력칸을 낸다(완료 조건 C3)', () => {
    render(
      <LineTable
        mode="standalone"
        rows={[emptyLineDraft()]}
        errors={{}}
        itemNames={itemNames}
        uomLookup={uomLookup}
        onSelectItem={vi.fn()}
        uomOptions={uomOptions}
        availableQty={noAvailableQty}
        onPatch={vi.fn()}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
    );

    expect(screen.getByLabelText(t.lineTable.itemLabel(1))).toBeInTheDocument();
    expect(screen.getByLabelText(t.lineTable.uomLabel(1))).toBeInTheDocument();
    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toBeInTheDocument();
  });

  it('품목 선택지는 제품 · 반제품 · 상품만 묻는다', async () => {
    const urls: string[] = [];
    render(
      <LineTable
        mode="standalone"
        rows={[emptyLineDraft()]}
        errors={{}}
        itemNames={itemNames}
        uomLookup={uomLookup}
        onSelectItem={vi.fn()}
        uomOptions={uomOptions}
        availableQty={noAvailableQty}
        onPatch={vi.fn()}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
      (url) => urls.push(url),
    );

    await userEvent.click(screen.getByLabelText(t.lineTable.itemLabel(1)));

    await vi.waitFor(() => {
      const itemQuery = urls.find((url) => url.includes('/mdm/items'));
      expect(itemQuery).toBeDefined();
      expect(new URL(itemQuery ?? '').searchParams.get('itemTypeCode')).toBe(
        'FINISHED,SEMI_FINISHED,MERCHANDISE',
      );
    });
  });

  it('단위를 고르면 줄 초안에 uomId를 반영한다', async () => {
    const onPatch = vi.fn<(key: string, patch: Record<string, unknown>) => void>();
    const user = userEvent.setup();
    const row = emptyLineDraft();

    render(
      <LineTable
        mode="standalone"
        rows={[row]}
        errors={{}}
        itemNames={itemNames}
        uomLookup={uomLookup}
        onSelectItem={vi.fn()}
        uomOptions={uomOptions}
        availableQty={noAvailableQty}
        onPatch={onPatch}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
    );

    await user.click(screen.getByLabelText(t.lineTable.uomLabel(1)));
    await user.click(screen.getByRole('option', { name: 'SAMPLE-UOM-EA · 개' }));

    expect(onPatch).toHaveBeenCalledWith(row.key, { uomId: '8401' });
  });

  it('배정 수량을 고치면 onPatch를 부른다', async () => {
    const onPatch = vi.fn<(key: string, patch: Record<string, unknown>) => void>();
    const user = userEvent.setup();
    const [row] = [emptyLineDraft()];

    render(
      <LineTable
        mode="standalone"
        rows={[row!]}
        errors={{}}
        itemNames={itemNames}
        uomLookup={uomLookup}
        onSelectItem={vi.fn()}
        uomOptions={uomOptions}
        availableQty={noAvailableQty}
        onPatch={onPatch}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
    );

    await user.type(screen.getByLabelText(t.lineTable.allocatedQtyLabel(1)), '5');

    expect(onPatch).toHaveBeenCalled();
  });
});
