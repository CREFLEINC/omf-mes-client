import { Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { LotNoCell } from './cut-cells';
import { DetailBlock } from './detail-block';
import { usePendingDecisions, type PendingDecision } from './lot-disposition-actions';
import { toReference, type ReferenceSource } from './lookups';
import { useAllBalances } from './queries';
import { StockFigures } from './stock-figures';
import type { BalanceView } from './types';

const t = messages.stockStatus;

export interface RowDetailPaneProps {
  row: BalanceView;
  warehouseId: number;
  scope: StockScope;
  itemCode: string;
  itemName: string;
  locationName: string | null;
  warehouseName?: string | null;
  uomLookup: ReferenceSource;
  codeNames: StockCodeNames;
  hideQuantities?: boolean;
  actions?: ReactNode;
  countInput?: ReactNode;
}

const rowNoColumn = <T,>(): Column<T> => ({
  key: 'rowNo',
  header: t.rowDetail.rowNo,
  width: '48px',
  align: 'center',
  render: (_row, index) => String(index + 1),
});

export const RowDetailPane = ({
  row,
  warehouseId,
  scope,
  itemCode,
  itemName,
  locationName,
  warehouseName = null,
  uomLookup,
  codeNames,
  hideQuantities = false,
  actions,
  countInput,
}: RowDetailPaneProps) => {
  const withUom = (value: number, uomId: number | null): string => {
    const ref = toReference(uomLookup, uomId);

    return ref.kind === 'named' ? `${formatQty(value)} ${ref.label}` : formatQty(value);
  };
  const lots = useAllBalances({
    groupBy: 'LOT',
    warehouseId,
    itemId: row.itemId,
    ...(row.locationId === null ? {} : { locationId: row.locationId }),
    itemTypeCode: [...STOCK_SCOPE_ITEM_TYPES[scope]],
  });
  const sum = (valueOf: (balance: BalanceView) => number): number | null =>
    row.locationId === null
      ? valueOf(row)
      : lots.data === undefined
        ? null
        : lots.data.reduce((total, lot) => total + valueOf(lot), 0);
  const uomRef = toReference(uomLookup, row.uomId);
  const lotCell = (lotNo: string | null | undefined): ReactNode =>
    lotNo == null ? t.values.noLot : <LotNoCell lotNo={lotNo} />;
  const pending = usePendingDecisions({ warehouseId, itemId: row.itemId }, scope);

  const lotColumns: Column<BalanceView>[] = [
    rowNoColumn(),
    {
      key: 'lot',
      header: t.rowDetail.lotNo,
      width: '112px',
      align: 'center',
      render: (lot) =>
        lot.lotId === null ? t.values.noLot : lotCell(lot.lotNo ?? t.values.unknown),
    },
    {
      key: 'onHand',
      header: t.table.onHandQty,
      width: '96px',
      align: 'center',
      render: (lot) => withUom(lot.onHandQty, lot.uomId),
    },
    {
      key: 'available',
      header: t.table.availableQty,
      width: '96px',
      align: 'center',
      render: (lot) => withUom(lot.availableQty, lot.uomId),
    },
    {
      key: 'blocked',
      header: t.table.blockedQty,
      width: '96px',
      align: 'center',
      render: (lot) => withUom(lot.blockedQty, lot.uomId),
    },
    {
      key: 'quality',
      header: t.table.qualityStatus,
      width: '120px',
      align: 'center',
      render: (lot) =>
        lot.qualityStatusCode === null ? (
          t.values.empty
        ) : (
          <Chip variant="status" size="sm" status={qualityTone(lot.qualityStatusCode)}>
            {codeNames.quality(lot.qualityStatusCode)}
          </Chip>
        ),
    },
  ];

  const decisionColumns: Column<PendingDecision>[] = [
    rowNoColumn(),
    {
      key: 'lot',
      header: t.rowDetail.lotNo,
      width: '112px',
      align: 'center',
      render: (d) => lotCell(d.lotNo),
    },
    {
      key: 'type',
      header: t.rowDetail.decisionType,
      width: '120px',
      align: 'center',
      render: (d) =>
        t.pick.types[d.dispositionTypeCode as keyof typeof t.pick.types] ?? d.dispositionTypeCode,
    },
    {
      key: 'qty',
      header: t.rowDetail.decisionQty,
      width: '120px',
      align: 'center',
      render: (d) => withUom(d.decisionQty, row.uomId),
    },
  ];

  return (
    <>
      <div className="material-stock-detail">
        <div className="stock-status-detail-head">
          <div className="material-stock-item">
            {locationName !== null && <strong>{locationName}</strong>}
            {warehouseName !== null && <span>{warehouseName}</span>}
            <span className="stock-status-item-code">{itemCode}</span>
            <span>{itemName}</span>
            {row.itemSpec != null && row.itemSpec !== '' && (
              <span className="material-stock-spec">
                {messages.common.itemSpec} {row.itemSpec}
              </span>
            )}
          </div>
          {actions}
        </div>
        {hideQuantities ? (
          <Chip variant="status" size="sm" status="idle">
            {messages.stocktaking.inStatus.blindBadge}
          </Chip>
        ) : (
          <StockFigures
            uom={uomRef.kind === 'named' ? uomRef.label : null}
            figures={[
              {
                key: 'available',
                label: t.table.availableQty,
                value: sum((balance) => balance.availableQty),
                tone: 'main',
              },
              {
                key: 'onHand',
                label: t.table.onHandQty,
                value: sum((balance) => balance.onHandQty),
              },
              {
                key: 'reservedAndBlocked',
                label: t.material.figures.reservedAndBlocked,
                value: sum(
                  (balance) => balance.reservedQty + balance.pickedQty + balance.blockedQty,
                ),
              },
            ]}
          />
        )}
      </div>

      {countInput}

      <DetailBlock
        title={row.locationId === null ? t.rowDetail.lots : t.rowDetail.locationLots}
        divided
      >
        {lots.isPending ? (
          <div role="status" aria-label={t.rowDetail.lots}>
            <SkeletonText lines={2} />
          </div>
        ) : (
          <div className="stock-status-row-detail-table">
            <Table
              density="compact"
              aria-label={t.rowDetail.lots}
              columns={
                hideQuantities
                  ? lotColumns.filter(
                      (column) => !['onHand', 'available', 'blocked'].includes(column.key),
                    )
                  : lotColumns
              }
              rows={lots.data ?? []}
              getRowId={(lot) => String(lot.lotId ?? 'none')}
              empty={<EmptyState size="sm" title={t.rowDetail.noLots} />}
            />
          </div>
        )}
      </DetailBlock>

      <DetailBlock title={t.rowDetail.pending} divided>
        <div className="stock-status-row-detail-table">
          <Table
            density="compact"
            aria-label={t.rowDetail.pending}
            columns={
              hideQuantities
                ? decisionColumns.filter((column) => column.key !== 'qty')
                : decisionColumns
            }
            rows={pending.data ?? []}
            getRowId={(d) => String(d.dispositionDecisionId)}
            empty={<EmptyState size="sm" title={t.rowDetail.noPending} />}
          />
        </div>
      </DetailBlock>
    </>
  );
};
