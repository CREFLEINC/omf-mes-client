import { Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { OneLine } from '../../patterns/po-board';
import { splitCodeName } from '../../patterns/split-code-name';
import { ErpListTable } from '../erp-item/erp-data-parts';
import { displayOr, formatQty, reworkLabel } from './format';
import { ProgressChip } from './progress';
import type { ErpProductionOrder } from './types';

const t = messages.erpProductionOrder;

export interface ErpProductionOrderNames {
  itemNameOf: (itemId: number) => string;
  uomNameOf: (uomId: number) => string;
  storageLocationOf: (code: string) => string;
  statusNameOf: (code: string) => string;
}

const storageLocationLabel = (row: ErpProductionOrder, names: ErpProductionOrderNames): string =>
  row.erpStorageLocationCode === undefined || row.erpStorageLocationCode === ''
    ? t.values.missing
    : names.storageLocationOf(row.erpStorageLocationCode);

const StatusChip = ({ label }: { label: string }) => (
  <Chip variant="status" size="sm">
    {label}
  </Chip>
);

export interface ErpProductionOrderListPaneProps extends ErpProductionOrderNames {
  rows: ErpProductionOrder[];
  isLoading: boolean;
  isBeyondLast: boolean;
}

export const ErpProductionOrderListPane = ({
  rows,
  isLoading,
  isBeyondLast,
  ...names
}: ErpProductionOrderListPaneProps) => {
  const hasDueDate = rows.some((row) => row.dueDate !== undefined && row.dueDate !== '');
  const columns: Column<ErpProductionOrder>[] = [
    { key: 'productionOrderNo', header: t.fields.productionOrderNo, width: '144px' },
    {
      key: 'itemId',
      header: t.fields.itemCode,
      width: '152px',
      render: (row) => (
        <OneLine text={splitCodeName(names.itemNameOf(row.itemId), t.values.missing).code} />
      ),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      width: '320px',
      render: (row) => (
        <OneLine text={splitCodeName(names.itemNameOf(row.itemId), t.values.missing).name} />
      ),
    },
    {
      key: 'orderQty',
      header: t.fields.orderQty,
      width: '104px',
      align: 'end',
      render: (row) => t.values.qtyWithUom(formatQty(row.orderQty), names.uomNameOf(row.uomId)),
    },
    {
      key: 'plannedStartDate',
      header: t.fields.plannedStartDate,
      align: 'center',
      width: '104px',
      render: (row) => displayOr(row.plannedStartDate),
    },
    ...(hasDueDate
      ? [
          {
            key: 'dueDate',
            header: t.fields.dueDate,
            align: 'center' as const,
            width: '104px',
            render: (row: ErpProductionOrder) => displayOr(row.dueDate),
          },
        ]
      : []),
    {
      key: 'erpOperationNo',
      header: t.fields.operationNo,
      width: '80px',
      render: (row) => displayOr(row.erpOperationNo),
    },
    {
      key: 'erpStorageLocationCode',
      header: t.fields.storageLocation,
      width: '160px',
      render: (row) => <OneLine text={storageLocationLabel(row, names)} />,
    },
    {
      key: 'erpReworkFlag',
      header: t.fields.rework,
      align: 'center',
      width: '96px',
      render: (row) => reworkLabel(row.erpReworkFlag),
    },
    {
      key: 'progressStatusCode',
      header: t.fields.progress,
      align: 'center',
      width: '88px',
      render: (row) => <ProgressChip code={row.progressStatusCode} />,
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '72px',
      render: (row) => <StatusChip label={names.statusNameOf(row.statusCode)} />,
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <ErpListTable
      label={t.panes.list}
      storageKey="omf-mes:erp-production-order:columns:orders"
      scrollX
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.productionOrderId)}
      className="erp-data-list-static"
      empty={
        <EmptyState size="sm" live title={isBeyondLast ? t.empty.beyondTitle : t.empty.title} />
      }
    />
  );
};
