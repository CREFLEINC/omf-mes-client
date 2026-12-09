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

/** 품목 이름은 번호 하나씩 푼다 — 목록 첫 쪽에 기대지 않는다(`useItemNames`). */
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

/** 피처 012 — 출고 창고 칸에 필요한 것. 사업부를 골랐고 창고 둘이 있다. */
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
    /* 요청 수량 입력칸이 없다 — 글자로만 보인다. */
    expect(screen.queryByLabelText(t.lineTable.requestedQtyLabel(1))).not.toBeInTheDocument();
  });

  it('행 조작 열이 없다 — 지시서 경유는 라인을 더하거나 뺄 수 없다(완료 조건 C2)', () => {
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

    expect(screen.queryByRole('button', { name: t.dialog.removeLine })).not.toBeInTheDocument();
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

  it('한 줄뿐이면 행 삭제가 잠긴다', () => {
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

    expect(screen.getByRole('button', { name: t.dialog.removeLine })).toBeDisabled();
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

  it('가용보다 배정이 많으면 표식이 붙는다(완료 조건 C5) — 막지 않는다', () => {
    const row = { ...emptyLineDraft(), itemId: '8301', allocatedQty: '80' };
    const availableQty: AvailableQtyLookup = {
      of: () => ({ kind: 'qty', value: 60 }),
      refetchAll: () => undefined,
    };

    render(
      <LineTable
        mode="standalone"
        rows={[row]}
        errors={{}}
        itemNames={itemNames}
        uomLookup={uomLookup}
        onSelectItem={vi.fn()}
        uomOptions={uomOptions}
        availableQty={availableQty}
        onPatch={vi.fn()}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
    );

    expect(screen.getByLabelText(t.lineTable.allocatedQtyLabel(1))).toBeEnabled();
    expect(screen.getAllByText(/ 부족$/u).length).toBeGreaterThan(0);
  });

  /*
   * ⛔ **단위는 줄마다 «한 번»만 선다**(사용자 지시 2026-09-18). 종전에는 요청·배정 수량 아래에
   *    보조 문구로 단위를 또 달았고, 그 한 줄이 입력칸을 밀어 올려 줄마다 높이가 달라 보였다.
   * ⭐ 게다가 `shipment_request_line` 의 단위 칸은 `uom_id` **하나**라 요청과 배정이 다른 단위를
   *    쓸 수 있는 구조가 아니다 — 수량마다 단위를 적는 것은 **없는 차이를 있는 것처럼** 보이게 한다.
   */
  it('단위를 줄마다 한 번만 보인다 — 수량 칸 아래에 다시 적지 않는다', () => {
    render(
      <LineTable
        mode="standalone"
        rows={[{ ...emptyLineDraft(), itemId: '8301', uomId: '8401', requestedQty: '10' }]}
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

    expect(screen.getAllByText('SAMPLE-UOM-EA · 개')).toHaveLength(1);
  });

  /* 지시서 경유도 같다 — 두 모드가 같은 모양이어야 한 열을 두 뜻으로 읽지 않는다. */
  it('지시서 경유는 단위를 코드만 줄마다 한 번 보인다(상세 개선안 A — 「EA · 개」 되풀이 대신)', () => {
    const orderRows = lineDraftsFromSalesOrder(
      toSalesOrderDetailView(salesOrderDetailFixture).lines,
    );

    render(
      <LineTable
        mode="fromOrder"
        rows={orderRows}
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

    expect(screen.getAllByText('SAMPLE-UOM-EA')).toHaveLength(orderRows.length);
    expect(screen.queryByText('SAMPLE-UOM-EA · 개')).not.toBeInTheDocument();
  });

  /*
   * ⛔ **걷은 두 열이 되살아나지 않는다**(사용자 결정 2026-09-18). 표시만 없앤 것이 아니라
   *    입력 자리를 없앴다 — 남아 있으면 사용자가 채운 값이 본문에 실리지 않고 조용히 사라진다.
   */
  it('고객 LOT 요구·잔여 유효기간 칸이 서지 않는다', () => {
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

    expect(screen.queryByRole('columnheader', { name: '고객 LOT 요구' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /잔여 유효기간/u })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /고객 LOT/u })).not.toBeInTheDocument();
  });

  it('팝업 문구 — 「검사 요청」 · 「관리」 열, 「품목 행 삭제」 단추, 고른 품목 전체 이름은 title(#360)', () => {
    const row = { ...emptyLineDraft(), itemId: '8301' };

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
        onPatch={vi.fn()}
        onRemove={vi.fn()}
        {...warehouseProps}
      />,
    );

    expect(screen.getByRole('columnheader', { name: t.dialog.inspection })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: t.dialog.rowActions })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.dialog.removeLine })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.lineTable.itemLabel(1) })).toHaveTextContent(
      'SAMPLE-ITEM-01 · 합성 품목 가',
    );
  });
});

/* 사용자 결정 2026-12-09 안 A — 검사를 켠 줄의 품목에 OQC 기준이 없으면 체크 뒤에 「기준 없음」. */
describe('LineTable — 검사 기준 없음 표시', () => {
  const draft = (patch: Partial<ReturnType<typeof emptyLineDraft>>) => ({
    ...emptyLineDraft(),
    itemId: '8301',
    uomId: '8401',
    ...patch,
  });

  const renderStandalone = (
    rows: ReturnType<typeof emptyLineDraft>[],
    isInspectionPlanMissing?: (itemId: string) => boolean,
  ) =>
    render(
      <LineTable
        mode="standalone"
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
        isInspectionPlanMissing={isInspectionPlanMissing}
      />,
    );

  it('검사를 켠 줄이고 기준이 없을 때만 붙는다', () => {
    renderStandalone(
      [
        draft({ shippingInspectionRequired: true }),
        draft({ shippingInspectionRequired: false }),
        draft({ itemId: '8302', shippingInspectionRequired: true }),
      ],
      (itemId) => itemId === '8301',
    );

    expect(screen.getAllByText(t.lineTable.inspectionPlanMissing)).toHaveLength(1);
  });

  it('기준 상태를 모르면(묻는 중 · 실패) 아무것도 붙지 않는다', () => {
    renderStandalone([draft({ shippingInspectionRequired: true })]);

    expect(screen.queryByText(t.lineTable.inspectionPlanMissing)).toBeNull();
  });
});
