import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import {
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSplit,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  usePaused,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { workerText } from '../pop-work-history/history-rows';
import { recentWeek, type UnitPeriod } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  lotRowsOf,
  shipmentHistoryKeys,
  useShipmentDetail,
  useShipmentHistory,
  type Shipment,
  type ShipmentLotRow,
} from './queries';
import { STATUS_NAMES, at, customerText } from './touch-screen';

const t = messages.popShipmentHistory;
const stock = messages.popStockInquiry;

const ROW_PAUSE_MS = 120;
const SEARCH_PAUSE_MS = 250;
const NEAR_END_ROWS = 5;

const columns: PcColumn<Shipment>[] = [
  pcMidColumn('no', stock.columns.no, 52, (_row, index) => index + 1),
  pcMidColumn('shippedAt', t.detail.shippedAt, 146, (row) => at(row.shippedAt)),
  pcMidColumn('status', t.pc.status, 90, (row) => (
    <span className={row.statusCode === 'CANCELLED' ? 'psi-bad' : undefined}>
      {STATUS_NAMES[row.statusCode] ?? row.statusCode}
    </span>
  )),
  pcTextColumn('customer', t.pc.customer, undefined, customerText),
  pcTextColumn(
    'shipTo',
    t.detail.shipTo,
    300,
    (row) => row.shipTo?.partnerName ?? row.shipTo?.partnerCode ?? t.none,
  ),
  pcTextColumn('shipmentNo', t.detail.shipmentNo, 180, (row) => row.shipmentNo),
  pcTextColumn('requestNo', t.detail.requestNo, 180, (row) => row.shipmentRequestNo ?? t.none),
  pcTextColumn('salesOrderNo', t.detail.salesOrderNo, 170, (row) => row.salesOrderNo ?? t.none),
  pcTextColumn(
    'worker',
    t.pc.worker,
    170,
    (row) => workerText(row.completedWorker?.workerName, row.completedWorker?.workerNo) ?? t.none,
  ),
];

export const PcShipmentHistory = () => {
  const queryClient = useQueryClient();
  const uom = useUomLookup();
  const [period, setPeriod] = useState<UnitPeriod>(recentWeek);
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const settledQ = usePaused(q.trim(), SEARCH_PAUSE_MS);
  const list = useShipmentHistory(period, settledQ);
  const rows = list.data?.items ?? [];
  const selected = rows.find((row) => row.shipmentId === selectedId);
  const openId = selected?.shipmentId ?? null;
  const settledId = usePaused(openId, ROW_PAUSE_MS);
  const isSettling = settledId !== openId;
  const detail = useShipmentDetail(isSettling ? null : openId);
  const lots = useMemo(() => lotRowsOf(detail.data), [detail.data]);

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: shipmentHistoryKeys.all });
  };

  const loadMore = (): void => {
    if (list.hasNextPage && !list.isFetching && !list.isError) void list.fetchNextPage();
  };

  usePcShortcuts({ F8: refresh });
  usePcRowKeys({
    ids: rows.map((row) => row.shipmentId),
    current: openId,
    onMove: (id, index) => {
      setSelectedId(id);
      if (index >= rows.length - NEAR_END_ROWS) loadMore();
    },
  });

  const lotColumns: PcColumn<ShipmentLotRow>[] = [
    pcMidColumn('no', t.lots.no, 52, (row) => row.no),
    pcTextColumn('itemCode', stock.columns.itemCode, 140, (row) => row.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 200,
      render: (row) => <PcItemSpec of={{ itemCode: row.itemCode }} />,
    },
    pcQtyColumn('qty', t.lots.qty, 100, (row) => formatQty(row.qty)),
    pcMidColumn('uom', stock.columns.uom, 60, (row) => uom.labelOf(row.uomId) ?? t.none),
    pcTextColumn('lotNo', stock.detail.lotNo, 380, (row) => row.lotNo ?? t.none),
    pcMidColumn('inspection', t.lots.inspection, 80, (row) =>
      row.oqcPassed ? t.lots.passed : t.none,
    ),
  ];

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PeriodField
            label={t.pc.period}
            value={period}
            onChange={(next) => {
              setPeriod(next);
              setSelectedId(null);
            }}
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.search}
            value={q}
            onChange={(next) => {
              setQ(next);
              setSelectedId(null);
            }}
            onSubmit={refresh}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            onReset={() => {
              setPeriod(recentWeek());
              setQ('');
              setSelectedId(null);
            }}
            onSubmit={refresh}
          />
        </div>

        <PcSplit axis="y" name="shipment-history">
          <PcSection
            title={t.list.label}
            head={
              list.data === undefined ? null : (
                <span className="psi-note">{t.pc.rows(list.data.total)}</span>
              )
            }
          >
            <PcGrid
              key={`${period.from}|${period.to}|${settledQ}`}
              label={t.list.label}
              storageKey="omf-mes:pop-pc:columns:shipment-history"
              columns={columns}
              rows={rows}
              rowKey={(row) => String(row.shipmentId)}
              isCurrent={(row) => row.shipmentId === openId}
              revealKey={openId}
              isLoading={list.isPending}
              onRowClick={(row) => {
                setSelectedId(row.shipmentId);
              }}
              onNearEnd={loadMore}
              empty={
                list.isError ? (
                  <PcLoadFailed
                    title={t.list.loadFailed}
                    retryLabel={t.list.retry}
                    onRetry={() => void list.refetch()}
                  />
                ) : settledQ === '' ? (
                  t.list.empty
                ) : (
                  t.list.emptySearch
                )
              }
            />
          </PcSection>

          <PcSection
            title={t.lots.label}
            head={
              selected === undefined ? null : (
                <>
                  <span className="psi-note">{selected.shipmentNo}</span>
                  {detail.data === undefined ? null : (
                    <span className="psi-note">{t.lots.total(lots.length)}</span>
                  )}
                </>
              )
            }
          >
            <PcGrid
              key={openId}
              label={t.lots.label}
              storageKey="omf-mes:pop-pc:columns:shipment-history-lots"
              columns={lotColumns}
              rows={lots}
              rowKey={(row) => String(row.key)}
              rowClass={() => 'is-fixed'}
              isLoading={openId !== null && (isSettling || detail.isPending)}
              empty={
                openId === null ? (
                  t.pc.awaiting
                ) : detail.isError ? (
                  <PcLoadFailed
                    title={t.detail.loadFailed}
                    retryLabel={t.list.retry}
                    onRetry={() => void detail.refetch()}
                  />
                ) : (
                  t.lots.empty
                )
              }
            />
          </PcSection>
        </PcSplit>
      </PuScreen>
    </main>
  );
};
