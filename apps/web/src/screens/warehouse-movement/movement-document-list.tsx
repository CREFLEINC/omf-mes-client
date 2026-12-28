import type { WarehouseMovementDocumentRow } from '@omf-mes/api-client';
import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatDay } from '../production-warehouse-replenishment/types';
import { DOCUMENT_TONE, movementRowKey, movementRowStatusText } from './model';

const t = messages.warehouseMovement;
const td = t.documents;

const cutText = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const qty = (
  key: string,
  header: string,
  width: string,
  value: (row: WarehouseMovementDocumentRow) => number | null,
  tone = '',
): Column<WarehouseMovementDocumentRow> => ({
  key,
  header,
  width,
  align: 'center',
  render: (row) => {
    const amount = value(row);
    if (amount === null) return t.none;
    return tone !== '' && amount !== 0 ? (
      <strong className={tone}>{formatQty(amount)}</strong>
    ) : (
      formatQty(amount)
    );
  },
});

const COLUMNS: Column<WarehouseMovementDocumentRow>[] = [
  {
    key: 'date',
    header: td.columns.date,
    width: '92px',
    align: 'center',
    render: (row) => formatDay(row.businessDate),
  },
  {
    key: 'direction',
    header: td.columns.direction,
    width: '52px',
    align: 'center',
    render: (row) => t.detail.direction[row.directionCode],
  },
  {
    key: 'no',
    header: td.columns.no,
    width: '148px',
    align: 'center',
    render: (row) => row.documentNo,
  },
  { key: 'code', header: td.columns.code, width: '120px', render: (row) => row.itemCode },
  { key: 'name', header: td.columns.name, render: (row) => cutText(row.itemName) },
  itemSpecColumn((row) => ({ itemId: row.itemId }), '140px'),
  {
    key: 'uom',
    header: td.columns.uom,
    width: '52px',
    align: 'center',
    render: (row) => row.uomCode,
  },
  {
    key: 'from',
    header: td.columns.from,
    width: '84px',
    align: 'center',
    render: (row) => row.fromWarehouseCode,
  },
  {
    key: 'to',
    header: td.columns.to,
    width: '84px',
    align: 'center',
    render: (row) => row.toWarehouseCode,
  },
  qty('sent', td.columns.sent, '84px', (row) => row.sentQty),
  qty('received', td.columns.received, '84px', (row) => row.receivedQty),
  qty('inTransit', td.columns.inTransit, '76px', (row) => row.inTransitQty, 'movement-transit'),
  qty('difference', td.columns.difference, '76px', (row) => row.differenceQty, 'movement-short'),
  {
    key: 'status',
    header: td.columns.status,
    width: '116px',
    align: 'center',
    render: (row) => (
      <Chip size="sm" status={DOCUMENT_TONE[row.statusCode]}>
        {movementRowStatusText(row)}
      </Chip>
    ),
  },
];

export interface MovementDocumentListProps {
  rows: WarehouseMovementDocumentRow[];
  busy: boolean;
  selectedKey: string;
  onPick: (row: WarehouseMovementDocumentRow | null) => void;
}

export const MovementDocumentList = ({
  rows,
  busy,
  selectedKey,
  onPick,
}: MovementDocumentListProps) => (
  <ListTable
    label={td.label}
    storageKey="omf-mes:warehouse-movement:columns:document-list"
    className="movement-list"
    columns={COLUMNS}
    rows={rows}
    getRowId={movementRowKey}
    busy={busy}
    empty={<ListEmpty title={t.list.empty} />}
    pick={{
      columnKey: 'no',
      label: (row) => td.pick(row.documentNo, row.itemName),
      currentId: selectedKey === '' ? null : selectedKey,
      onPick,
      onUnpick: () => onPick(null),
    }}
  />
);
