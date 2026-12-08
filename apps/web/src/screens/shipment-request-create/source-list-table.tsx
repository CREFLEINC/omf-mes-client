import { Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { ShipStatusChip } from './ship-status-chip';
import type { SalesOrderView } from './types';

const t = messages.shipmentRequestCreate;

/**
 * 열 폭. **좌 칸(2fr, 최소 320px)에 놓이는 표라 `.wide-table`을 붙이지 않는다** — 그 최소 폭은
 * 928px이라 이 칸에서는 언제나 가로 스크롤이 생긴다(`docs/layout-conventions.md` W-CO-02가
 * 이미 같은 판정을 남겼다: 좌 칸의 표에는 붙이지 않는다).
 */
const WIDTH = {
  status: '96px',
  orderDate: '112px',
} as const;

export interface SourceListTableProps {
  rows: SalesOrderView[];
  isLoading: boolean;
  isBeyondLast: boolean;
  /** 지금 편성 폼이 겨눈 지시서. `null`이면 아무것도 고르지 않았거나 단독 생성 중이다. */
  selectedSalesOrderId: number | null;
  customerLookup: LookupSource;
  onSelect: (salesOrderId: number) => void;
  onFirstPage: () => void;
}

/**
 * 좌측 ERP S/O 목록 — ERP S/O 번호를 누르면 그 S/O 로 편성 폼이 선다(완료 조건 C2).
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const SourceListTable = ({
  rows,
  isLoading,
  isBeyondLast,
  selectedSalesOrderId,
  customerLookup,
  onSelect,
  onFirstPage,
}: SourceListTableProps) => {
  const columns: Column<SalesOrderView>[] = [
    {
      key: 'salesOrderNo',
      header: t.table.salesOrderNo,
      render: (row) => (
        <Button
          variant="text"
          className={ROW_PICK_CLASS}
          aria-label={t.table.selectRow(row.salesOrderNo)}
          aria-pressed={row.salesOrderId === selectedSalesOrderId}
          onClick={() => {
            onSelect(row.salesOrderId);
          }}
        >
          {row.salesOrderNo}
        </Button>
      ),
    },
    {
      key: 'customer',
      header: t.table.customer,
      render: (row) => lookupDisplayLabel(customerLookup, row.customerId),
    },
    {
      key: 'orderDate',
      header: t.table.orderDate,
      align: 'center',
      width: WIDTH.orderDate,
      render: (row) => row.orderDate,
    },
    {
      key: 'statusCode',
      header: t.table.status,
      align: 'center',
      width: WIDTH.status,
      /* 출하 진행(서버 `shipStatusCode`)을 한국어 칩으로 — 「CANCELLED」 같은 원본 코드를 보이지 않는다(상세 개선안 A). */
      render: (row) => (
        <ShipStatusChip shipStatusCode={row.shipStatusCode} statusCode={row.statusCode} />
      ),
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.sourceList}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode => {
    if (isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        title={t.empty.noResultTitle}
        description={t.empty.noResultDescription}
      />
    );
  };

  return (
    /* 줄 아무 곳이나 눌러 고른다(#360) — 배치에 끼지 않는 상자(`display: contents`)가 누름만 받는다. */
    <div className="row-pick-box" {...rowPickHandlers}>
      <Table
        density="compact"
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.salesOrderId)}
        empty={emptySlot()}
      />
    </div>
  );
};
