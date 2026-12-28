import { Button, Checkbox, Chip, type Column, EmptyState, Table, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { splitCodeName } from '../../patterns/split-code-name';
import type { DisposalLineRow, DisposalSelectionView } from './disposal-selection';
import {
  describeReference,
  isLotHeld,
  toReference,
  type ItemNameLookup,
  type LotReferenceSource,
  type ReferenceSource,
} from './lookups';
import { describeOnHand } from './on-hand';

const t = messages.disposalIssue;

export const LINE_TABLE_MIN_WIDTH_PX = 1288;

export interface GrLineColumnsInput {
  itemNames: ItemNameLookup;
  uomLookup: ReferenceSource;
  lotLookup: LotReferenceSource;
  locationLookup: ReferenceSource;
  reasonIdPrefix: string;
  isLocked: boolean;
  onToggleSelect: (goodsReceiptLineId: number) => void;
  onChangeQty: (goodsReceiptLineId: number, text: string) => void;
}

export const buildGrLineColumns = ({
  itemNames,
  uomLookup,
  lotLookup,
  locationLookup,
  reasonIdPrefix,
  isLocked,
  onToggleSelect,
  onChangeQty,
}: GrLineColumnsInput): Column<DisposalLineRow>[] => {
  const reasonIdOf = (row: DisposalLineRow): string => `${reasonIdPrefix}-${String(row.ordinal)}`;
  const uomNameOf = (row: DisposalLineRow): string =>
    describeReference(toReference(uomLookup, row.line.uomId));
  const itemCodeOf = (itemId: number): string =>
    splitCodeName(describeReference(itemNames.of(itemId)), messages.common.reference.empty).code;

  return [
    {
      key: 'select',
      align: 'center',
      header: t.lineTable.select,
      width: '56px',
      render: (row) => {
        const blocked = row.select.kind === 'blocked';

        return (
          <Checkbox
            aria-label={t.lineTable.selectLabel(row.ordinal)}
            aria-describedby={blocked ? reasonIdOf(row) : undefined}
            checked={row.isSelected}
            disabled={blocked || isLocked}
            onChange={() => {
              onToggleSelect(row.line.goodsReceiptLineId);
            }}
          />
        );
      },
    },
    {
      key: 'item',
      header: t.lineTable.itemCode,
      width: '120px',
      render: (row) => itemCodeOf(row.line.itemId),
    },
    itemNameColumn((row) => ({ itemId: row.line.itemId })),
    itemSpecColumn((row) => ({ itemId: row.line.itemId })),
    {
      key: 'receiptQty',
      header: t.lineTable.receiptQty,
      align: 'center',
      width: '104px',
      render: (row) => t.lineTable.receiptQtyPair(row.line.receiptQty, uomNameOf(row)),
    },
    {
      key: 'onHandQty',
      header: t.lineTable.onHandQty,
      align: 'center',
      width: '120px',
      render: (row) => describeOnHand(row.onHand, uomNameOf(row)),
    },
    {
      key: 'disposalQty',
      align: 'center',
      header: (
        <>
          {t.lineTable.disposalQty}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      width: '136px',
      render: (row) => {
        const blocked = row.select.kind === 'blocked';

        return (
          <div className="field-cell">
            <TextField
              size="sm"
              fullWidth
              inputMode="decimal"
              aria-label={t.lineTable.disposalQtyLabel(row.ordinal)}
              aria-required={row.isSelected ? 'true' : undefined}
              aria-describedby={blocked ? reasonIdOf(row) : undefined}
              value={row.qtyText}
              disabled={blocked || isLocked}
              error={row.error}
              onChange={(event) => {
                onChangeQty(row.line.goodsReceiptLineId, event.target.value);
              }}
            />
            {row.select.kind === 'blocked' && (
              <span
                id={reasonIdOf(row)}
                className={row.select.isRequested ? 'visually-hidden' : 'field-note'}
              >
                {row.select.reason}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'lot',
      header: t.lineTable.lot,
      align: 'center',
      render: (row) => (
        <>
          {describeReference(toReference(lotLookup, row.line.lotId))}
          {isLotHeld(lotLookup, row.line.lotId) && (
            <>
              {' '}
              <Chip variant="status" size="sm">
                {t.values.lotHeld}
              </Chip>
            </>
          )}
        </>
      ),
    },
    {
      key: 'location',
      header: t.lineTable.location,
      width: '136px',
      align: 'center',
      render: (row) =>
        describeReference(toReference(locationLookup, row.line.destinationLocationId)),
    },
  ];
};

export interface GrLineTableProps extends Omit<GrLineColumnsInput, 'reasonIdPrefix'> {
  rows: DisposalLineRow[];
  hasBalanceError: boolean;
  hasBalanceTruncated: boolean;
  selection: DisposalSelectionView;
  onRetryReferences: () => void;
  onRetryBalances: () => void;
}

export const GrLineTable = ({
  rows,
  itemNames,
  uomLookup,
  lotLookup,
  locationLookup,
  hasBalanceError,
  hasBalanceTruncated,
  isLocked,
  selection,
  onToggleSelect,
  onChangeQty,
  onRetryReferences,
  onRetryBalances,
}: GrLineTableProps) => {
  const reasonIdPrefix = useId();
  const columns = buildGrLineColumns({
    itemNames,
    uomLookup,
    lotLookup,
    locationLookup,
    reasonIdPrefix,
    isLocked,
    onToggleSelect,
    onChangeQty,
  });

  const hasReferenceError =
    itemNames.isError || uomLookup.isError || lotLookup.isError || locationLookup.isError;

  const hasTruncatedReference =
    uomLookup.truncated || lotLookup.truncated || locationLookup.truncated;

  const hasHeldLot = rows.some((row) => isLotHeld(lotLookup, row.line.lotId));

  const hasUnknownOnHand = rows.some((row) => row.onHand.kind === 'unknown');

  const emptySlot = (): ReactNode => (
    <EmptyState
      size="sm"
      live
      title={t.empty.noLinesTitle}
      description={t.empty.noLinesDescription}
    />
  );

  const summary = (): string => {
    if (selection.totalQty === null) return t.selection.summaryMixedUom(selection.count);

    return t.selection.summary(
      selection.count,
      selection.totalQty,
      describeReference(toReference(uomLookup, selection.totalUomId)),
    );
  };

  return (
    <>
      <div className="wide-table gr-line-pick-table">
        <Table
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.line.goodsReceiptLineId)}
          empty={emptySlot()}
        />
      </div>

      {selection.count > 0 && <p className="field-note">{summary()}</p>}

      {hasHeldLot && <p className="field-note">{t.notes.lotHold}</p>}

      {hasUnknownOnHand && <p className="field-note">{t.reasons.onHandUnknownNote}</p>}

      {hasBalanceTruncated && <p className="field-note">{t.reasons.balancesTruncated}</p>}

      {hasTruncatedReference && <p className="field-note">{t.reasons.lineReferencesTruncated}</p>}

      {hasBalanceError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.balancesFailed}</span>
          <Button variant="outlined" size="sm" disabled={isLocked} onClick={onRetryBalances}>
            {messages.common.retry}
          </Button>
        </div>
      )}

      {hasReferenceError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.lineReferencesFailed}</span>
          <Button variant="outlined" size="sm" disabled={isLocked} onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
