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

/** 품목 칸(`ItemSelect`)은 서버에 품목을 묻는다 — 빈 목록을 내려주는 합성 서버로 감싼다(#360). */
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

describe('AssignmentFormPane — 머리 표(상세 개선안 A)', () => {
  it('S/O 번호 · 출하 진행 · 고객 · 납품처 · ERP 주문 유형을 값으로 보이고 고객은 선택칸이 아니다', () => {
    render(<AssignmentFormPane {...baseProps()} />);

    expect(screen.getByText('SAMPLE-SO-0001')).toBeInTheDocument();
    expect(screen.getByText(t.shipStatus.NOT_STARTED)).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-CUST-01 · 합성 고객 가')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-SHIP-01 · 합성 납품처 가')).toBeInTheDocument();
    expect(screen.getByText('FOC')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /고객/ })).not.toBeInTheDocument();
  });

  it('사업부가 하나뿐이면 선택칸 없이 값 글자다', () => {
    render(<AssignmentFormPane {...baseProps()} />);

    expect(screen.getByText('합성 사업부 가')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: t.fields.businessUnit })).not.toBeInTheDocument();
  });

  it('사업부가 둘 이상이면 선택칸이다', () => {
    render(
      <AssignmentFormPane
        {...baseProps({
          businessUnitOptions: [
            { value: '7001', label: '합성 사업부 가' },
            { value: '7002', label: '합성 사업부 나' },
          ],
        })}
      />,
    );

    expect(screen.getByRole('combobox', { name: t.fields.businessUnit })).toBeInTheDocument();
  });

  it('「고칠 수 없습니다」 · 줄번호 안내 문장을 두지 않는다', () => {
    render(<AssignmentFormPane {...baseProps()} />);

    expect(screen.queryByText(/고칠 수 없습니다/)).not.toBeInTheDocument();
    expect(screen.queryByText(/줄번호/)).not.toBeInTheDocument();
  });

  it('라인 추가 버튼이 없다 — S/O 가 정한 줄이다', () => {
    render(<AssignmentFormPane {...baseProps()} />);

    expect(screen.queryByRole('button', { name: t.actions.addLine })).not.toBeInTheDocument();
  });
});

describe('AssignmentFormPane — 편성할 수 없는 S/O', () => {
  it('ERP 에서 취소된 S/O 는 표 · 단추 없이 한 줄 안내만 보인다', () => {
    render(
      <AssignmentFormPane
        {...baseProps({
          order: { ...order, statusCode: 'CANCELLED', shipStatusCode: 'CANCELLED' },
        })}
      />,
    );

    expect(screen.getByText(t.blocked.cancelled)).toBeInTheDocument();
    expect(screen.getByText(t.shipStatus.CANCELLED)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.submit })).not.toBeInTheDocument();
  });

  it('남은 줄이 없으면 「편성할 줄이 없습니다」 한 줄이다', () => {
    render(<AssignmentFormPane {...baseProps({ lines: [] })} />);

    expect(screen.getByText(t.blocked.noRemaining)).toBeInTheDocument();
  });

  it('출하 완료라 남은 줄이 없으면 출하 요청일 · 사업부를 고칠 수 없다', () => {
    render(
      <AssignmentFormPane
        {...baseProps({
          order: { ...order, shipStatusCode: 'COMPLETED' },
          lines: [],
          businessUnitOptions: [
            { value: '7001', label: '합성 사업부 가' },
            { value: '7002', label: '합성 사업부 나' },
          ],
        })}
      />,
    );

    expect(screen.getByText(t.shipStatus.COMPLETED)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.dialog.requestedShipDate)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.fields.businessUnit })).toBeDisabled();
  });
});

describe('AssignmentFormPane — 표 제목 줄 · 단추 줄', () => {
  it('줄 수와 배정 합을 단추 줄 왼쪽에 보인다', () => {
    render(<AssignmentFormPane {...baseProps({ lines: [orderLine(), orderLine()] })} />);

    expect(screen.getByText(t.lineTable.lineCount(2))).toBeInTheDocument();
    expect(screen.getByText(t.actionBar.summary(2, '160 SAMPLE-UOM-EA'))).toBeInTheDocument();
  });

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

  it('막힌 사유가 있으면 잠기고 사유를 단추 옆에 보인다', () => {
    render(
      <AssignmentFormPane
        {...baseProps({ submitBlockReason: t.actionReasons.requestedShipDateMissing })}
      />,
    );

    expect(screen.getByRole('button', { name: t.actions.submit })).toBeDisabled();
    expect(screen.getByText(t.actionReasons.requestedShipDateMissing)).toBeInTheDocument();
  });
});
