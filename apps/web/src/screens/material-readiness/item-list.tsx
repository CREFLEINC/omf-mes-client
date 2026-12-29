import type { MaterialReadinessItem } from '@omf-mes/api-client';
import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatDay } from '../production-warehouse-replenishment/types';
import { itemStatusText, lineKey, statusTone, unitPlan } from './model';
import { requestCheckColumn } from './request-check';
import { ReturnPendingChip } from './return-pending-chip';

const t = messages.materialReadiness;
const tl = t.items;

const suggested = (item: MaterialReadinessItem): number =>
  item.shortageQty > 0 ? unitPlan(item, item.shortageQty).suggested : 0;

export const canRequestItem = (item: MaterialReadinessItem): boolean => suggested(item) > 0;

const requestText = (item: MaterialReadinessItem): string => {
  if (!canRequestItem(item)) return t.none;
  const plan = unitPlan(item, item.shortageQty);
  return `${formatQty(plan.suggested)} ${plan.unitName}`;
};

export interface ItemListProps {
  rows: MaterialReadinessItem[];
  busy: boolean;
  selectedId: string;
  excluded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onPick: (id: string) => void;
}

export const ItemList = ({ rows, busy, selectedId, excluded, onToggle, onPick }: ItemListProps) => {
  const qty = (
    key: string,
    header: string,
    value: (row: MaterialReadinessItem) => number,
    width = '76px',
  ): Column<MaterialReadinessItem> => ({
    key,
    header,
    width,
    align: 'center',
    render: (row) => formatQty(value(row)),
  });
  const columns: Column<MaterialReadinessItem>[] = [
    { key: 'code', header: tl.columns.code, width: '112px', render: (row) => row.itemCode },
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
    {
      key: 'status',
      header: tl.columns.status,
      width: '112px',
      align: 'center',
      render: (row) => (
        <span className="readiness-status">
          <Chip size="sm" status={statusTone(row.statusCode, row.dueCode)}>
            {itemStatusText(row)}
          </Chip>
          <ReturnPendingChip line={row} />
        </span>
      ),
    },
    {
      key: 'shortage',
      header: tl.columns.shortage,
      width: '72px',
      align: 'center',
      render: (row) =>
        row.shortageQty > 0 ? (
          <strong>{formatQty(row.shortageQty)}</strong>
        ) : (
          formatQty(row.shortageQty)
        ),
    },
    {
      key: 'request',
      header: tl.columns.request,
      width: '80px',
      align: 'center',
      render: requestText,
    },
    {
      key: 'due',
      header: tl.columns.due,
      width: '92px',
      align: 'center',
      render: (row) => formatDay(row.arrivalDueDate),
    },
    qty('required', tl.columns.required, (row) => row.requiredQty),
    qty('lineLeftover', tl.columns.lineLeftover, (row) => row.lineLeftoverQty, '112px'),
    qty('stock', tl.columns.stock, (row) => row.stockQty, '104px'),
    qty('inTransit', tl.columns.inTransit, (row) => row.inTransitQty, '68px'),
    qty('pending', tl.columns.pending, (row) => row.pendingIssueQty, '80px'),
  ];

  return (
    <ListTable
      label={tl.label}
      storageKey="omf-mes:material-readiness:columns:items"
      className="readiness-list"
      columns={columns}
      rows={rows}
      getRowId={lineKey}
      busy={busy}
      empty={<ListEmpty title={t.empty} />}
      lead={{
        column: requestCheckColumn({
          header: tl.columns.check,
          getId: lineKey,
          getLabel: (row) => tl.check(row.itemName),
          canRequest: canRequestItem,
          excluded,
          onToggle,
        }),
      }}
      pick={{
        columnKey: 'code',
        label: (row) => tl.pick(row.itemName),
        currentId: selectedId === '' ? null : selectedId,
        onPick: (row) => onPick(lineKey(row)),
        onUnpick: () => onPick(''),
      }}
    />
  );
};
