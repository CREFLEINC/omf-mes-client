import {
  Button,
  Chip,
  type ChipStatus,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { locationOptionLabel } from '../../patterns/location-label';
import { formatQty } from '../../patterns/package-qty';
import { ROW_PICK_CLASS } from '../../patterns/row-pick';
import { warehouseLocalName } from '../../patterns/warehouse-name';
import { formatTransactionAt } from './as-of';
import { inventoryTone, qualityTone } from './code-tone';
import type { StockCodeNames } from './code-names';
import { CutCell, LotNoCell } from './cut-cells';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { isWholeLocation, WHOLE_LOCATION_LABEL } from './place-label';
import { rowNoColumn } from './row-no-column';
import { sortableKeysOf, toSortState, type SortKey } from './sort';
import { toGroupKey, toRowKey, type BalanceView } from './types';
import { groupAxisOf, type ViewAxis } from './view-axis';

const t = messages.stockStatus;

const NAME_CAP = 168;
const PLACE_CAP = 128;

const WIDTH = {
  location: '112px',
  warehouse: '112px',
  itemCode: '128px',
  itemName: '144px',
  lot: '88px',
  fullLot: '288px',
  quantity: '96px',
  reserved: '136px',
  quality: '128px',
  uom: '80px',
  code: '96px',
  ownership: '104px',
  lastTransactionAt: '136px',
  inboundLot: '152px',
  count: '96px',
} as const;

export interface BalanceColumnDeps {
  view: ViewAxis;
  uomLookup: ReferenceSource;
  partnerLookup: ReferenceSource;
  locationLookup?: ReferenceSource;
  warehouseLookup?: ReferenceSource;
  codeNames?: StockCodeNames;
  selectedLotId: number | null;
  onToggleSelect: (lotId: number) => void;
  pickedRowKey?: string | null;
  onPickRow?: (row: BalanceView) => void;
  countCell?: (row: BalanceView) => ReactNode;
  isRowBlind?: (row: BalanceView) => boolean;
  hasBlindRow?: boolean;
}

export const balanceRowKey = (row: BalanceView): string =>
  `${String(row.itemId)}:${row.locationId === null ? '' : String(row.locationId)}:${row.lotId === null ? '' : String(row.lotId)}`;

const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

const codeChip = (
  code: string | null,
  nameOf?: (code: string) => string,
  toneOf?: (code: string) => ChipStatus,
): ReactNode =>
  code === null || code === '' ? (
    t.values.empty
  ) : (
    <Chip variant="status" size="sm" status={toneOf?.(code)}>
      {nameOf === undefined ? code : nameOf(code)}
    </Chip>
  );

const itemLabelOf = (row: BalanceView): string =>
  row.itemCode === null
    ? t.values.empty
    : row.itemName === null || row.itemName.trim() === ''
      ? row.itemCode
      : `${row.itemCode} · ${row.itemName}`;

export const locationLabelOf = (row: BalanceView, locationLookup?: ReferenceSource): string => {
  if (isWholeLocation(row.locationCode)) return WHOLE_LOCATION_LABEL;
  if (row.locationId === null && row.locationCode === null) return t.values.empty;
  if (locationLookup !== undefined) {
    const named = toReference(locationLookup, row.locationId);
    if (named.kind === 'named') return named.label;
  }
  return row.locationCode === null
    ? t.values.empty
    : locationOptionLabel({
        locationCode: row.locationCode,
        locationName: row.locationName,
        aliasName: row.locationAliasName,
      });
};

const isSpread = (row: BalanceView): boolean => row.onHandQty !== 0 || row.inTransitQty !== 0;

export const warehouseLabelOf = (row: BalanceView, warehouseLookup?: ReferenceSource): string => {
  if (row.warehouseId === null) return isSpread(row) ? t.values.severalPlaces : t.values.empty;
  const named =
    warehouseLookup === undefined ? null : toReference(warehouseLookup, row.warehouseId);
  if (named?.kind === 'named') return named.label;
  return row.warehouseName == null ? t.values.unknown : warehouseLocalName(row.warehouseName);
};

export const placeLocationLabelOf = (row: BalanceView, locationLookup?: ReferenceSource): string =>
  row.locationId === null && row.locationCode === null && isSpread(row)
    ? t.values.severalPlaces
    : locationLabelOf(row, locationLookup);

const NORMAL_QUALITY = 'NORMAL';

const qualityCell = (row: BalanceView, codeNames?: StockCodeNames): ReactNode => {
  const heldCount = row.heldLotCount ?? 0;
  const code = row.qualityStatusCode;
  const isItemRow = row.groupBy === 'ITEM';
  const showsCode = !(heldCount > 0 && isItemRow && (code === null || code === NORMAL_QUALITY));
  if (heldCount === 0 && code === null && isItemRow && isSpread(row)) {
    return row.blockedQty > 0 ? t.values.includesHeld : t.values.mixedStatus;
  }

  return (
    <span className="stock-status-cell-inline">
      {showsCode && codeChip(code, codeNames?.quality, qualityTone)}
      {heldCount > 0 && (
        <Chip variant="status" status="warning" size="sm">
          {isItemRow ? t.values.heldLotCount(heldCount) : t.values.held}
        </Chip>
      )}
    </span>
  );
};

const QUANTITY_KEYS: ReadonlySet<string> = new Set([
  'onHandQty',
  'availableQty',
  'blockedQty',
  'reservedAndPicked',
]);

export const buildBalanceColumns = ({
  view,
  uomLookup,
  partnerLookup,
  locationLookup,
  warehouseLookup,
  codeNames,
  selectedLotId,
  onToggleSelect,
  pickedRowKey = null,
  onPickRow,
  countCell,
  isRowBlind,
  hasBlindRow = false,
}: BalanceColumnDeps): Column<BalanceView>[] => {
  const itemCodeNameOf = (row: BalanceView): { code: string; name: string } => ({
    code: row.itemCode ?? t.values.empty,
    name: row.itemName === null || row.itemName.trim() === '' ? t.values.empty : row.itemName,
  });

  const itemColumn: Column<BalanceView> = {
    key: 'itemCode',
    header: t.table.itemCode,
    width: WIDTH.itemCode,
    render: (row) => {
      const code = itemCodeNameOf(row).code;
      if (view === 'lot' || onPickRow === undefined)
        return <strong className="stock-status-item-code">{code}</strong>;

      const isPicked = balanceRowKey(row) === pickedRowKey;

      return (
        <button
          type="button"
          className={`link-cell stock-status-item-code ${ROW_PICK_CLASS}`}
          aria-current={isPicked ? 'true' : undefined}
          aria-label={isPicked ? t.actions.deselectRow(code) : t.actions.selectRow(code)}
          onClick={() => {
            onPickRow(row);
          }}
        >
          {code}
        </button>
      );
    },
  };

  const itemNameColumn: Column<BalanceView> = {
    key: 'itemName',
    header: t.table.itemName,
    width: WIDTH.itemName,
    render: (row) => <CutCell text={itemCodeNameOf(row).name} maxWidth={NAME_CAP} />,
  };

  const specColumn = itemSpecColumn<BalanceView>((row) => ({ itemId: row.itemId }));

  const lotColumn: Column<BalanceView> = {
    key: 'lotNo',
    header: t.table.shortLot,
    width: WIDTH.lot,
    align: 'center',
    render: (row) => {
      if (row.lotId === null) return t.values.noLot;

      const lotId = row.lotId;
      const name = row.lotNo ?? t.values.unknown;
      const isSelected = lotId === selectedLotId;

      return (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={isSelected ? 'true' : undefined}
          aria-label={isSelected ? t.actions.deselectRow(name) : t.actions.selectRow(name)}
          onClick={() => {
            onToggleSelect(lotId);
          }}
        >
          <LotNoCell lotNo={name} />
        </button>
      );
    },
  };

  const fullLotColumn: Column<BalanceView> = {
    key: 'fullLotNo',
    header: t.table.fullLot,
    width: WIDTH.fullLot,
    align: 'center',
    render: (row) => (row.lotId === null ? t.values.empty : (row.lotNo ?? t.values.unknown)),
  };

  const warehouseColumn: Column<BalanceView> = {
    key: 'warehouse',
    header: t.table.warehouse,
    width: WIDTH.warehouse,
    render: (row) => <CutCell text={warehouseLabelOf(row, warehouseLookup)} maxWidth={PLACE_CAP} />,
  };

  const locationColumn: Column<BalanceView> = {
    key: 'locationCode',
    header: t.table.location,
    width: WIDTH.location,
    align: 'center',
    render: (row) => (
      <CutCell text={placeLocationLabelOf(row, locationLookup)} maxWidth={PLACE_CAP} />
    ),
  };

  const inboundLotColumn: Column<BalanceView> = {
    key: 'inboundLot',
    header: t.table.inboundLot,
    width: WIDTH.inboundLot,
    align: 'center',
    render: (row) => {
      const { inboundLotNo } = row;

      if (inboundLotNo === null) return '';
      return (
        <CutHint className="cut-hint-text" text={inboundLotNo}>
          {inboundLotNo}
        </CutHint>
      );
    },
  };

  const countColumn: Column<BalanceView>[] =
    countCell === undefined
      ? []
      : [
          {
            key: 'count',
            header: messages.stocktaking.inStatus.column,
            width: WIDTH.count,
            align: 'center',
            render: countCell,
          },
        ];

  const quantityColumn = (
    key: 'availableQty' | 'blockedQty' | 'inTransitQty',
    header: string,
  ): Column<BalanceView> => ({
    key,
    header,
    width: WIDTH.quantity,
    align: 'center',
    render: (row) =>
      key === 'inTransitQty' && row[key] === 0 ? t.values.empty : formatQty(row[key]),
  });

  const onHandColumn: Column<BalanceView> = {
    key: 'onHandQty',
    header: t.table.onHandQty,
    width: WIDTH.quantity,
    align: 'center',
    render: (row) => (
      <div className="stock-status-cell-inline">
        <span>{formatQty(row.onHandQty)}</span>
        {row.onHandQty < 0 && (
          <Chip variant="status" status="warning" size="sm">
            {t.values.negativeOnHand}
          </Chip>
        )}
      </div>
    ),
  };

  const reservedColumn: Column<BalanceView> = {
    key: 'reservedAndPicked',
    header: t.table.reservedAndPicked,
    width: WIDTH.reserved,
    align: 'center',
    render: (row) => formatQty(row.reservedQty + row.pickedQty),
  };

  const uomColumn: Column<BalanceView> = {
    key: 'uom',
    header: t.table.uom,
    width: WIDTH.uom,
    align: 'center',
    render: (row) => describeReference(toReference(uomLookup, row.uomId)),
  };

  const inTransitColumn = quantityColumn('inTransitQty', t.table.inTransitQty);

  const placeColumns = {
    item: [],
    lot: [lotColumn, warehouseColumn, locationColumn],
    location: [lotColumn],
  }[view];

  const columns: Column<BalanceView>[] = [
    ...(view === 'location' ? [warehouseColumn, locationColumn] : []),
    itemColumn,
    itemNameColumn,
    ...(view === 'item' ? [specColumn, uomColumn] : []),
    ...placeColumns,
    ...countColumn,
    quantityColumn('availableQty', t.table.availableQty),
    onHandColumn,
    ...(view === 'item' ? [reservedColumn] : []),
    ...(view === 'item' ? [] : [uomColumn]),
    quantityColumn('blockedQty', t.table.blockedQty),
    ...(view === 'item' ? [inTransitColumn] : []),
    {
      key: 'qualityStatusCode',
      header: t.table.qualityStatus,
      width: WIDTH.quality,
      align: 'center',
      render: (row) => qualityCell(row, codeNames),
    },
    ...(view === 'item' ? [] : [specColumn]),
    ...(view === 'lot' ? [inboundLotColumn] : []),
    {
      key: 'lastTransactionAt',
      header: t.table.lastTransactionAt,
      width: WIDTH.lastTransactionAt,
      align: 'center',
      render: (row) => orEmptyMark(formatTransactionAt(row.lastTransactionAt)),
    },
    ...(view === 'item' ? [] : [inTransitColumn]),
    {
      key: 'inventoryStatusCode',
      header: t.table.inventoryStatus,
      width: WIDTH.code,
      align: 'center',
      render: (row) => codeChip(row.inventoryStatusCode, codeNames?.inventory, inventoryTone),
    },
    {
      key: 'ownership',
      header: t.table.ownership,
      width: WIDTH.ownership,
      align: 'center',
      render: (row) => (
        <div className="stock-status-cell-inline">
          {row.ownerPartnerId !== null && (
            <span>{describeReference(toReference(partnerLookup, row.ownerPartnerId))}</span>
          )}
          {codeChip(row.ownershipTypeCode, codeNames?.ownership)}
        </div>
      ),
    },
    ...(view === 'item' ? [] : [fullLotColumn]),
  ];

  const sortable = new Set<string>(sortableKeysOf(view));
  const shown =
    isRowBlind === undefined
      ? columns
      : columns.map((column) =>
          QUANTITY_KEYS.has(column.key)
            ? {
                ...column,
                render: (row: BalanceView, index: number) =>
                  isRowBlind(row) ? (
                    <Chip variant="status" size="sm" status="idle">
                      {messages.stocktaking.inStatus.blindBadge}
                    </Chip>
                  ) : (
                    column.render?.(row, index)
                  ),
              }
            : column,
        );

  return shown.map((column) => ({
    ...column,
    sortable: sortable.has(column.key) && !(hasBlindRow && QUANTITY_KEYS.has(column.key)),
  }));
};

export interface BalanceTableProps extends BalanceColumnDeps {
  rows: BalanceView[];
  rowsBefore?: number;
  isLoading: boolean;
  hasQuery: boolean;
  isBeyondLast: boolean;
  sortKey: SortKey | null;
  onSortChange: (next: SortState | null) => void;
  onFirstPage: () => void;
  onRetryReferences: () => void;
}

export const BalanceTable = ({
  view,
  rows,
  rowsBefore = 0,
  isLoading,
  hasQuery,
  isBeyondLast,
  sortKey,
  selectedLotId,
  onSortChange,
  onFirstPage,
  onToggleSelect,
  onRetryReferences,
  uomLookup,
  partnerLookup,
  locationLookup,
  warehouseLookup,
  codeNames,
  pickedRowKey,
  onPickRow,
  countCell,
  isRowBlind,
  hasBlindRow,
}: BalanceTableProps) => {
  const lookups = { uomLookup, partnerLookup };
  const columns = buildBalanceColumns({
    view,
    ...lookups,
    ...(locationLookup === undefined ? {} : { locationLookup }),
    ...(warehouseLookup === undefined ? {} : { warehouseLookup }),
    codeNames,
    selectedLotId,
    onToggleSelect,
    ...(onPickRow === undefined ? {} : { onPickRow, pickedRowKey: pickedRowKey ?? null }),
    ...(countCell === undefined ? {} : { countCell }),
    ...(isRowBlind === undefined ? {} : { isRowBlind }),
    ...(hasBlindRow === undefined ? {} : { hasBlindRow }),
  });
  const groupAxis = groupAxisOf(view);

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.balances}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode => {
    if (!hasQuery) {
      return <EmptyState size="sm" title={t.empty.notQueriedTitle} />;
    }

    if (isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return <EmptyState size="sm" live title={t.empty.noResultTitle} />;
  };

  const groupKeyOf = (row: BalanceView): string =>
    toGroupKey(row, groupAxis === 'item' ? 'item' : 'location');

  const groupHeaderOf = (_key: string, groupRows: readonly BalanceView[]): ReactNode => {
    const first = groupRows[0];

    if (first === undefined) return null;

    return groupAxis === 'item'
      ? t.groupHeader.item(itemLabelOf(first))
      : t.groupHeader.location(locationLabelOf(first, locationLookup));
  };

  const listReferencesFailed = uomLookup.isError || partnerLookup.isError;

  return (
    <>
      <ListTable
        label={t.panes.list}
        key={view}
        storageKey={`omf-mes:stock-status:columns:balances:${view}`}
        className="stock-status-balance-table"
        freeGrow
        lead={{ column: rowNoColumn(rows, rowsBefore) }}
        columns={columns}
        rows={rows}
        getRowId={toRowKey}
        sort={hasQuery ? toSortState(sortKey) : null}
        onSortChange={onSortChange}
        {...(groupAxis === null ? {} : { groupBy: groupKeyOf, renderGroupHeader: groupHeaderOf })}
        empty={emptySlot()}
      />

      {listReferencesFailed && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.listReferencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
