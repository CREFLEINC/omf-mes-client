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
import { ROW_PICK_CLASS } from '../../patterns/row-pick';
import { formatTransactionAt } from './as-of';
import { inventoryTone, qualityTone } from './code-tone';
import type { StockCodeNames } from './code-names';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { sortableKeysOf, toSortState, type SortKey } from './sort';
import { toGroupKey, toRowKey, type BalanceView } from './types';
import { groupAxisOf, type ViewAxis } from './view-axis';

const t = messages.stockStatus;

const WIDTH = {
  axis: '200px',
  itemCode: '152px',
  itemName: '160px',
  lot: '144px',
  onHandQty: '120px',
  availableQty: '88px',
  blocked: '136px',
  inTransit: '88px',
  uom: '96px',
  code: '120px',
  ownership: '128px',
  lastTransactionAt: '168px',
  inboundLot: '168px',
  count: '96px',
} as const;

export interface BalanceColumnDeps {
  view: ViewAxis;
  uomLookup: ReferenceSource;
  partnerLookup: ReferenceSource;
  locationLookup?: ReferenceSource;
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
  if (row.locationId === null) return t.values.empty;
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

const QUANTITY_KEYS: ReadonlySet<string> = new Set(['onHandQty', 'availableQty', 'blockedQty']);

export const buildBalanceColumns = ({
  view,
  uomLookup,
  partnerLookup,
  locationLookup,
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
    render: (row) => {
      const { name } = itemCodeNameOf(row);
      return (
        <CutHint className="cut-hint-text" text={name}>
          {name}
        </CutHint>
      );
    },
  };

  const specColumn = itemSpecColumn<BalanceView>((row) => ({ itemId: row.itemId }));

  const lotColumn: Column<BalanceView> = {
    key: 'lotNo',
    header: t.table.lot,
    width: WIDTH.lot,
    render: (row) => {
      if (row.lotId === null) {
        if (row.isUnstocked !== true || onPickRow === undefined) return t.values.noLot;
        const code = itemCodeNameOf(row).code;
        const isPicked = balanceRowKey(row) === pickedRowKey;
        return (
          <button
            type="button"
            className={`link-cell ${ROW_PICK_CLASS}`}
            aria-current={isPicked ? 'true' : undefined}
            aria-label={isPicked ? t.actions.deselectRow(code) : t.actions.selectRow(code)}
            onClick={() => {
              onPickRow(row);
            }}
          >
            {t.values.noLot}
          </button>
        );
      }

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
          {name}
        </button>
      );
    },
  };

  const locationColumn: Column<BalanceView> = {
    key: 'locationCode',
    header: t.table.location,
    width: WIDTH.axis,
    render: (row) => {
      const label = locationLabelOf(row, locationLookup);
      return (
        <CutHint className="cut-hint-text" text={label}>
          {label}
        </CutHint>
      );
    },
  };

  const inboundLotColumn: Column<BalanceView> = {
    key: 'inboundLot',
    header: t.table.inboundLot,
    width: WIDTH.inboundLot,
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

  const axisColumns: Column<BalanceView>[] = {
    item: [itemColumn, itemNameColumn, specColumn, ...countColumn],
    lot: [itemColumn, itemNameColumn, specColumn, lotColumn, ...countColumn, inboundLotColumn],
    location: [locationColumn, itemColumn, itemNameColumn, specColumn, ...countColumn],
  }[view];

  const columns: Column<BalanceView>[] = [
    ...axisColumns,
    {
      key: 'onHandQty',
      header: t.table.onHandQty,
      width: WIDTH.onHandQty,
      align: 'end',
      render: (row) => (
        <div className="stock-status-cell-inline">
          <span>{row.onHandQty}</span>
          {row.onHandQty < 0 && (
            <Chip variant="status" status="warning" size="sm">
              {t.values.negativeOnHand}
            </Chip>
          )}
        </div>
      ),
    },
    {
      key: 'availableQty',
      header: t.table.availableQty,
      width: WIDTH.availableQty,
      align: 'end',
      render: (row) => row.availableQty,
    },
    {
      key: 'blockedQty',
      header: t.table.blockedQty,
      width: WIDTH.blocked,
      align: 'end',
      render: (row) => (
        <div className="stock-status-cell-inline">
          <span>{row.blockedQty}</span>
          {row.heldLotCount !== null && row.heldLotCount > 0 && (
            <Chip variant="status" status="warning" size="sm">
              {t.values.heldLotCount(row.heldLotCount)}
            </Chip>
          )}
        </div>
      ),
    },
    {
      key: 'inTransitQty',
      header: t.table.inTransitQty,
      width: WIDTH.inTransit,
      align: 'end',
      render: (row) => (row.inTransitQty === 0 ? t.values.empty : row.inTransitQty),
    },
    {
      key: 'uom',
      header: t.table.uom,
      width: WIDTH.uom,
      render: (row) => describeReference(toReference(uomLookup, row.uomId)),
    },
    {
      key: 'qualityStatusCode',
      header: t.table.qualityStatus,
      width: WIDTH.code,
      render: (row) => codeChip(row.qualityStatusCode, codeNames?.quality, qualityTone),
    },
    {
      key: 'inventoryStatusCode',
      header: t.table.inventoryStatus,
      width: WIDTH.code,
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
    {
      key: 'lastTransactionAt',
      header: t.table.lastTransactionAt,
      width: WIDTH.lastTransactionAt,
      align: 'center',
      render: (row) => orEmptyMark(formatTransactionAt(row.lastTransactionAt)),
    },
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
        storageKey="omf-mes:stock-status:columns:balances"
        className="stock-status-balance-table"
        freeGrow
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
