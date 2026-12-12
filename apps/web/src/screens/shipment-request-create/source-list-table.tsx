import { Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { ShipStatusChip } from './ship-status-chip';
import type { SalesOrderView } from './types';

const t = messages.shipmentRequestCreate;

const WIDTH = {
  status: '96px',
  orderDate: '112px',
} as const;

export interface SourceListTableProps {
  rows: SalesOrderView[];
  isLoading: boolean;
  isBeyondLast: boolean;
  selectedSalesOrderId: number | null;
  customerLookup: LookupSource;
  onSelect: (salesOrderId: number) => void;
  onFirstPage: () => void;
}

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
