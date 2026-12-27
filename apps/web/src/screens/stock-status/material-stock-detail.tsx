import type { BomWhereUsedItem, PurchaseOrderLineListItemForward } from '@omf-mes/api-client';
import { Button, Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import type { StockScope } from '../../patterns/stock-scope';
import { locationLabelOf } from './balance-table';
import { LotNoCell } from './cut-cells';
import { usePendingDecisions, type PendingDecision } from './lot-disposition-actions';
import {
  LOT_STOCK_TONES,
  afterRequestQty,
  lotStockState,
  toWarehouseStocks,
  type DetailStock,
  type IssueRequestShare,
  type MaterialStockScope,
  type WarehouseStock,
} from './material-stock';
import { useIssueRequestShares, useOpenPurchases, useWhereUsed } from './material-stock-queries';
import type { ReferenceSource } from './lookups';
import { StockFigures, type Figure } from './stock-figures';
import type { BalanceView } from './types';

const t = messages.stockStatus;
const tm = t.material;

const cut = (value: string): ReactNode => (
  <CutHint className="cut-hint-text" text={value}>
    {value}
  </CutHint>
);

interface SubTableProps<T> {
  title: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  empty: string;
  queries: readonly UseQueryResult<unknown>[];
}

const SubTable = <T,>({ title, columns, rows, getRowId, empty, queries }: SubTableProps<T>) => {
  const isError = queries.some((query) => query.isError);
  const isPending = queries.some((query) => query.isPending);

  return (
    <section className="material-stock-sub" aria-label={title}>
      <h3 className="stock-status-detail-title">
        {title}{' '}
        {!isError && !isPending && (
          <span className="po-board-list-count">{messages.common.paneList.count(rows.length)}</span>
        )}
      </h3>
      <div className="stock-status-row-detail-table material-stock-sub-table">
        {isError ? (
          <EmptyState
            size="sm"
            title={tm.failed}
            action={
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  for (const query of queries) if (query.isError) void query.refetch();
                }}
              >
                {messages.common.retry}
              </Button>
            }
          />
        ) : isPending ? (
          <div role="status" aria-label={title}>
            <SkeletonText lines={3} />
          </div>
        ) : (
          <Table
            density="compact"
            aria-label={title}
            columns={columns}
            rows={rows}
            getRowId={getRowId}
            empty={<EmptyState size="sm" title={empty} />}
          />
        )}
      </div>
    </section>
  );
};

export interface MaterialStockDetailProps {
  itemId: number;
  itemCode: string;
  itemName: string;
  scope: StockScope;
  stockScope: MaterialStockScope;
  stock: DetailStock | null;
  productionQty: number | null;
  balances: UseQueryResult<BalanceView[]>;
  soleWarehouseId: number | null;
  warehouses: ReferenceSource;
  today: string;
  hideQuantities: boolean;
  actions?: ReactNode;
  countInput?: ReactNode;
}

const requestFiguresOf = (stock: DetailStock): Figure[] => {
  const left = afterRequestQty(stock);
  return [
    {
      key: 'unpickedRequest',
      label: tm.table.unpickedRequestQty,
      value: stock.unpickedRequestQty ?? null,
    },
    {
      key: 'afterRequest',
      label: tm.table.afterRequestQty,
      value: left,
      tone: left !== null && left < 0 ? 'short' : 'main',
    },
  ];
};

const figuresOf = (
  stock: DetailStock,
  productionQty: number | null,
  isProduct: boolean,
): Figure[] => [
  ...(productionQty === null
    ? []
    : [
        {
          key: 'shortage',
          label: tm.table.shortageQty,
          value: stock.shortageQty,
          tone:
            stock.shortageQty !== null && stock.shortageQty > 0
              ? ('short' as const)
              : ('main' as const),
        },
        {
          key: 'required',
          label: tm.figures.required(productionQty),
          value: stock.requiredQty,
        },
      ]),
  { key: 'available', label: t.table.availableQty, value: stock.availableQty, tone: 'main' },
  ...(isProduct ? [] : requestFiguresOf(stock)),
  ...(stock.regrindQty !== null && stock.regrindQty > 0
    ? [{ key: 'regrind', label: tm.figures.regrind, value: stock.regrindQty }]
    : []),
  { key: 'onHand', label: t.table.onHandQty, value: stock.onHandQty },
  ...(isProduct
    ? [
        {
          key: 'reservedAndPicked',
          label: t.table.reservedAndPicked,
          value: stock.reservedQty + stock.pickedQty,
        },
        { key: 'blocked', label: t.table.blockedQty, value: stock.blockedQty },
      ]
    : [
        {
          key: 'reservedAndBlocked',
          label: tm.figures.reservedAndBlocked,
          value: stock.reservedQty + stock.pickedQty + stock.blockedQty,
        },
      ]),
  ...(isProduct && stock.inTransitQty === 0
    ? []
    : [{ key: 'inTransit', label: t.table.inTransitQty, value: stock.inTransitQty }]),
  ...(stock.openPurchaseQty === undefined
    ? []
    : [{ key: 'openPurchase', label: tm.table.openPurchaseQty, value: stock.openPurchaseQty }]),
  ...(productionQty === null
    ? []
    : [
        {
          key: 'producible',
          label: tm.table.producibleQty,
          value: stock.producibleQty,
          ...(stock.producibleQty === null ? {} : { text: tm.units(stock.producibleQty) }),
        },
      ]),
];

