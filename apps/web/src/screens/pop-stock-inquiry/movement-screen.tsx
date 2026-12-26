import type {
  MovementDocumentStatusCode,
  MovementResultCode,
  WarehouseMovementDocumentRow,
  WarehouseMovementItem,
  WarehouseMovementRange,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcPageNav,
  PcSearchTools,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePaused,
  usePcPage,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  PcSplit,
} from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { calendarMonth } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import {
  DIRECTIONS,
  DOCUMENT_STATUS_CODES,
  RESULT_CODES,
  movementRowKey,
  movementRowStatusText,
  type MovementDirection,
} from '../warehouse-movement/model';
import { movementKeys } from '../warehouse-movement/queries';
import { ItemField } from './item-field';
import { MovementDetailPanes, movementQty, statusClass } from './movement-detail';
import { useMovementDocumentRows, useMovementItems } from './movement-queries';
import { StockViewChoices, WarehouseField, type StockView } from './pc-parts';
import { useWarehouses, type ItemOption } from './queries';

const t = messages.popStockInquiry;
const tm = messages.warehouseMovement;

const ROW_PAUSE_MS = 120;

type Basis = 'ITEM' | 'DOCUMENT';
const BASES: readonly Basis[] = ['ITEM', 'DOCUMENT'];

const RESULT_CLASS: Record<MovementResultCode, string | undefined> = {
  QTY_DIFFERENCE: 'psi-bad',
  RECEIPT_LATE: 'psi-bad',
  RETURN_LATE: 'psi-bad',
  IN_TRANSIT: 'psi-warn',
  MATCHED: undefined,
};

const noColumn = <Row,>(before: number): PcColumn<Row> =>
  pcMidColumn('no', t.columns.no, 52, (_row, index) => before + index + 1);

const itemColumns = (before: number): PcColumn<WarehouseMovementItem>[] => [
  noColumn(before),
  pcMidColumn('result', tm.list.columns.result, 130, (row) => (
    <span className={RESULT_CLASS[row.resultCode]}>{tm.result[row.resultCode]}</span>
  )),
  pcTextColumn('code', tm.list.columns.code, 170, (row) => row.itemCode),
  pcTextColumn('name', tm.list.columns.name, undefined, (row) => row.itemName),
  {
    key: 'spec',
    header: messages.common.itemSpec,
    width: 200,
    render: (row) => <PcItemSpec of={{ itemCode: row.itemCode }} />,
  },
  pcQtyColumn('difference', tm.list.columns.difference, 110, (row) =>
    movementQty(row.differenceQty, 'psi-bad'),
  ),
  pcQtyColumn('issued', tm.list.columns.issued, 120, (row) => formatQty(row.issuedQty)),
  pcQtyColumn('received', tm.list.columns.received, 120, (row) => formatQty(row.receivedQty)),
  pcQtyColumn('inTransit', tm.list.columns.inTransit, 110, (row) =>
    movementQty(row.issueInTransitQty, 'psi-warn'),
  ),
  pcQtyColumn('returned', tm.list.columns.returned, 120, (row) => formatQty(row.returnedQty)),
  pcQtyColumn('returnReceived', tm.list.columns.returnReceived, 120, (row) =>
    formatQty(row.returnReceivedQty),
  ),
  pcMidColumn('uom', tm.list.columns.uom, 64, (row) => row.uomCode),
];

