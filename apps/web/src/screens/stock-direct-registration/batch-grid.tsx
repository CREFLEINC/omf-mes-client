import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { memo, useCallback, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

import { formatQty, parseQtyInput } from '../../patterns/package-qty';
import { BATCH_FIELDS, isBlankRow, type BatchField, type BatchRow } from './batch-rows';
import { divides } from './form';

const t = messages.stockDirectRegistration.batch;

export interface RowIssue {
  field: BatchField | null;
  message: string;
}

export interface RowResult {
  issues: RowIssue[];
  itemName: string | null;
  uomCode: string | null;
}

export interface RowLookup {
  itemName: string | null;
  uomCode: string | null;
}

type CellKind = 'text' | 'number' | 'date';

const CELL_KIND: Record<BatchField, CellKind> = {
  itemCode: 'text',
  warehouseCode: 'text',
  locationCode: 'text',
  quantity: 'number',
  manufacturedOn: 'date',
  packageUomCode: 'text',
  packageCount: 'number',
  remarks: 'text',
};

const COLUMN_LABEL: Record<BatchField, string> = {
  itemCode: t.columns.itemCode,
  warehouseCode: t.columns.warehouseCode,
  locationCode: t.columns.locationCode,
  quantity: t.columns.quantity,
  manufacturedOn: t.columns.manufacturedOn,
  packageUomCode: t.columns.packageUomCode,
  packageCount: t.columns.packageCount,
  remarks: t.columns.remarks,
};

export const fieldLabel = (field: BatchField | null): string =>
  field === null ? '—' : COLUMN_LABEL[field];

const qtyPerPackageText = (row: BatchRow): string => {
  const quantity = parseQtyInput(row.quantity);
  const count = parseQtyInput(row.packageCount);
  if (
    quantity === null ||
    count === null ||
    quantity <= 0 ||
    !Number.isInteger(count) ||
    count < 1
  ) {
    return '';
  }
  return divides(quantity, count) ? formatQty(quantity / count) : '';
};

export const cellId = (gridId: string, row: number, field: BatchField): string =>
  `${gridId}-r${String(row)}-${field}`;

interface RowProps {
  gridId: string;
  index: number;
  row: BatchRow;
  result: RowResult | undefined;
  lookup: RowLookup | undefined;
  onEdit: (key: string, field: BatchField, value: string) => void;
  onCommitItem: (key: string, value: string) => void;
  onPaste: (index: number, field: BatchField, event: ClipboardEvent<HTMLInputElement>) => void;
  onKeyDown: (index: number, field: BatchField, event: KeyboardEvent<HTMLInputElement>) => void;
  onRemove: (key: string) => void;
}

const resultCell = (row: BatchRow, result: RowResult | undefined) => {
  if (isBlankRow(row)) return null;
  if (result === undefined)
    return <span className="sdr-batch-result-pending">{t.result.pending}</span>;
  if (result.issues.length === 0) return <span className="sdr-batch-result-ok">{t.result.ok}</span>;
  return <span className="sdr-batch-result-error">{t.result.errors(result.issues.length)}</span>;
};

const GridRow = memo(function GridRow({
  gridId,
  index,
  row,
  result,
  lookup,
  onEdit,
  onCommitItem,
  onPaste,
  onKeyDown,
  onRemove,
}: RowProps) {
  const committed = useRef(row.itemCode);
  const blank = isBlankRow(row);
  const errorFields = new Set(result?.issues.map((issue) => issue.field) ?? []);
  const itemName = result?.itemName ?? lookup?.itemName ?? null;
  const uomCode = result?.uomCode ?? lookup?.uomCode ?? null;
  const input = (field: BatchField) => (
    <td
      key={field}
      className={errorFields.has(field) ? 'sdr-batch-cell sdr-batch-cell-error' : 'sdr-batch-cell'}
      data-kind={CELL_KIND[field]}
    >
      <input
        id={cellId(gridId, index, field)}
        className="sdr-batch-input"
        aria-label={t.cellLabel(index + 1, COLUMN_LABEL[field])}
        aria-invalid={errorFields.has(field) || undefined}
        inputMode={CELL_KIND[field] === 'number' ? 'decimal' : undefined}
        autoComplete="off"
        spellCheck={false}
        value={row[field]}
        onChange={(event) => onEdit(row.key, field, event.target.value)}
        onPaste={(event) => onPaste(index, field, event)}
        onKeyDown={(event) => onKeyDown(index, field, event)}
        onBlur={
          field === 'itemCode'
            ? (event) => {
                const value = event.target.value.trim();
                if (value === committed.current) return;
                committed.current = value;
                onCommitItem(row.key, value);
              }
            : undefined
        }
      />
    </td>
  );
  return (
    <tr className={blank ? 'sdr-batch-row-blank' : undefined}>
      <td className="sdr-batch-ro" data-align="end">
        {index + 1}
      </td>
      <td className="sdr-batch-ro">{resultCell(row, result)}</td>
      {input('itemCode')}
      <td className="sdr-batch-ro">{blank ? '' : (itemName ?? '—')}</td>
      {input('warehouseCode')}
      {input('locationCode')}
      {input('quantity')}
      <td className="sdr-batch-ro">{blank ? '' : (uomCode ?? '—')}</td>
      {input('manufacturedOn')}
      {input('packageUomCode')}
      {input('packageCount')}
      <td className="sdr-batch-ro" data-align="end">
        {qtyPerPackageText(row)}
      </td>
      {input('remarks')}
      <td data-align="center">
        {!blank && (
          <IconButton
            icon="close"
            size="sm"
            aria-label={t.removeRow(index + 1)}
            onClick={() => onRemove(row.key)}
          />
        )}
      </td>
    </tr>
  );
});

export interface BatchGridProps {
  gridId: string;
  rows: readonly BatchRow[];
  results: ReadonlyMap<string, RowResult>;
  lookups: ReadonlyMap<string, RowLookup>;
  onEdit: (key: string, field: BatchField, value: string) => void;
  onCommitItem: (key: string, value: string) => void;
  onPasteGrid: (at: { row: number; field: number }, text: string) => boolean;
  onRemove: (key: string) => void;
}

export const focusCell = (gridId: string, row: number, field: BatchField): boolean => {
  const target = document.getElementById(cellId(gridId, row, field));
  if (!(target instanceof HTMLInputElement)) return false;
  target.focus();
  target.select();
  return true;
};

export const BatchGrid = ({
  gridId,
  rows,
  results,
  lookups,
  onEdit,
  onCommitItem,
  onPasteGrid,
  onRemove,
}: BatchGridProps) => {
  const handlePaste = useCallback(
    (index: number, field: BatchField, event: ClipboardEvent<HTMLInputElement>) => {
      const text = event.clipboardData.getData('text/plain');
      if (onPasteGrid({ row: index, field: BATCH_FIELDS.indexOf(field) }, text)) {
        event.preventDefault();
      }
    },
    [onPasteGrid],
  );

  const handleKeyDown = useCallback(
    (index: number, field: BatchField, event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing) return;
      const column = BATCH_FIELDS.indexOf(field);
      const input = event.currentTarget;
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      const atEnd =
        input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      const move = (row: number, next: number): void => {
        const nextField = BATCH_FIELDS[next];
        if (nextField === undefined) return;
        if (focusCell(gridId, row, nextField)) event.preventDefault();
      };
      switch (event.key) {
        case 'ArrowUp':
          move(index - 1, column);
          break;
        case 'ArrowDown':
          move(index + 1, column);
          break;
        case 'Enter':
          move(event.shiftKey ? index - 1 : index + 1, column);
          break;
        case 'ArrowLeft':
          if (atStart || input.value === '') move(index, column - 1);
          break;
        case 'ArrowRight':
          if (atEnd || input.value === '') move(index, column + 1);
          break;
        default:
          break;
      }
    },
    [gridId],
  );

  return (
    <div className="sdr-batch-grid-scroll">
      <table className="sdr-batch-grid" id={gridId}>
        <colgroup>
          <col style={{ width: '44px' }} />
          <col style={{ width: '72px' }} />
          <col style={{ width: '130px' }} />
          <col style={{ width: '170px' }} />
          <col style={{ width: '96px' }} />
          <col style={{ width: '140px' }} />
          <col style={{ width: '96px' }} />
          <col style={{ width: '56px' }} />
          <col style={{ width: '104px' }} />
          <col style={{ width: '84px' }} />
          <col style={{ width: '72px' }} />
          <col style={{ width: '84px' }} />
          <col style={{ width: '180px' }} />
          <col style={{ width: '44px' }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t.columns.index}</th>
            <th scope="col">{t.columns.result}</th>
            <th scope="col">{t.columns.itemCode}</th>
            <th scope="col">{t.columns.itemName}</th>
            <th scope="col">{t.columns.warehouseCode}</th>
            <th scope="col">{t.columns.locationCode}</th>
            <th scope="col">{t.columns.quantity}</th>
            <th scope="col">{t.columns.uom}</th>
            <th scope="col">{t.columns.manufacturedOn}</th>
            <th scope="col">{t.columns.packageUomCode}</th>
            <th scope="col">{t.columns.packageCount}</th>
            <th scope="col">{t.columns.qtyPerPackage}</th>
            <th scope="col">{t.columns.remarks}</th>
            <th scope="col">
              <span className="sdr-batch-sr">{t.columns.remove}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <GridRow
              key={row.key}
              gridId={gridId}
              index={index}
              row={row}
              result={results.get(row.key)}
              lookup={lookups.get(row.itemCode.trim().toLowerCase())}
              onEdit={onEdit}
              onCommitItem={onCommitItem}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
              onRemove={onRemove}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