export const MaterialStockDetail = ({
  itemId,
  itemCode,
  itemName,
  scope,
  stockScope,
  stock,
  productionQty,
  balances,
  soleWarehouseId,
  warehouses,
  today,
  hideQuantities,
  actions,
  countInput,
}: MaterialStockDetailProps) => {
  const isProduct = scope === 'product';
  const purchases = useOpenPurchases(stockScope.plantId, itemId, !isProduct);
  const whereUsed = useWhereUsed(stockScope.plantId, itemId, !isProduct);
  const hasRequests = !isProduct && !hideQuantities && (stock?.unpickedRequestQty ?? 0) > 0;
  const issueRequests = useIssueRequestShares(stockScope, itemId, hasRequests);
  const pending = usePendingDecisions(
    soleWarehouseId === null ? null : { warehouseId: soleWarehouseId, itemId },
    scope,
  );
  const uom = stock?.uomCode ?? null;
  const warehouseLabel = (warehouseId: number | null): string =>
    warehouses.entries.find((entry) => entry.value === String(warehouseId))?.label ??
    t.values.unknown;

  const quantity = <T,>(
    key: string,
    header: string,
    valueOf: (row: T) => ReactNode,
  ): Column<T> => ({ key, header, width: '72px', align: 'end', render: valueOf });

  const warehouseColumns: Column<WarehouseStock>[] = [
    {
      key: 'warehouse',
      header: tm.warehouses.warehouse,
      width: '220px',
      render: (row) => cut(row.label),
    },
    quantity('onHand', t.table.onHandQty, (row) => formatQty(row.onHandQty)),
    quantity('available', t.table.availableQty, (row) => formatQty(row.availableQty)),
    quantity('inTransit', t.table.inTransitQty, (row) => formatQty(row.inTransitQty)),
  ];

  const requestColumns: Column<IssueRequestShare>[] = [
    {
      key: 'workOrder',
      header: tm.requests.workOrder,
      width: '152px',
      render: (row) =>
        cut(
          row.requestTypeCode === 'REPLENISHMENT'
            ? tm.requests.replenishment
            : (row.workOrderNo ?? row.requestNo),
        ),
    },
    {
      key: 'warehouse',
      header: tm.requests.warehouse,
      width: '168px',
      render: (row) => cut(row.warehouseName ?? warehouseLabel(row.warehouseId)),
    },
    {
      key: 'issueWorkDate',
      header: tm.requests.issueWorkDate,
      width: '96px',
      align: 'center',
      render: (row) => row.issueWorkDate ?? t.values.empty,
    },
    quantity('qty', tm.requests.qty, (row) => formatQty(row.qty)),
  ];

  const lotColumns: Column<BalanceView>[] = [
    {
      key: 'lot',
      header: t.table.shortLot,
      width: '104px',
      render: (row) =>
        row.lotId === null ? t.values.noLot : <LotNoCell lotNo={row.lotNo ?? t.values.unknown} />,
    },
    {
      key: 'warehouse',
      header: tm.warehouses.warehouse,
      width: '100px',
      render: (row) => cut(warehouseLabel(row.warehouseId)),
    },
    {
      key: 'location',
      header: t.table.location,
      width: '88px',
      render: (row) => cut(locationLabelOf(row)),
    },
    quantity('onHand', t.table.onHandQty, (row) =>
      formatQty(row.onHandQty > 0 ? row.onHandQty : row.inTransitQty || row.onHandQty),
    ),
    quantity('available', t.table.availableQty, (row) => formatQty(row.availableQty)),
    {
      key: 'status',
      header: tm.lots.status,
      width: '72px',
      render: (row) => {
        const state = lotStockState(row);
        return (
          <Chip variant="status" size="sm" status={LOT_STOCK_TONES[state]}>
            {tm.lots.states[state]}
          </Chip>
        );
      },
    },
  ];

  const isLate = (line: PurchaseOrderLineListItemForward): boolean =>
    line.expectedReceiptDate !== null && line.expectedReceiptDate < today;
  const purchaseColumns: Column<PurchaseOrderLineListItemForward>[] = [
    {
      key: 'orderNo',
      header: tm.purchases.orderNo,
      width: '120px',
      render: (line) => cut(line.erpPurchaseOrderNo ?? line.purchaseOrderNo),
    },
    {
      key: 'supplier',
      header: tm.purchases.supplier,
      width: '140px',
      render: (line) => cut(line.supplierName),
    },
    {
      key: 'expectedDate',
      header: tm.purchases.expectedDate,
      width: '96px',
      align: 'center',
      render: (line) => line.expectedReceiptDate ?? t.values.empty,
    },
    {
      key: 'status',
      header: tm.purchases.status,
      width: '64px',
      render: (line) => (
        <Chip variant="status" size="sm" status={isLate(line) ? 'error' : 'info'}>
          {isLate(line) ? tm.purchases.late : tm.purchases.planned}
        </Chip>
      ),
    },
    quantity('remaining', tm.purchases.remainingQty, (line) =>
      formatBaseQty(line.remainingQty, line.uomCode),
    ),
  ];

  const whereUsedColumns: Column<BomWhereUsedItem>[] = [
    {
      key: 'itemCode',
      header: t.table.itemCode,
      width: '128px',
      render: (item) => cut(item.itemCode),
    },
    {
      key: 'itemName',
      header: t.table.itemName,
      width: '168px',
      render: (item) => cut(item.itemName),
    },
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: '112px',
      render: (item) => cut(item.itemSpec ?? t.values.empty),
    },
    {
      key: 'type',
      header: tm.whereUsed.type,
      width: '64px',
      align: 'center',
      render: (item) => tm.whereUsed.types[item.itemTypeCode] ?? item.itemTypeCode,
    },
    quantity('unitRequired', tm.table.unitRequiredQty, (item) =>
      item.unitRequiredQty === null
        ? t.values.empty
        : formatBaseQty(item.unitRequiredQty, item.uomCode),
    ),
  ];

  const decisionColumns: Column<PendingDecision>[] = [
    {
      key: 'lot',
      header: t.rowDetail.lotNo,
      width: '200px',
      render: (decision) =>
        decision.lotNo == null ? t.values.noLot : <LotNoCell lotNo={decision.lotNo} />,
    },
    {
      key: 'type',
      header: t.rowDetail.decisionType,
      width: '96px',
      align: 'center',
      render: (decision) =>
        t.pick.types[decision.dispositionTypeCode as keyof typeof t.pick.types] ??
        decision.dispositionTypeCode,
    },
    quantity('qty', t.rowDetail.decisionQty, (decision) =>
      formatBaseQty(decision.decisionQty, uom),
    ),
  ];

  const rows = balances.data ?? [];
  const pendingRows = pending.data ?? [];

  return (
    <div className="material-stock-detail">
      <div className="stock-status-detail-head">
        <div className="material-stock-item">
          <strong className="stock-status-item-code">{itemCode}</strong>
          <span>{itemName}</span>
          {stock?.itemSpec != null && stock.itemSpec !== '' && (
            <span className="material-stock-spec">
              {messages.common.itemSpec} {stock.itemSpec}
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
        stock !== null && (
          <StockFigures figures={figuresOf(stock, productionQty, isProduct)} uom={stock.uomCode} />
        )
      )}

      {countInput}

      <div className="material-stock-grid">
        {!hideQuantities && (
          <>
            <SubTable
              title={tm.warehouses.title}
              columns={warehouseColumns}
              rows={toWarehouseStocks(
                rows,
                warehouses.entries,
                stockScope,
                t.values.unknown,
                !isProduct,
              )}
              getRowId={(row) => String(row.warehouseId)}
              empty={tm.warehouses.empty}
              queries={[balances]}
            />
            {hasRequests && (
              <SubTable
                title={tm.requests.title}
                columns={requestColumns}
                rows={issueRequests.data ?? []}
                getRowId={(row) => row.key}
                empty={tm.requests.empty}
                queries={[issueRequests]}
              />
            )}
            <SubTable
              title={tm.lots.title}
              columns={lotColumns}
              rows={rows}
              getRowId={(row) =>
                [
                  row.lotId,
                  row.warehouseId,
                  row.locationId,
                  row.ownershipTypeCode,
                  row.ownerPartnerId,
                ]
                  .map(String)
                  .join(':')
              }
              empty={tm.lots.empty}
              queries={[balances]}
            />
          </>
        )}
        {!isProduct && (
          <>
            <SubTable
              title={tm.purchases.title}
              columns={purchaseColumns}
              rows={purchases.data ?? []}
              getRowId={(line) => String(line.purchaseOrderLineId)}
              empty={tm.purchases.empty}
              queries={[purchases]}
            />
            <SubTable
              title={tm.whereUsed.title}
              columns={whereUsedColumns}
              rows={whereUsed.data ?? []}
              getRowId={(item) => String(item.itemId)}
              empty={tm.whereUsed.empty}
              queries={[whereUsed]}
            />
          </>
        )}
        {(pendingRows.length > 0 || pending.isError) && (
          <SubTable
            title={t.rowDetail.pending}
            columns={
              hideQuantities
                ? decisionColumns.filter((column) => column.key !== 'qty')
                : decisionColumns
            }
            rows={pendingRows}
            getRowId={(decision) => String(decision.dispositionDecisionId)}
            empty={t.rowDetail.noPending}
            queries={[pending]}
          />
        )}
      </div>
    </div>
  );
};
