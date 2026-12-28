import { Button, type Column, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { splitCodeName } from '../../patterns/split-code-name';
import type { ActiveLine, LineDraft } from './line-draft';
import type { ItemNameLookup } from './lookups';
import { formatQty, type ReturnLineSource } from './types';

const t = messages.returnReceipt;

export interface LineRow {
  source: ReturnLineSource;
  qtyText?: string;
  qty?: number;
}

export interface LineTableProps {
  drafts?: readonly LineDraft[];
  registered?: readonly ActiveLine[];
  errors?: Record<string, string>;
  uoms: LookupSource;
  items: ItemNameLookup;
  isLocked?: boolean;
  canRemove?: boolean;
  onChangeQty?: (key: string, qtyText: string) => void;
  onRemove?: (key: string) => void;
}

export const LineTable = ({
  drafts,
  registered,
  errors = {},
  uoms,
  items,
  isLocked = false,
  canRemove = false,
  onChangeQty,
  onRemove,
}: LineTableProps) => {
  const rows: LineRow[] = [...(registered ?? drafts ?? [])];
  const isDone = registered !== undefined;

  const itemOf = (source: ReturnLineSource): { code: string; name: string } => {
    if (source.itemCode !== null && source.itemName !== null) {
      return { code: source.itemCode, name: source.itemName };
    }
    const solved = splitCodeName(
      lookupDisplayLabel(items.of(source.itemId), source.itemId),
      messages.common.reference.empty,
    );

    return { code: source.itemCode ?? solved.code, name: source.itemName ?? solved.name };
  };

  const columns: Column<LineRow>[] = [
    {
      key: 'lineNo',
      align: 'center',
      header: t.fields.lineNo,
      width: '48px',
      render: (_row, index) => String(index + 1),
    },
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '164px',
      render: (row) => {
        const code = itemOf(row.source).code;

        return (
          <CutHint text={code}>
            <span data-cut-text className="cut-hint-text return-receipt-item-code">
              {code}
            </span>
          </CutHint>
        );
      },
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => {
        const name = itemOf(row.source).name;

        return (
          <CutHint text={name}>
            <span data-cut-text className="cut-hint-text">
              {name}
            </span>
          </CutHint>
        );
      },
    },
    itemSpecColumn((row) => ({ itemId: row.source.itemId })),
    {
      key: 'lotNo',
      header: t.fields.lotNo,
      width: canRemove ? '160px' : '170px',
      align: 'center',
      render: (row) => (
        <CutHint text={row.source.lotNo}>
          <span data-cut-text className="cut-hint-text return-receipt-lot-no">
            <bdi>{row.source.lotNo}</bdi>
          </span>
        </CutHint>
      ),
    },
    {
      key: 'shipped',
      header: t.fields.shippedQty,
      align: 'center',
      width: '76px',
      render: (row) =>
        row.source.shippedQty === null ? t.values.notAvailable : formatQty(row.source.shippedQty),
    },
    {
      key: 'returnQty',
      align: 'center',
      header: isDone ? (
        t.fields.returnQty
      ) : (
        <>
          {t.fields.returnQty}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      width: '104px',
      render: (row, index) =>
        row.qty !== undefined ? (
          formatQty(row.qty)
        ) : (
          <TextField
            size="sm"
            fullWidth
            containerClassName="return-receipt-qty"
            aria-label={t.lines.qtyLabel(index + 1)}
            aria-invalid={errors[row.source.key] === undefined ? undefined : true}
            value={row.qtyText ?? ''}
            inputMode="decimal"
            disabled={isLocked}
            onChange={(event) => onChangeQty?.(row.source.key, event.target.value)}
          />
        ),
    },
    {
      key: 'uom',
      header: t.fields.uom,
      width: canRemove ? '60px' : '52px',
      align: 'center',
      render: (row) => lookupDisplayLabel(uoms, row.source.uomId),
    },
    ...(canRemove && !isDone
      ? ([
          {
            key: 'remove',
            align: 'center',
            header: '',
            width: '44px',
            render: (row) =>
              row.source.allocationId === null ? (
                <Button
                  variant="text"
                  size="sm"
                  className="return-receipt-remove"
                  disabled={isLocked}
                  aria-label={t.actions.removeLine(row.source.lotNo)}
                  onClick={() => onRemove?.(row.source.key)}
                >
                  <Icon name="close" size={16} aria-hidden />
                </Button>
              ) : null,
          },
        ] satisfies Column<LineRow>[])
      : []),
  ];

  return (
    <ListTable
      label={isDone ? t.panes.registered : t.panes.lines}
      className="return-receipt-lines"
      storageKey={
        canRemove
          ? 'omf-mes:return-receipt:columns:lines-direct'
          : 'omf-mes:return-receipt:columns:lines'
      }
      scrollX={false}
      columns={columns}
      rows={rows}
      getRowId={(row) => row.source.key}
    />
  );
};
