import { messages } from '@omf-mes/i18n';
import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render as rtlRender, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AssignmentFormPane, type AssignmentFormPaneProps } from './assignment-form-pane';
import { emptyLineDraft } from './line-draft';
import type { SalesOrderDetailView, ShipmentRequestLineDraft } from './types';

import { ApiClientProvider } from '../../patterns/api-context';

const t = messages.shipmentRequestCreate;

const render = (ui: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const apiClient = createApiClient({
    baseUrl: 'http://test.invalid',
    fetch: () =>
      Promise.resolve(
        new Response(JSON.stringify({ items: [], page: { page: 1, size: 50, total: 0 } }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  return rtlRender(ui, { wrapper });
};

const order: SalesOrderDetailView = {
  salesOrderId: 8101,
  salesOrderNo: 'SAMPLE-SO-0001',
  customerId: 8201,
  shipToPartnerId: 8211,
  orderDate: '2026-08-10',
  statusCode: 'RECEIVED',
  shipStatusCode: 'NOT_STARTED',
  erpOrderTypeCode: 'FOC',
  lines: [],
};

const orderLine = (): ShipmentRequestLineDraft => ({
  ...emptyLineDraft(),
  salesOrderLineId: 8601,
  itemId: '8301',
  requestedQty: '80',
  allocatedQty: '80',
  uomId: '8401',
  salesOrderLineNo: 1,
});

const baseProps = (overrides: Partial<AssignmentFormPaneProps> = {}): AssignmentFormPaneProps => ({
  order,
  customerLabel: 'SAMPLE-CUST-01 · 합성 고객 가',
  shipToPartnerLabel: 'SAMPLE-SHIP-01 · 합성 납품처 가',
  businessUnitId: '7001',
  requestedShipDate: '',
  businessUnitOptions: [{ value: '7001', label: '합성 사업부 가' }],
  headerErrors: {},
  onChangeHeader: vi.fn(),
  lines: [orderLine()],
  lineErrors: {},
  uomLookup: {
    entries: [{ value: '8401', label: 'SAMPLE-UOM-EA · 개', isActive: true }],
    isError: false,
    isLoading: false,
  },
  itemNames: { of: () => ({ kind: 'named', label: 'SAMPLE-ITEM-01 · 합성 품목 가' }) as const },
  availableQty: { of: () => ({ kind: 'unasked' }), refetchAll: () => undefined },
  onPatchLine: vi.fn(),
  onRemoveLine: vi.fn(),
  warehouseOptions: [],
  onChangeWarehouse: vi.fn(),
  onChangeAllWarehouses: vi.fn(),
  onSetAllInspection: vi.fn(),
  onSplit: vi.fn(),
  splitGroups: [],
  warehouseNameOf: () => undefined,
  clearedWarehouseCount: 0,
  businessUnitName: '합성 사업부 가',
  isLocked: false,
  submitBlockReason: null,
  banner: null,
  created: null,
  onSubmit: vi.fn(),
  ...overrides,
});

describe('AssignmentFormPane — 표 제목 줄 · 단추 줄', () => {
  it('검사 머리 칸을 누르면 모든 줄을 켜라고 알린다', async () => {
    const onSetAllInspection = vi.fn<(required: boolean) => void>();
    const user = userEvent.setup();

    render(<AssignmentFormPane {...baseProps({ onSetAllInspection })} />);
    await user.click(screen.getByRole('checkbox', { name: t.lineTable.inspectionAll }));

    expect(onSetAllInspection).toHaveBeenCalledWith(true);
  });

  it('막힌 사유가 없으면 편성 버튼이 열려 있고 누르면 알린다', async () => {
    const onSubmit = vi.fn<() => void>();
    const user = userEvent.setup();

    render(<AssignmentFormPane {...baseProps({ onSubmit })} />);
    const button = screen.getByRole('button', { name: t.actions.submit });

    expect(button).toBeEnabled();
    await user.click(button);

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
