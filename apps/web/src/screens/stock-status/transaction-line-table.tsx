import { Button, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { formatQty } from '../../patterns/package-qty';
import { splitCodeName } from '../../patterns/split-code-name';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import type { TransactionLineView } from './types';

const t = messages.stockStatus;

const WIDTH = {
  itemCode: '120px',
  itemName: '160px',
  lot: '144px',
  qty: '96px',
  uom: '96px',
  place: '200px',
} as const;

export interface TransactionLineTableProps {
  lines: TransactionLineView[];
  scopeWarehouseId: number | null;
  itemLookup: ReferenceSource;
  itemNames: ReadonlyMap<number, ReferenceSource>;
  lotLookup: ReferenceSource;
  warehouseLookup: ReferenceSource;
  locationLookup: ReferenceSource;
  uomLookup: ReferenceSource;
  onRetryReferences: () => void;
}

export const buildLineColumns = ({
  scopeWarehouseId,
  itemLookup,
  itemNames,
  lotLookup,
  warehouseLookup,
  locationLookup,
  uomLookup,
}: Omit<
  TransactionLineTableProps,
  'lines' | 'onRetryReferences'
>): Column<TransactionLineView>[] => {
  const placeName = (locationId: number | null, warehouseId: number | null): ReactNode => {
    if (locationId === null) return t.values.empty;

    if (scopeWarehouseId !== null && warehouseId !== null && warehouseId !== scopeWarehouseId) {
      return t.history.lines.otherWarehouseLocation;
    }

    return describeReference(toReference(locationLookup, locationId));
  };

  const warehouseName = (warehouseId: number | null): ReactNode =>
    warehouseId === null
      ? t.values.empty
      : describeReference(toReference(warehouseLookup, warehouseId));

  const itemCodeNameOf = (line: TransactionLineView): { code: string; name: string } =>
    splitCodeName(
      describeReference(toReference(itemNames.get(line.itemId) ?? itemLookup, line.itemId)),
      t.values.empty,
    );

  return [
    {
      key: 'item',
      header: t.history.lines.itemCode,
      width: WIDTH.itemCode,
      render: (line) => itemCodeNameOf(line).code,
    },
    {
      key: 'itemName',
      header: t.history.lines.itemName,
      width: WIDTH.itemName,
      render: (line) => itemCodeNameOf(line).name,
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'lot',
      header: t.history.lines.lot,
      width: WIDTH.lot,
      align: 'center',
      render: (line) =>
        line.lotId === null
          ? t.values.noLot
          : describeReference(toReference(lotLookup, line.lotId)),
    },
    {
      key: 'qty',
      header: t.history.lines.qty,
      width: WIDTH.qty,
      align: 'center',
      render: (line) => formatQty(line.qty),
    },
    {
      key: 'uom',
      header: t.history.lines.uom,
      width: WIDTH.uom,
      align: 'center',
      render: (line) => describeReference(toReference(uomLookup, line.uomId)),
    },
    {
      key: 'fromWarehouse',
      header: t.history.lines.fromWarehouse,
      width: WIDTH.place,
      render: (line) => warehouseName(line.fromWarehouseId),
    },
    {
      key: 'fromLocation',
      header: t.history.lines.fromLocation,
      width: WIDTH.place,
      align: 'center',
      render: (line) => placeName(line.fromLocationId, line.fromWarehouseId),
    },
    {
      key: 'toWarehouse',
      header: t.history.lines.toWarehouse,
      width: WIDTH.place,
      render: (line) => warehouseName(line.toWarehouseId),
    },
    {
      key: 'toLocation',
      header: t.history.lines.toLocation,
      width: WIDTH.place,
      align: 'center',
      render: (line) => placeName(line.toLocationId, line.toWarehouseId),
    },
  ];
};

export const TransactionLineTable = ({
  lines,
  onRetryReferences,
  ...deps
}: TransactionLineTableProps) => {
  const hasReferenceError =
    deps.itemLookup.isError ||
    deps.lotLookup.isError ||
    deps.warehouseLookup.isError ||
    deps.locationLookup.isError ||
    deps.uomLookup.isError;

  return (
    <>
      <div className="wide-table stock-status-history-table stock-status-line-table">
        <Table
          density="compact"
          caption={
            <>
              {t.history.lines.title}{' '}
              <span className="po-board-list-count">
                {messages.common.paneList.count(lines.length)}
              </span>
            </>
          }
          columns={buildLineColumns(deps)}
          rows={lines}
          getRowId={(line) => String(line.inventoryTransactionLineId)}
          empty={<EmptyState size="sm" title={t.history.lines.emptyTitle} />}
        />
      </div>

      {hasReferenceError && (
        <div className="field-cell">
          <span className="field-note">{t.history.lines.referencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