const documentColumns = (before: number): PcColumn<WarehouseMovementDocumentRow>[] => [
  noColumn(before),
  pcMidColumn('status', tm.documents.columns.status, 130, (row) => (
    <span className={statusClass(row.statusCode)}>{movementRowStatusText(row)}</span>
  )),
  pcMidColumn('date', tm.documents.columns.date, 104, (row) => row.businessDate),
  pcMidColumn(
    'direction',
    tm.documents.columns.direction,
    64,
    (row) => tm.detail.direction[row.directionCode],
  ),
  {
    ...pcMidColumn<WarehouseMovementDocumentRow>(
      'from',
      tm.documents.columns.from,
      90,
      (row) => row.fromWarehouseCode,
    ),
    title: (row) => row.fromWarehouseName,
  },
  {
    ...pcMidColumn<WarehouseMovementDocumentRow>(
      'to',
      tm.documents.columns.to,
      90,
      (row) => row.toWarehouseCode,
    ),
    title: (row) => row.toWarehouseName,
  },
  pcTextColumn('code', tm.documents.columns.code, 140, (row) => row.itemCode),
  pcTextColumn('name', tm.documents.columns.name, undefined, (row) => row.itemName),
  {
    key: 'spec',
    header: messages.common.itemSpec,
    width: 150,
    render: (row) => <PcItemSpec of={{ itemCode: row.itemCode }} />,
  },
  pcQtyColumn('difference', tm.documents.columns.difference, 100, (row) =>
    movementQty(row.differenceQty, 'psi-bad'),
  ),
  pcQtyColumn('sent', tm.documents.columns.sent, 100, (row) => formatQty(row.sentQty)),
  pcQtyColumn('received', tm.documents.columns.received, 110, (row) =>
    row.receivedQty === null ? tm.none : formatQty(row.receivedQty),
  ),
  pcQtyColumn('inTransit', tm.documents.columns.inTransit, 100, (row) =>
    movementQty(row.inTransitQty, 'psi-warn'),
  ),
  pcMidColumn('uom', tm.documents.columns.uom, 56, (row) => row.uomCode),
  pcTextColumn('no', tm.documents.columns.no, 180, (row) => row.documentNo),
];

const StatusChoices = <Code extends string>({
  label,
  codes,
  textOf,
  counts,
  value,
  onChange,
}: {
  label: string;
  codes: readonly Code[];
  textOf: Record<Code, string>;
  counts: Record<Code, number>;
  value: Code | null;
  onChange: (code: Code | null) => void;
}) => {
  const total = codes.reduce((sum, code) => sum + counts[code], 0);

  return (
    <div className="psi-choices" role="group" aria-label={label}>
      {[null, ...codes].map((code) => (
        <button
          key={code ?? 'ALL'}
          type="button"
          aria-pressed={value === code}
          onClick={() => {
            onChange(code);
          }}
        >
          {`${code === null ? tm.filters.all : textOf[code]} ${formatQty(code === null ? total : counts[code])}`}
        </button>
      ))}
    </div>
  );
};

const warehouseRange = (
  warehouse: { warehouseId: number; warehouseTypeCode: string } | undefined,
): Pick<WarehouseMovementRange, 'materialWarehouseId' | 'productionWarehouseId'> | null => {
  switch (warehouse?.warehouseTypeCode) {
    case 'MATERIAL':
      return { materialWarehouseId: warehouse.warehouseId };
    case 'PRODUCTION':
      return { productionWarehouseId: warehouse.warehouseId };
    default:
      return null;
  }
};

