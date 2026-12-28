import type { MaterialReadinessWorkOrder } from '@omf-mes/api-client';
import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatDay } from '../production-warehouse-replenishment/types';
import { dueStatusText, readyCount, shortLines, statusTone } from './model';
import { requestCheckColumn } from './request-check';
import { UrgentChip } from './urgent-chip';

const t = messages.materialReadiness;
const tl = t.orders;

export const orderId = (order: MaterialReadinessWorkOrder): string => String(order.workOrderId);

export const canRequestOrder = (order: MaterialReadinessWorkOrder): boolean =>
  shortLines(order).length > 0;

export interface OrderListProps {
  rows: MaterialReadinessWorkOrder[];
  busy: boolean;
  selectedId: string;
  excluded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onPick: (id: string) => void;
}

export const OrderList = ({
  rows,
  busy,
  selectedId,
  excluded,
  onToggle,
  onPick,
}: OrderListProps) => {
  const columns: Column<MaterialReadinessWorkOrder>[] = [
    {
      key: 'no',
      header: tl.columns.no,
      width: '132px',
      align: 'center',
      render: (row) => (
        <span className="replenishment-chips">
          {row.workOrderNo}
          <UrgentChip order={row} />
        </span>
      ),
    },
    {
      key: 'date',
      header: tl.columns.date,
      width: '92px',
      align: 'center',
      render: (row) => formatDay(row.productionDate),
    },
    { key: 'itemCode', header: tl.columns.itemCode, width: '108px', render: (row) => row.itemCode },
    {
      key: 'itemName',
      header: tl.columns.itemName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemName}>
          {row.itemName}
        </CutHint>
      ),
    },
    {
      key: 'qty',
      header: tl.columns.qty,
      width: '72px',
      align: 'center',
      render: (row) => formatQty(row.orderQty),
    },
    {
      key: 'ready',
      header: tl.columns.ready,
      width: '80px',
      align: 'center',
      render: (row) => `${String(readyCount(row))} / ${String(row.lines.length)}`,
    },
    {
      key: 'due',
      header: tl.columns.due,
      width: '92px',
      align: 'center',
      render: (row) => formatDay(row.arrivalDueDate),
    },
    {
      key: 'status',
      header: tl.columns.status,
      width: '96px',
      align: 'center',
      render: (row) => (
        <Chip size="sm" status={statusTone(row.statusCode, row.dueCode)}>
          {dueStatusText(row.statusCode, row.dueCode)}
        </Chip>
      ),
    },
  ];

  return (
    <ListTable
      label={tl.label}
      storageKey="omf-mes:material-readiness:columns:orders"
      className="readiness-list"
      columns={columns}
      rows={rows}
      getRowId={orderId}
      busy={busy}
      empty={<ListEmpty title={t.empty} />}
      lead={{
        column: requestCheckColumn({
          header: tl.columns.check,
          getId: orderId,
          getLabel: (row) => tl.check(row.workOrderNo),
          canRequest: canRequestOrder,
          excluded,
          onToggle,
        }),
      }}
      pick={{
        columnKey: 'no',
        label: (row) => tl.pick(row.workOrderNo),
        currentId: selectedId === '' ? null : selectedId,
        onPick: (row) => onPick(orderId(row)),
        onUnpick: () => onPick(''),
      }}
    />
  );
};
