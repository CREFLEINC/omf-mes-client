import { type Column, EmptyState, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { CutHint, HintBubble } from '../../patterns/cut-hint';
import { ItemSpecSuffix } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { Select } from '../../patterns/select';
import { codePlaceholder } from '../stocktaking/code-options';
import { nonNegativeQtyText } from '../stocktaking/line-draft';
import type { SelectOption } from '../stocktaking/types';
import type { CountInputRow } from './count-lines';

const t = messages.stocktaking;
const ts = t.inStatus;

export type InputGroupAxis = 'item' | 'location';

type TableRow = { groupKey: string; row: CountInputRow };

export interface CountInputTableProps {
  rows: readonly CountInputRow[];
  groupAxis: InputGroupAxis;
  isSingleLot: boolean;
  isBlind: boolean;
  isReadOnly: boolean;
  isLocked: boolean;
  savedLineIds?: ReadonlySet<number>;
  approvedLineIds?: ReadonlySet<number>;
  currentBooks?: ReadonlyMap<number, number>;
  itemLabelOf: (itemId: number) => string;
  locationLabelOf: (locationId: number) => string;
  lotLabelOf: (lotId: number | null) => string;
  reasonOptions: SelectOption[];
  onChangeQty: (inventoryCountLineId: number, text: string) => void;
  onChangeReason: (inventoryCountLineId: number, code: string) => void;
}

const groupKeyOf = (row: CountInputRow, axis: InputGroupAxis): string =>
  axis === 'item' ? `item:${String(row.line.itemId)}` : `loc:${String(row.line.locationId)}`;

const sumOf = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);

const LockHint = ({ reason }: { reason: string }) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = (): void => setAnchor(null);
  useEffect(() => {
    if (anchor === null) return;
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [anchor]);

  return (
    <button
      type="button"
      className="locked-field-icon"
      aria-label={reason}
      onMouseEnter={(event) => setAnchor(event.currentTarget)}
      onMouseLeave={close}
      onFocus={(event) => setAnchor(event.currentTarget)}
      onBlur={close}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <Icon name="lock" size={14} aria-hidden="true" />
      {anchor !== null && <HintBubble anchor={anchor} text={reason} />}
    </button>
  );
};

