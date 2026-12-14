import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { FitLine } from '../../patterns/fit-line';
import { ListTable } from '../../patterns/list-table';
import type { StatusWord } from '../../patterns/status-words';
import { isOrderOverdue } from './overdue';
import { formatDate } from './period';
import { orEmpty, OrderStateCell, receiptLinesOf } from './receipt-status';
import { STAGE_GROUP_WORDS, stageGroupTone, stageLead } from './stage';
import type { OrderSort, OrderSortKey, PurchaseOrderSummary } from './types';

const t = messages.inboundSchedule;

const SORT_KEY_OF_COLUMN: Readonly<Record<string, OrderSortKey>> = {
  receiptStatusCode: 'overdue',
  expectedReceiptDate: 'expectedReceiptDate',
  purchaseOrderNo: 'purchaseOrderNo',
  inboundStage: 'inboundStage',
  supplierName: 'supplierName',
  orderDate: 'orderDate',
};

const HANGUL = /[가-힣]/;

export const shortOrderTypeName = (name: string): string => {
  const latinAt = name.search(/[A-Za-z]/);
  if (latinAt <= 0) return name;
  const head = name.slice(0, latinAt).replace(/[\s(]+$/, '');
  return HANGUL.test(head) ? head : name;
};

const columnOfSortKey = (key: OrderSortKey): string =>
  Object.entries(SORT_KEY_OF_COLUMN).find(([, value]) => value === key)?.[0] ?? key;

export interface OrderTableProps {
  rows: PurchaseOrderSummary[];
  isLoading: boolean;
  hasQuery: boolean;
  isBeyondLast: boolean;
  today: string;
  selectedId: number | null;
  onSelect: (purchaseOrderId: number) => void;
  onClearSelection: () => void;
  onFirstPage: () => void;
  sort: OrderSort | null;
  onSortChange: (next: OrderSort | null) => void;
  orderTypeNameOf: (code: string | null | undefined) => string;
}

const ProgressCell = ({ row }: { row: PurchaseOrderSummary }) => {
  const lead = stageLead(row.inboundStageCounts);

  if (lead === null) {
    return row.receiptStatusCode === 'NOT_STARTED' ? (
      <Chip variant="status" status="idle" size="sm">
        {'Open' satisfies StatusWord}
      </Chip>
    ) : (
      t.values.empty
    );
  }

  return (
    <Chip variant="status" status={stageGroupTone(lead.group)} size="sm">
      {STAGE_GROUP_WORDS[lead.group]}
    </Chip>
  );
};

export const OrderTable = ({
  rows,
  isLoading,
  hasQuery,
  isBeyondLast,
  today,
  selectedId,
  onSelect,
  onClearSelection,
  onFirstPage,
  sort,
  onSortChange,
  orderTypeNameOf,
}: OrderTableProps) => {
  const columns: Column<PurchaseOrderSummary>[] = [
    {
      key: 'receiptStatusCode',
      sortable: true,
      header: t.table.receiptStatus,
      align: 'center',
      width: '72px',
      render: (row) => (
        <OrderStateCell code={row.receiptStatusCode} overdue={isOrderOverdue(row, today)} />
      ),
    },
    {
      key: 'expectedReceiptDate',
      sortable: true,
      header: t.table.expectedReceiptDate,
      align: 'center',
      width: '100px',
      render: (row) =>
        row.expectedReceiptDate == null ? t.values.noDueDate : formatDate(row.expectedReceiptDate),
    },
    {
      key: 'supplierName',
      sortable: true,
      header: t.table.supplierName,
      render: (row) => <FitLine text={orEmpty(row.supplierName)} />,
    },
    {
      key: 'purchaseOrderNo',
      sortable: true,
      header: t.table.purchaseOrderNo,
      width: '104px',
      render: (row) => row.purchaseOrderNo,
    },
    {
      key: 'erpOrderTypeCode',
      header: t.table.orderType,
      align: 'center',
      width: '88px',
      render: (row) => <FitLine text={shortOrderTypeName(orderTypeNameOf(row.erpOrderTypeCode))} />,
    },
    {
      key: 'inboundStage',
      sortable: true,
      header: t.table.progress,
      align: 'center',
      width: '96px',
      render: (row) => <ProgressCell row={row} />,
    },
    {
      key: 'receivedLineCount',
      header: t.table.receiptLines,
      width: '80px',
      align: 'end',
      render: (row) => receiptLinesOf(row),
    },
    {
      key: 'orderDate',
      sortable: true,
      header: t.table.orderDate,
      align: 'center',
      width: '100px',
      render: (row) => formatDate(row.orderDate),
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode => {
    if (!hasQuery) {
      return (
        <EmptyState
          size="sm"
          title={t.empty.notQueriedTitle}
          description={t.empty.notQueriedDescription}
        />
      );
    }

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
    <ListTable
      label={t.panes.orders}
      storageKey="omf-mes:inbound-schedule:columns:orders:v3"
      minWidth="45.5rem"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.purchaseOrderId)}
      pick={{
        columnKey: 'purchaseOrderNo',
        label: (row) => t.actions.selectOrder(row.purchaseOrderNo),
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => {
          onSelect(row.purchaseOrderId);
        },
        onUnpick: onClearSelection,
      }}
      sort={sort === null ? null : { key: columnOfSortKey(sort.key), direction: sort.direction }}
      onSortChange={(next: SortState | null) => {
        const key = next === null ? undefined : SORT_KEY_OF_COLUMN[next.key];

        onSortChange(
          next === null || key === undefined ? null : { key, direction: next.direction },
        );
      }}
      empty={emptySlot()}
    />
  );
};
