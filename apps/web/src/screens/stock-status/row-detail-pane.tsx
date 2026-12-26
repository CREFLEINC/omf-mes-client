import { Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ItemSpec } from '../../patterns/item-spec';
import { formatQty } from '../../patterns/package-qty';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { DetailBlock, InfoTable } from './detail-block';
import { usePendingDecisions, type PendingDecision } from './lot-disposition-actions';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { useAllBalances } from './queries';
import type { BalanceView } from './types';

const t = messages.stockStatus;

export interface RowDetailPaneProps {
  row: BalanceView;
  warehouseId: number;
  scope: StockScope;
  itemCode: string;
  itemName: string;
  locationName: string | null;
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
  align: 'end',
  render: (_row, index) => String(index + 1),
});

export const RowDetailPane = ({
  row,
  warehouseId,
  scope,
  itemCode,
  itemName,
  locationName,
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
  const qty = (value: number): ReactNode =>
    hideQuantities ? (
      <Chip variant="status" size="sm" status="idle">
        {messages.stocktaking.inStatus.blindBadge}
      </Chip>
    ) : (
      withUom(value, row.uomId)
    );
  const lots = useAllBalances({
    groupBy: 'LOT',
    warehouseId,
    itemId: row.itemId,
    ...(row.locationId === null ? {} : { locationId: row.locationId }),
    itemTypeCode: [...STOCK_SCOPE_ITEM_TYPES[scope]],
  });
  const total = (key: 'onHandQty' | 'availableQty' | 'blockedQty'): ReactNode => {
    if (row.locationId === null) return qty(row[key]);
    if (lots.data === undefined) return t.values.empty;
    return qty(lots.data.reduce((sum, lot) => sum + lot[key], 0));
  };
  const pending = usePendingDecisions({ warehouseId, itemId: row.itemId }, scope);
  const uom = describeReference(toReference(uomLookup, row.uomId));

  const lotColumns: Column<BalanceView>[] = [
    rowNoColumn(),
    {
      key: 'lot',
      header: t.rowDetail.lotNo,
      width: '200px',
      render: (lot) => (lot.lotId === null ? t.values.noLot : (lot.lotNo ?? t.values.unknown)),
    },
    {
      key: 'onHand',
      header: t.table.onHandQty,
      width: '96px',
      align: 'end',
      render: (lot) => withUom(lot.onHandQty, lot.uomId),
    },
    {
      key: 'available',
      header: t.table.availableQty,
      width: '96px',
      align: 'end',
      render: (lot) => withUom(lot.availableQty, lot.uomId),
    },
    {
      key: 'blocked',
      header: t.table.blockedQty,
      width: '96px',
      align: 'end',
      render: (lot) => withUom(lot.blockedQty, lot.uomId),
    },
    {
      key: 'quality',
      header: t.table.qualityStatus,
      width: '120px',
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
      width: '200px',
      render: (d) => d.lotNo ?? t.values.noLot,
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
      align: 'end',
      render: (d) => withUom(d.decisionQty, row.uomId),
    },
  ];

  return (
    <>
      <DetailBlock title={t.rowDetail.info} actions={actions}>
        <InfoTable
          label={t.rowDetail.summary}
          items={[
            {
              key: 'itemCode',
              label: t.table.itemCode,
              value: <strong className="stock-status-item-code">{itemCode}</strong>,
              wide: true,
            },
            { key: 'itemName', label: t.table.itemName, value: itemName, wide: true },
            {
              key: 'itemSpec',
              label: messages.common.itemSpec,
              value: <ItemSpec of={{ itemId: row.itemId }} />,
              wide: true,
            },
            ...(locationName === null
              ? []
              : [{ key: 'location', label: t.table.location, value: locationName, wide: true }]),
            {
              key: 'onHand',
              label: t.detail.onHandQty,
              value: total('onHandQty'),
              breakBefore: true,
            },
            { key: 'uom', label: t.detail.uom, value: uom },
            { key: 'available', label: t.detail.availableQty, value: total('availableQty') },
            { key: 'blocked', label: t.detail.blockedQty, value: total('blockedQty') },
          ]}
        />
      </DetailBlock>

      {countInput}

      <DetailBlock title={t.rowDetail.lots} divided>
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