export const PcStockMovement = ({
  chosenWarehouseId,
  onWarehouse,
  onView,
}: {
  chosenWarehouseId: number | null;
  onWarehouse: (id: number | null) => void;
  onView: (view: StockView) => void;
}) => {
  const queryClient = useQueryClient();
  const identity = usePopIdentity();
  const plantId = identity.plantId ?? null;
  const warehouses = useWarehouses();
  const warehouseId = chosenWarehouseId ?? identity.warehouseId ?? null;
  const warehouse = warehouses.data?.find((each) => each.warehouseId === warehouseId);

  const [basis, setBasis] = useState<Basis>('ITEM');
  const [period, setPeriod] = useState(() => calendarMonth());
  const [item, setItem] = useState<ItemOption | null>(null);
  const [direction, setDirection] = useState<MovementDirection | null>(null);
  const [result, setResult] = useState<MovementResultCode | null>(null);
  const [status, setStatus] = useState<MovementDocumentStatusCode | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const scope = warehouseRange(warehouse);
  const range: WarehouseMovementRange | null =
    plantId === null || scope === null
      ? null
      : { plantId, dateFrom: period.from, dateTo: period.to, ...scope };
  const listRange =
    range === null ? null : { ...range, ...(item === null ? {} : { itemId: item.itemId }) };

  const itemQuery =
    basis === 'ITEM' && listRange !== null
      ? { ...listRange, ...(result === null ? {} : { resultCode: result }) }
      : null;
  const documentQuery =
    basis === 'DOCUMENT' && listRange !== null
      ? {
          ...listRange,
          ...(direction === null ? {} : { directionCode: direction }),
          ...(status === null ? {} : { statusCode: status }),
        }
      : null;
  const page = usePcPage([itemQuery, documentQuery], () => {
    setOpenKey(null);
  });
  const items = useMovementItems(itemQuery, page);
  const documents = useMovementDocumentRows(documentQuery, page);
  const list = basis === 'ITEM' ? items : documents;
  const itemRows = items.data?.items ?? [];
  const documentRows = documents.data?.items ?? [];
  const rowKeys =
    basis === 'ITEM'
      ? itemRows.map((row) => String(row.itemId))
      : documentRows.map((row) => movementRowKey(row));

  const settledKey = usePaused(openKey, ROW_PAUSE_MS);
  const openDocument =
    basis === 'DOCUMENT'
      ? documentRows.find((row) => movementRowKey(row) === settledKey)
      : undefined;
  const openItemId =
    openDocument?.itemId ??
    (basis === 'ITEM'
      ? itemRows.find((row) => String(row.itemId) === settledKey)?.itemId
      : undefined);

  const changeCondition = (apply: () => void): void => {
    apply();
    setOpenKey(null);
  };

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: movementKeys.all });
  };

  const reset = (): void => {
    changeCondition(() => {
      onWarehouse(null);
      setPeriod(calendarMonth());
      setItem(null);
      setDirection(null);
      setResult(null);
      setStatus(null);
      page.onPage(1);
    });
  };

  usePcShortcuts({ F8: refresh });
  usePcRowKeys({
    ids: rowKeys,
    current: openKey,
    onMove: setOpenKey,
  });

  const listProps = {
    revealKey: openKey,
    isLoading: warehouses.isPending || (range !== null && list.isPending),
    empty: warehouses.isError ? (
      <PcLoadFailed
        title={t.movement.loadFailed}
        retryLabel={t.retry}
        onRetry={() => void warehouses.refetch()}
      />
    ) : list.isError ? (
      <PcLoadFailed
        title={t.movement.loadFailed}
        retryLabel={t.retry}
        onRetry={() => void list.refetch()}
      />
    ) : range === null ? (
      t.movement.awaitingWarehouse
    ) : (
      tm.list.empty
    ),
  };

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PuScreen className="psi-body">
        <div className="psi-cond" role="group" aria-label={tm.filters.label}>
          <StockViewChoices value="movement" onChange={onView} />
          <WarehouseField
            value={warehouseId}
            warehouses={warehouses}
            onChange={(id) => {
              changeCondition(() => {
                onWarehouse(id);
              });
            }}
          />
          <div className="psi-cell">
            {t.movement.basis}
            <div className="psi-choices" role="group" aria-label={t.movement.basis}>
              {BASES.map((each) => (
                <button
                  key={each}
                  type="button"
                  aria-pressed={basis === each}
                  onClick={() => {
                    changeCondition(() => {
                      setBasis(each);
                    });
                  }}
                >
                  {tm.view[each]}
                </button>
              ))}
            </div>
          </div>
          <PeriodField
            label={t.movement.period}
            value={period}
            onChange={(next) => {
              changeCondition(() => {
                setPeriod(next);
              });
            }}
          />
          <div className="psi-cell">
            {t.movement.item.label}
            <ItemField
              kind="any"
              value={item}
              plantId={plantId}
              onChange={(next) => {
                changeCondition(() => {
                  setItem(next);
                });
              }}
            />
          </div>
          {basis === 'ITEM' ? null : (
            <label className="psi-cell">
              {tm.filters.direction}
              <select
                className="psi-input psi-state"
                value={direction ?? ''}
                onChange={(event) => {
                  changeCondition(() => {
                    setDirection(DIRECTIONS.find((each) => each === event.target.value) ?? null);
                  });
                }}
              >
                <option value="">{tm.filters.all}</option>
                {DIRECTIONS.map((each) => (
                  <option key={each} value={each}>
                    {tm.detail.direction[each]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <PcSearchTools
            resetLabel={t.search.reset}
            submitLabel={t.search.submit}
            onReset={reset}
            onSubmit={refresh}
          />
        </div>

        <PcSplit axis="y" name="movement">
          <section className="psi-section">
            <div className="psi-head">
              <h2>{basis === 'ITEM' ? tm.list.label : tm.documents.label}</h2>
              {basis === 'ITEM' && items.data?.counts !== undefined ? (
                <StatusChoices
                  label={tm.resultFilter}
                  codes={RESULT_CODES}
                  textOf={tm.result}
                  counts={items.data.counts}
                  value={result}
                  onChange={(next) => {
                    changeCondition(() => {
                      setResult(next);
                    });
                  }}
                />
              ) : null}
              {basis === 'DOCUMENT' && documents.data?.counts !== undefined ? (
                <StatusChoices
                  label={tm.documentStatusFilter}
                  codes={DOCUMENT_STATUS_CODES}
                  textOf={tm.documentStatus}
                  counts={documents.data.counts}
                  value={status}
                  onChange={(next) => {
                    changeCondition(() => {
                      setStatus(next);
                    });
                  }}
                />
              ) : null}
              {list.data === undefined ? null : (
                <span className="psi-note">
                  {messages.screenPatterns.pageNav.total(list.data.total)}
                </span>
              )}
              <PcPageNav of={page} total={list.data?.total} />
            </div>
            {basis === 'ITEM' ? (
              <PcGrid
                key={`item-${String(page.page)}`}
                {...listProps}
                label={tm.list.label}
                storageKey="omf-mes:pop-pc:columns:movement:items"
                columns={itemColumns(rowsBefore(page))}
                rows={itemRows}
                rowKey={(row) => String(row.itemId)}
                isCurrent={(row) => String(row.itemId) === openKey}
                onRowClick={(row) => {
                  setOpenKey(String(row.itemId));
                }}
              />
            ) : (
              <PcGrid
                key={`document-${String(page.page)}`}
                {...listProps}
                label={tm.documents.label}
                storageKey="omf-mes:pop-pc:columns:movement:documents"
                columns={documentColumns(rowsBefore(page))}
                rows={documentRows}
                rowKey={movementRowKey}
                isCurrent={(row) => movementRowKey(row) === openKey}
                onRowClick={(row) => {
                  setOpenKey(movementRowKey(row));
                }}
              />
            )}
          </section>

          {range === null || openItemId === undefined ? (
            <section className="psi-section">
              <div className="psi-head">
                <h2>{tm.detail.label}</h2>
              </div>
              <div className="psi-grid">
                <div className="psi-grid-empty">
                  {basis === 'ITEM' ? tm.detail.pickTitle : tm.documents.pickTitle}
                </div>
              </div>
            </section>
          ) : (
            <MovementDetailPanes
              key={openItemId}
              itemId={openItemId}
              range={range}
              endsToday={period.to >= plantToday()}
              currentDocumentNo={openDocument?.documentNo ?? null}
            />
          )}
        </PcSplit>
      </PuScreen>
    </main>
  );
};
