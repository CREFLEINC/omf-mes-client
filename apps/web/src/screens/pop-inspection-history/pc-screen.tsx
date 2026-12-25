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
import { recentWeek, type UnitPeriod } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  isShipmentRequest,
  lotRowsOf,
  requestJudgmentOf,
  type InspectionLotRow,
  type InspectionRequest,
  type JudgmentCode,
} from './history-rows';
import {
  inspectionHistoryKeys,
  useFinalJudgments,
  useInspectionDetail,
  useInspectionHistory,
  useInspectionRounds,
} from './queries';
import { at } from './touch-screen';

const t = messages.popInspectionHistory;
const stock = messages.popStockInquiry;

const ROW_PAUSE_MS = 120;
const SEARCH_PAUSE_MS = 250;
const NEAR_END_ROWS = 5;

const JUDGMENT_CLASS: Partial<Record<JudgmentCode, string>> = {
  REJECTED: 'psi-bad',
  HELD: 'psi-warn',
};

const judgmentCell = (judgment: JudgmentCode | null, pending: string) =>
  judgment === null ? (
    pending
  ) : (
    <span className={JUDGMENT_CLASS[judgment]}>{t.judgment[judgment]}</span>
  );

const lotColumns = (uomCode: string): PcColumn<InspectionLotRow>[] => [
  pcMidColumn('no', t.lots.no, 52, (row) => row.no),
  pcMidColumn('judgment', t.lots.judgment, 90, (row) =>
    judgmentCell(row.judgment, t.judgment.notInspected),
  ),
  pcQtyColumn('qty', t.lots.qty, 100, (row) => (row.qty === null ? t.none : formatQty(row.qty))),
  pcMidColumn('uom', stock.columns.uom, 60, () => uomCode),
  pcTextColumn('lotNo', stock.detail.lotNo, 380, (row) => row.lotNo ?? t.none),
  pcMidColumn('inspectedAt', t.lots.inspectedAt, 146, (row) => at(row.inspectedAt)),
  pcTextColumn('inspector', t.lots.inspector, 160, (row) => row.inspectorName ?? t.none),
  pcTextColumn('defects', t.lots.defects, undefined, (row) =>
    row.defects.length === 0 ? t.none : row.defects.join(', '),
  ),
];

export const PcInspectionHistory = () => {
  const queryClient = useQueryClient();
  const uom = useUomLookup();
  const [period, setPeriod] = useState<UnitPeriod>(recentWeek);
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const settledQ = usePaused(q.trim(), SEARCH_PAUSE_MS);
  const list = useInspectionHistory(period, settledQ);
  const rows = list.data?.items ?? [];
  const finalJudgments = useFinalJudgments(
    rows.filter((row) => !isShipmentRequest(row)).map((row) => row.inspectionRequestId),
  );
  const selected = rows.find((row) => row.inspectionRequestId === selectedId);
  const openId = selected?.inspectionRequestId ?? null;
  const settledId = usePaused(openId, ROW_PAUSE_MS);
  const isSettling = settledId !== openId;
  const detail = useInspectionDetail(isSettling ? null : openId);
  const needsRounds = selected !== undefined && !isShipmentRequest(selected);
  const rounds = useInspectionRounds(isSettling ? null : openId, needsRounds);
  const lots = useMemo(() => lotRowsOf(detail.data, rounds.data ?? []), [detail.data, rounds.data]);

  const uomOf = (row: InspectionRequest): string => row.uomCode ?? uom.labelOf(row.uomId) ?? t.none;

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: inspectionHistoryKeys.all });
  };

  const loadMore = (): void => {
    if (list.hasNextPage && !list.isFetching && !list.isError) void list.fetchNextPage();
  };

  usePcShortcuts({ F8: refresh });
  usePcRowKeys({
    ids: rows.map((row) => row.inspectionRequestId),
    current: openId,
    onMove: (id, index) => {
      setSelectedId(id);
      if (index >= rows.length - NEAR_END_ROWS) loadMore();
    },
  });

  const columns: PcColumn<InspectionRequest>[] = [
    pcMidColumn('no', stock.columns.no, 52, (_row, index) => index + 1),
    pcMidColumn('inspectedAt', t.detail.inspectedAt, 146, (row) =>
      at(row.lastInspectedAt ?? row.confirmedAt),
    ),
    pcMidColumn('judgment', t.lots.judgment, 90, (row) =>
      judgmentCell(
        requestJudgmentOf(row, finalJudgments),
        row.statusCode === 'COMPLETED' ? t.none : t.judgment.inProgress,
      ),
    ),
    pcTextColumn('itemCode', stock.columns.itemCode, 140, (row) => row.itemCode ?? t.none),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.itemName ?? t.none),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 180,
      render: (row) => <PcItemSpec of={{ itemCode: row.itemCode }} />,
    },
    pcQtyColumn('qty', t.detail.qty, 90, (row) => formatQty(row.pickedQty ?? row.targetQty)),
    pcMidColumn('uom', stock.columns.uom, 60, uomOf),
    pcQtyColumn('lots', t.list.lots, 60, (row) =>
      row.pickedLotCount === undefined ? t.none : formatQty(row.pickedLotCount),
    ),
    pcTextColumn(
      'shipmentRequestNo',
      t.detail.shipmentRequestNo,
      180,
      (row) => row.shipmentRequestNo ?? t.none,
    ),
    pcTextColumn('requestNo', t.detail.requestNo, 180, (row) => row.inspectionRequestNo),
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

        <PcSplit axis="y" name="inspection-history">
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
              storageKey="omf-mes:pop-pc:columns:inspection-history"
              columns={columns}
              rows={rows}
              rowKey={(row) => String(row.inspectionRequestId)}
              isCurrent={(row) => row.inspectionRequestId === openId}
              revealKey={openId}
              isLoading={list.isPending}
              onRowClick={(row) => {
                setSelectedId(row.inspectionRequestId);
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
                <span className="psi-note">{selected.inspectionRequestNo}</span>
              )
            }
          >
            <PcGrid
              key={openId}
              label={t.lots.label}
              storageKey="omf-mes:pop-pc:columns:inspection-history-lots"
              columns={lotColumns(selected === undefined ? t.none : uomOf(selected))}
              rows={lots}
              rowKey={(row) => row.key}
              rowClass={() => 'is-fixed'}
              isLoading={
                openId !== null &&
                !detail.isError &&
                !rounds.isError &&
                (isSettling || detail.isPending || (needsRounds && rounds.isPending))
              }
              empty={
                openId === null ? (
                  t.pc.awaiting
                ) : detail.isError || rounds.isError ? (
                  <PcLoadFailed
                    title={t.detail.loadFailed}
                    retryLabel={t.list.retry}
                    onRetry={() => {
                      if (detail.isError) void detail.refetch();
                      if (rounds.isError) void rounds.refetch();
                    }}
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
