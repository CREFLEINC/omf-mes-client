import { Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import { splitCodeName } from '../../patterns/split-code-name';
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

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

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
    {
      key: 'productionOrderNo',
      header: t.fields.productionOrderNo,
      width: '144px',
      render: (row) => oneLine(row.productionOrderNo),
    },
    {
      key: 'itemId',
      header: t.fields.itemCode,
      width: '152px',
      render: (row) => oneLine(splitCodeName(names.itemNameOf(row.itemId), t.values.missing).code),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      width: '320px',
      render: (row) => oneLine(splitCodeName(names.itemNameOf(row.itemId), t.values.missing).name),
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
      render: (row) => oneLine(storageLocationLabel(row, names)),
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
      width: '84px',
      render: (row) => (
        <StatusChip
          label={statusWord(
            SERVER_STATUS_WORDS.PRODUCTION_ORDER_STATUS,
            row.statusCode,
            names.statusNameOf(row.statusCode),
          )}
        />
      ),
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
    <ListTable
      label={t.panes.list}
      storageKey="omf-mes:erp-production-order:columns:orders"
      scrollX
      fitContent
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.productionOrderId)}
      empty={
        <EmptyState size="sm" live title={isBeyondLast ? t.empty.beyondTitle : t.empty.title} />
      }
    />
  );
};