export const CountInputTable = ({
  rows,
  groupAxis,
  isSingleLot,
  isBlind,
  isReadOnly,
  isLocked,
  savedLineIds,
  approvedLineIds,
  currentBooks,
  itemLabelOf,
  locationLabelOf,
  lotLabelOf,
  reasonOptions,
  onChangeQty,
  onChangeReason,
}: CountInputTableProps) => {
  const isSavedRow = (row: CountInputRow): boolean =>
    savedLineIds?.has(row.line.inventoryCountLineId) === true;

  const bookOf = (row: CountInputRow): number | null =>
    (row.isEdited ? row.book : null) ??
    currentBooks?.get(row.line.inventoryCountLineId) ??
    row.line.systemQty;

  const varianceOf = (row: CountInputRow): number | null => {
    const book = bookOf(row);

    if (isBlind || book === null || row.qty.kind !== 'qty') return null;

    return Math.round((row.qty.value - book) * 1e6) / 1e6;
  };

  const isTextRow = (row: CountInputRow): boolean => isSavedRow(row) || row.isLocked;

  const groups = new Map<string, CountInputRow[]>();

  for (const row of rows) {
    const key = groupKeyOf(row, groupAxis);
    const list = groups.get(key) ?? [];

    list.push(row);
    groups.set(key, list);
  }

  const tableRows: TableRow[] = [];

  for (const [groupKey, list] of groups) {
    for (const row of list) tableRows.push({ groupKey, row });
  }

  const isFlat = !isSingleLot && (groupAxis === 'item' || groups.size <= 1);

  const targetLabelOf = (row: CountInputRow): string =>
    isSingleLot ? locationLabelOf(row.line.locationId) : lotLabelOf(row.line.lotId);

  const targetTitleOf = (row: CountInputRow): string =>
    `${itemLabelOf(row.line.itemId)} · ${targetLabelOf(row)}`;

  const lineCell = (render: (row: CountInputRow) => ReactNode) => (entry: TableRow) =>
    render(entry.row);

  const withUom = (qty: number | string, row: CountInputRow): string =>
    row.uomCode === null ? String(qty) : `${String(qty)} ${row.uomCode}`;

  const isReasonColumnRequired =
    !isReadOnly && rows.some((row) => row.isReasonRequired && !isTextRow(row));

  const firstColumnHeader = (): string => {
    if (isSingleLot) return ts.columns.location;
    if (isFlat) return ts.columns.lot;

    return groupAxis === 'item' ? ts.columns.itemLot : ts.columns.locationLot;
  };

  const firstColumn: Column<TableRow> = {
    key: 'target',
    header: firstColumnHeader(),
    width: '160px',
    align: 'center',
    render: (entry) => (
      <CutHint always className="cut-hint-text" text={targetTitleOf(entry.row)}>
        {isSingleLot || isFlat ? '' : '└ '}
        {targetLabelOf(entry.row)}
      </CutHint>
    ),
  };

  const systemColumn: Column<TableRow> = {
    key: 'systemQty',
    header: ts.columns.systemQty,
    width: '96px',
    align: 'center',
    render: lineCell((row) => {
      const book = bookOf(row);

      return book === null ? t.values.empty : withUom(book, row);
    }),
  };

  const varianceColumn: Column<TableRow> = {
    key: 'variance',
    header: ts.columns.variance,
    width: '120px',
    align: 'center',
    render: lineCell((row) => {
      const variance = varianceOf(row);

      return variance === null ? (
        t.values.empty
      ) : (
        <span
          className={
            variance < 0
              ? 'stock-status-count-variance-minus'
              : variance > 0
                ? 'stock-status-count-variance-plus'
                : undefined
          }
        >
          {withUom(variance > 0 ? `+${String(variance)}` : variance, row)}
        </span>
      );
    }),
  };

  const columns: Column<TableRow>[] = [
    firstColumn,
    ...(isBlind ? [] : [systemColumn]),
    {
      key: 'countedQty',
      header: (
        <>
          {ts.columns.countedQty}
          {!isReadOnly && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </>
      ),
      width: '224px',
      align: 'center',
      render: lineCell((row) => {
        if (isReadOnly)
          return row.line.counted ? withUom(row.line.countedQty, row) : t.values.empty;
        if (isSavedRow(row)) {
          return (
            <span className="stock-status-count-saved">{withUom(row.line.countedQty, row)}</span>
          );
        }
        if (row.isLocked) {
          const lockReason =
            approvedLineIds?.has(row.line.inventoryCountLineId) === true
              ? ts.lockedApprovedTip
              : ts.lockedPendingTip;

          return (
            <span className="stock-status-count-locked">
              <span className="stock-status-count-saved">
                {row.line.counted ? withUom(row.line.countedQty, row) : t.values.empty}
              </span>
              <LockHint reason={lockReason} />
            </span>
          );
        }

        return (
          <div
            className="field-cell stock-status-count-qty-cell"
            data-required-empty={row.qtyText.trim() === '' ? 'true' : undefined}
          >
            <TextField
              size="sm"
              fullWidth
              inputMode="decimal"
              aria-label={ts.countedQtyLabel(targetLabelOf(row))}
              aria-required="true"
              placeholder={ts.qtyPlaceholder}
              value={row.qtyText}
              trailingIcon={
                row.uomCode === null ? undefined : (
                  <span className="stock-status-count-uom">{row.uomCode}</span>
                )
              }
              disabled={isLocked || row.isLocked}
              error={row.qty.kind === 'invalid' ? row.qty.message : undefined}
              onInput={(event) => {
                if (event.currentTarget.value === row.qtyText) {
                  onChangeQty(row.line.inventoryCountLineId, row.qtyText);
                }
              }}
              onChange={(event) => {
                onChangeQty(row.line.inventoryCountLineId, nonNegativeQtyText(event.target.value));
              }}
            />
          </div>
        );
      }),
    },
    ...(isBlind ? [] : [varianceColumn]),
    {
      key: 'reason',
      header: (
        <>
          {ts.columns.reason}
          {isReasonColumnRequired && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </>
      ),
      width: '224px',
      align: 'center',
      render: lineCell((row) => {
        if (isReadOnly || isTextRow(row)) {
          return row.line.varianceReasonCode === null
            ? t.values.empty
            : (reasonOptions.find((option) => option.value === row.line.varianceReasonCode)
                ?.label ?? row.line.varianceReasonCode);
        }

        const isRequiredEmpty = row.isReasonRequired && row.reason.kind === 'none';

        return (
          <div
            className="field-cell stock-status-count-reason-cell"
            data-required-empty={isRequiredEmpty ? 'true' : undefined}
          >
            <Select
              size="sm"
              aria-label={ts.reasonLabel(targetLabelOf(row))}
              aria-required={row.isReasonRequired ? true : undefined}
              options={reasonOptions}
              value={row.reasonCode === '' ? null : row.reasonCode}
              placeholder={
                row.isReasonNotNeeded
                  ? ts.reasonNotNeeded
                  : codePlaceholder(t.lineTable.reason, reasonOptions)
              }
              disabled={isLocked || row.isLocked || row.isReasonNotNeeded}
              invalid={
                row.reason.kind === 'invalid' ||
                (row.isEdited && row.isReasonRequired && row.reason.kind === 'none')
              }
              onChange={(value) => {
                onChangeReason(row.line.inventoryCountLineId, value);
              }}
            />
            {row.reason.kind === 'invalid' && (
              <span className="field-error">{row.reason.message}</span>
            )}
          </div>
        );
      }),
    },
  ];

  const groupHeader = (groupKey: string): ReactNode => {
    const list = groups.get(groupKey) ?? [];
    const first = list[0];

    if (first === undefined) return null;

    const label =
      groupAxis === 'item'
        ? itemLabelOf(first.line.itemId)
        : locationLabelOf(first.line.locationId);

    if (isBlind || list.every((row) => row.line.systemQty === null))
      return (
        <strong>
          {label}
          {groupAxis === 'item' && <ItemSpecSuffix of={{ itemId: first.line.itemId }} />}
        </strong>
      );

    const withQty = list.flatMap((row) => {
      const book = bookOf(row);

      return row.qty.kind === 'qty' && book !== null ? [{ qty: row.qty.value, system: book }] : [];
    });
    const system = sumOf(list.map((row) => bookOf(row) ?? 0));
    const uomCodes = new Set(list.map((row) => row.uomCode));
    const unit = uomCodes.size === 1 && first.uomCode !== null ? ` ${first.uomCode}` : '';

    return (
      <span className="stock-status-cell-inline">
        <strong>{label}</strong>
        <span>
          {ts.groupSystem(system)}
          {unit}
        </span>
        {withQty.length > 0 && (
          <>
            <span>
              {ts.groupCounted(sumOf(withQty.map((entry) => entry.qty)))}
              {unit}
            </span>
            <span>
              {ts.groupVariance} {sumOf(withQty.map((entry) => entry.qty - entry.system))}
              {unit}
            </span>
          </>
        )}
      </span>
    );
  };

  return (
    <ListTable
      label={ts.inputTitle}
      storageKey="omf-mes:stock-status:columns:count-lines"
      className="stock-status-count-input-table"
      freeGrow
      columns={columns}
      rows={tableRows}
      getRowId={(entry) => String(entry.row.line.inventoryCountLineId)}
      groupBy={isSingleLot || isFlat ? undefined : (entry) => entry.groupKey}
      renderGroupHeader={isSingleLot || isFlat ? undefined : (key) => groupHeader(key)}
      empty={<EmptyState size="sm" title={t.empty.noLinesTitle} />}
    />
  );
};
