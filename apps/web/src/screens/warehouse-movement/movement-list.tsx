import type { WarehouseMovementItem } from '@omf-mes/api-client';
import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { RESULT_TONE } from './model';

const t = messages.warehouseMovement;
const tl = t.list;

const qty = (
  key: string,
  header: string,
  width: string,
  value: (row: WarehouseMovementItem) => number,
  tone?: string,
): Column<WarehouseMovementItem> => ({
  key,
  header,
  width,
  align: 'center',
  render: (row) =>
    tone !== undefined && value(row) !== 0 ? (
      <strong className={tone}>{formatQty(value(row))}</strong>
    ) : (
      formatQty(value(row))
    ),
});

const COLUMNS: Column<WarehouseMovementItem>[] = [
  { key: 'code', header: tl.columns.code, width: '120px', render: (row) => row.itemCode },
  {
    key: 'name',
    header: tl.columns.name,
    render: (row) => (
      <CutHint className="cut-hint-text" text={row.itemName}>
        {row.itemName}
      </CutHint>
    ),
  },
  {
    key: 'uom',
    header: tl.columns.uom,
    width: '52px',
    align: 'center',
    render: (row) => row.uomCode,
  },
  qty('issued', tl.columns.issued, '92px', (row) => row.issuedQty),
  qty('received', tl.columns.received, '92px', (row) => row.receivedQty),
  qty(
    'inTransit',
    tl.columns.inTransit,
    '72px',
    (row) => row.issueInTransitQty,
    'movement-transit',
  ),
  qty('difference', tl.columns.difference, '76px', (row) => row.differenceQty, 'movement-short'),
  qty('returned', tl.columns.returned, '92px', (row) => row.returnedQty),
  qty('returnReceived', tl.columns.returnReceived, '92px', (row) => row.returnReceivedQty),
  {
    key: 'result',
    header: tl.columns.result,
    width: '116px',
    align: 'center',
    render: (row) => (
      <Chip size="sm" status={RESULT_TONE[row.resultCode]}>
        {t.result[row.resultCode]}
      </Chip>
    ),
  },
];

export interface MovementListProps {
  rows: WarehouseMovementItem[];
  busy: boolean;
  selectedId: number | null;
  onPick: (id: number | null) => void;
}

export const MovementList = ({ rows, busy, selectedId, onPick }: MovementListProps) => (
  <ListTable
    label={tl.label}
    storageKey="omf-mes:warehouse-movement:columns:items"
    className="movement-list"
    columns={COLUMNS}
    rows={rows}
    getRowId={(row) => String(row.itemId)}
    busy={busy}
    empty={<ListEmpty title={tl.empty} />}
    pick={{
      columnKey: 'code',
      label: (row) => tl.pick(row.itemName),
      currentId: selectedId === null ? null : String(selectedId),
      onPick: (row) => onPick(row.itemId),
      onUnpick: () => onPick(null),
    }}
  />
);
