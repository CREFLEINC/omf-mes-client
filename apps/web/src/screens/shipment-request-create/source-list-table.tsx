import { Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { ShipStatusChip } from './ship-status-chip';
import type { SalesOrderView } from './types';

const t = messages.shipmentRequestCreate;

const WIDTH = {
  salesOrderNo: '152px',
  status: '128px',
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
      width: WIDTH.salesOrderNo,
      align: 'center',
      render: (row) => row.salesOrderNo,
    },
    {
      key: 'customer',
      header: t.table.customer,
      render: (row) => {
        const customer = lookupDisplayLabel(customerLookup, row.customerId);
        return (
          <CutHint className="cut-hint-text" text={customer}>
            {customer}
          </CutHint>
        );
      },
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
      width: WIDTH.status,
      align: 'center',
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
    <ListTable
      label={t.panes.source}
      storageKey="omf-mes:shipment-request-create:columns:sources"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.salesOrderId)}
      pick={{
        currentId: selectedSalesOrderId === null ? null : String(selectedSalesOrderId),
        onPick: (row) => {
          onSelect(row.salesOrderId);
        },
        label: (row) => t.table.selectRow(row.salesOrderNo),
      }}
      empty={emptySlot()}
    />
  );
};
