import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState, type ReactNode } from 'react';

import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { listDateTimeText } from '../../patterns/pop-list-order';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuDialog,
  PuEmpty,
  PuIcon,
  PuKv,
  PuNote,
  PuPager,
  PuScreen,
  PuSection,
  PuSeg,
  puCx,
  puToast,
  useClientPage,
  useFitCount,
  useFitTableRows,
  type PuChipTone,
  type PuToastTone,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import { useReissueReasons, useShellSelectsPrinter } from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import { toPrinterView } from '../pop-material-lot-label/types';
import { LOT_PRINTER_STORAGE_KEY, usePrinters } from '../production-result/flow-queries';
import {
  buildRoundSummary,
  type RoundRow,
  type RoundState,
} from '../production-result/round-summary';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  buildResultRows,
  latestResultsOf,
  workerText,
  type EventRow,
  type ResultRow,
} from './history-rows';
import { shortDate, todayPeriod, weekPeriod, type Period, type PeriodKind } from './period';
import { PeriodDialog } from './period-dialog';
import {
  useHistoryEvents,
  useHistoryInputs,
  useHistoryLots,
  useHistoryResults,
  useHistoryReturns,
  useHistoryToolUsages,
  useHistoryWorkOrders,
  useLotIssueSummary,
  type CloseAdjustment,
  type MaterialConsumption,
  type ToolUsage,
  type WorkOrder,
} from './queries';
import { useLotReprint, type ReprintLot, type ReprintResult } from './reprint';
import { ReprintReasonDialog } from './reprint-dialog';
import './uniform.css';
import { localName } from '../../patterns/master-name';

const t = messages.popWorkHistory;

type HistoryTab = 'lots' | 'results' | 'inputs' | 'tools' | 'returns' | 'events';

const LIST_FALLBACK = 6;

/** 재출력할 수 있는 LOT — 실적이 반영된 생산 LOT 만 서버가 발행을 받는다(폐번된 빈 슬롯 · 시작 전 LOT 은 뺀다). */
const canReprint = (row: RoundRow): boolean =>
  (row.state === 'done' || row.state === 'current') && (row.goodQty ?? 0) > 0;

const statusOf = (workOrder: WorkOrder): { text: string; tone: PuChipTone } => {
  if ((workOrder.closedAt ?? null) !== null) return { text: t.status.closed, tone: 'idle' };
  if (workOrder.statusCode === 'COMPLETED') return { text: t.status.completed, tone: 'idle' };
  if (workOrder.statusCode === 'SUSPENDED') return { text: t.status.suspended, tone: 'warn' };

  return { text: t.status.inProgress, tone: 'info' };
};

const equipmentText = (workOrder: WorkOrder): string | null => {
  const name = (
    localName(workOrder.plannedEquipmentName, workOrder.plannedEquipmentNameVi) ?? ''
  ).trim();
  const code = (workOrder.plannedEquipmentCode ?? '').trim();

  if (name === '' && code === '') return null;
  if (code === '') return name;
  if (name === '') return code;

  return `${name} (${code})`;
};

const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

/** LOT 번호는 `|` 뒤에서만 줄을 바꾼다 — 좁은 화면에서 번호가 아무 데서나 꺾이지 않게. */
const LotNoText = ({ lotNo }: { lotNo: string }): ReactNode => {
  const parts = lotNo.split('|');

  return (
    <span className="pwh-lotno" title={lotNo}>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 ? (
            <>
              |<wbr />
            </>
          ) : null}
        </span>
      ))}
    </span>
  );
};

const resultViewOf = (results: readonly ReprintResult[]): { text: string; tone: PuToastTone } => {
  const printed = results.filter((result) => result.outcome === 'printed').length;
  const failed = results.find(
    (result) => result.outcome !== 'printed' && result.outcome !== 'notSent',
  );

  if (failed === undefined) return { text: t.result.printed(printed), tone: 'ok' };

  const reason =
    failed.outcome === 'issueForbidden'
      ? t.result.forbidden
      : failed.outcome === 'printFailed'
        ? t.result.printFailed(failed.message ?? '')
        : t.result.issueFailed(failed.message ?? '');

  return printed === 0
    ? { text: reason, tone: 'bad' }
    : { text: `${t.result.partial(printed, results.length - printed)} ${reason}`, tone: 'bad' };
};

/**
 * P-02-17 작업 이력 — 마감된 작업지시를 다시 찾아 LOT 라벨을 재출력하고 실적 · 자재 투입 · 작업 기록을 본다
 * (사용자 결정 2026-12-09, 시안 안 A).
 *
 * ```
 * ┌ [오늘 | 최근 7일 | 기간 선택] ┐ ┌ 품목명                                   [마감] ┐
 * │ 검색: 작업지시 번호, LOT 번호  │ │ 품목 코드 · 작업지시 · 공정 · 설비 · 수량 · 마감   │
 * │ 작업지시 카드 …               │ │ [LOT 라벨 | 실적 | 자재 투입 | 작업 기록]  선택 n/m │
 * │                  총 N건 ‹ 1/2 ›│ │ 표                                    총 N건 ‹ › │
 * ├───────────────────────────────┴─┴────────────────────────────── [라벨 재출력] ┤
 * ```
 *
 * ⭐ 조회만 한다 — 실적 · 투입을 고치는 길은 두지 않는다. 쓰기는 라벨 재출력 하나다.
 */
export const PopWorkHistoryScreen = () => {
  const { workerNo } = usePopIdentity();
  const uom = useUomLookup();
  const reprint = useLotReprint(workerNo);

  const [periodKind, setPeriodKind] = useState<PeriodKind>('week');
  const [customPeriod, setCustomPeriod] = useState<Period | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState<HistoryTab>('lots');
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);

  const period =
    periodKind === 'custom' && customPeriod !== null
      ? customPeriod
      : periodKind === 'today'
        ? todayPeriod()
        : weekPeriod();
  const q = search.trim();

  const listFitRef = useRef<HTMLDivElement>(null);
  const fitCount = useFitCount(listFitRef, { fallback: 0 });
  const listSize = fitCount > 0 ? fitCount : LIST_FALLBACK;
  const list = useHistoryWorkOrders(period, q, page, listSize);

  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / listSize));
  const selected = rows.find((row) => row.workOrderId === selectedId) ?? null;
  const workOrderId = selected?.workOrderId ?? null;

  const lots = useHistoryLots(workOrderId);
  const results = useHistoryResults(workOrderId);
  const inputs = useHistoryInputs(workOrderId, tab === 'inputs');
  const closedNote =
    selected?.progress === undefined
      ? null
      : t.events.closedNote(
          formatBaseQty(selected.progress.goodQty, uom.labelOf(selected.uomId)),
          formatBaseQty(selected.progress.defectQty ?? 0, uom.labelOf(selected.uomId)),
        );
  const events = useHistoryEvents(workOrderId, closedNote, tab === 'events');
  const tools = useHistoryToolUsages(workOrderId, tab === 'tools');
  const returns = useHistoryReturns(workOrderId, tab === 'returns');

  const summary = useMemo(
    () =>
      buildRoundSummary(
        lots.data?.items ?? [],
        results.data === undefined || results.data.truncated
          ? null
          : latestResultsOf(results.data.items),
        null,
      ),
    [lots.data, results.data],
  );
  const lotRows = summary.rows;
  const issueSummary = useLotIssueSummary(lotRows.map((row) => row.lotId));
  const resultRows = useMemo(() => buildResultRows(results.data?.items ?? []), [results.data]);

  const reprintable = lotRows.filter(canReprint);
  const chosen = reprintable.filter((row) => picked.has(row.lotId));
  const isBusy = reprint.isRunning;
  const reasons = useReissueReasons(isReasonOpen);

  /* 프린터 — 생산 작업 화면과 같은 차례로 고른다(위 줄에서 고른 것 → 기억한 것 → 기본). */
  const printers = usePrinters('PRODUCTION_LOT_LABEL');
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(() => storedPrinterName(LOT_PRINTER_STORAGE_KEY));
  const printerViews = useMemo(
    () => (printers.data === undefined ? undefined : printers.data.map(toPrinterView)),
    [printers.data],
  );
  const headPrinter = choosePrinter(
    printerViews ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;

  const choose = (workOrder: WorkOrder): void => {
    if (workOrder.workOrderId === selectedId) return;
    setSelectedId(workOrder.workOrderId);
    setPicked(new Set());
    setTab('lots');
  };

  const resetList = (): void => {
    setPage(1);
    setSelectedId(null);
    setPicked(new Set());
  };

  const choosePeriod = (next: PeriodKind): void => {
    if (next === 'custom') {
      setPeriodOpen(true);
      return;
    }
    if (next === periodKind) return;
    setPeriodKind(next);
    resetList();
  };

  const toggleLot = (lotId: number): void => {
    setPicked((previous) => {
      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);

      return next;
    });
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    if (selected === null) return;

    const targets: ReprintLot[] = chosen.map((row) => ({
      lotId: row.lotId,
      lotNo: row.lotNo,
      itemCode: selected.itemCode,
      uomCodeOf: uom.labelOf,
      isReissue: (issueSummary.data?.get(row.lotId)?.issueCount ?? 0) > 0,
    }));
    const done = await reprint.run(targets, {
      reissueReasonCode: reasonCode,
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
    });

    if (done.length === 0) return;
    setPicked(new Set());

    const view = resultViewOf(done);

    puToast(view.text, view.tone);
  };

  /* 동작 줄은 늘 둔다 — 탭을 바꿀 때마다 줄이 생겼다 없어지면 목록 높이가 흔들린다. 재출력은 「LOT 라벨」 탭에서만 켜진다. */
  const actionBar = (
    <PuActionBar label={t.bar.label}>
      <PuButton
        variant="primary"
        icon="print"
        disabled={tab !== 'lots' || chosen.length === 0 || workerNo === null || isBusy}
        onClick={() => {
          setReasonOpen(true);
        }}
      >
        {t.bar.reprint}
      </PuButton>
    </PuActionBar>
  );

  return (
    <main className="pop-shell pop-ui pwh-root" aria-label={t.title}>
      <h1 className="pwh-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printerViews}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name, LOT_PRINTER_STORAGE_KEY);
          }}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen actionBar={actionBar}>
        <PuCols variant="list">
          <PuSection
            className="pwh-list"
            bodyClassName="pwh-list-body"
            label={t.list.label}
            head={
              <PuSeg<PeriodKind>
                label={t.period.label}
                value={periodKind}
                onChange={choosePeriod}
                options={[
                  { value: 'today', label: t.period.today, disabled: isBusy },
                  { value: 'week', label: t.period.week, disabled: isBusy },
                  {
                    value: 'custom',
                    disabled: isBusy,
                    label:
                      periodKind === 'custom' && customPeriod !== null
                        ? t.period.range(shortDate(customPeriod.from), shortDate(customPeriod.to))
                        : t.period.custom,
                  },
                ]}
              />
            }
          >
            <PuSearchBox
              className="pwh-search"
              label={t.search.label}
              value={search}
              disabled={isBusy}
              onChange={(value) => {
                setSearch(value);
                resetList();
              }}
            />

            <div className="pwh-list-area">
              {list.isError ? (
                <PuNote
                  tone="bad"
                  action={
                    <PuButton
                      size="sm"
                      onClick={() => {
                        void list.refetch();
                      }}
                    >
                      {t.list.retry}
                    </PuButton>
                  }
                >
                  {t.list.loadFailed}
                </PuNote>
              ) : rows.length === 0 && !list.isPending ? (
                <PuEmpty
                  icon="list"
                  title={q === '' ? t.list.empty : t.list.emptySearch}
                  {...(q === '' ? {} : { hint: t.list.emptySearchHint })}
                />
              ) : null}

              {/* 한 쪽 건수를 재는 칸 — 늘 그려 두고 줄이 없을 때만 감춘다(빈 안내의 높이를 줄 높이로 재지 않게). */}
              <div
                ref={listFitRef}
                className="pu-list pu-fit pwh-list-rows"
                role="list"
                aria-label={t.list.label}
                style={rows.length > 0 ? undefined : { display: 'none' }}
              >
                {rows.map((row) => (
                  <WorkOrderCard
                    key={row.workOrderId}
                    workOrder={row}
                    uomCode={uom.labelOf(row.uomId)}
                    isSelected={row.workOrderId === selectedId}
                    isLocked={isBusy}
                    onSelect={() => {
                      choose(row);
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="pwh-foot">
              <PuPager
                label={t.list.label}
                total={total}
                page={page}
                pages={pages}
                onPage={setPage}
              />
            </div>
          </PuSection>

          {selected === null ? (
            <PuSection className="pwh-side">
              <PuEmpty icon="list" title={t.detail.awaiting} />
            </PuSection>
          ) : (
            <PuSection
              className="pwh-side"
              bodyClassName="pwh-body"
              title={selected.itemName ?? selected.itemCode ?? selected.workOrderNo}
              meta={<PuChip tone={statusOf(selected).tone}>{statusOf(selected).text}</PuChip>}
            >
              <WorkOrderSummary workOrder={selected} uomCode={uom.labelOf(selected.uomId)} />

              <div className="pwh-tabs">
                <PuSeg<HistoryTab>
                  label={t.tabs.label}
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: 'lots', label: t.tabs.lots, disabled: isBusy },
                    { value: 'results', label: t.tabs.results, disabled: isBusy },
                    { value: 'inputs', label: t.tabs.inputs, disabled: isBusy },
                    { value: 'tools', label: t.tabs.tools, disabled: isBusy },
                    { value: 'returns', label: t.tabs.returns, disabled: isBusy },
                    { value: 'events', label: t.tabs.events, disabled: isBusy },
                  ]}
                />
                {tab === 'lots' && reprintable.length > 0 ? (
                  <div className="pwh-picked">
                    {t.lots.selected} <b>{chosen.length}</b> / {reprintable.length}
                  </div>
                ) : null}
              </div>

              {reprint.progress === null ? null : (
                <PuNote live>
                  {t.bar.running(reprint.progress.done + 1, reprint.progress.total)}
                </PuNote>
              )}

              {tab === 'lots' ? (
                <LotTable
                  key={`lots-${String(selected.workOrderId)}`}
                  rows={lotRows}
                  isPending={lots.isPending}
                  isError={lots.isError}
                  issueOf={(lotId) => issueSummary.data?.get(lotId) ?? null}
                  picked={picked}
                  isLocked={isBusy}
                  onToggle={toggleLot}
                  onToggleAll={(on) => {
                    setPicked(on ? new Set(reprintable.map((row) => row.lotId)) : new Set());
                  }}
                />
              ) : tab === 'results' ? (
                <ResultTable
                  key={`results-${String(selected.workOrderId)}`}
                  rows={resultRows}
                  isPending={results.isPending}
                  isError={results.isError}
                />
              ) : tab === 'inputs' ? (
                <InputTable
                  key={`inputs-${String(selected.workOrderId)}`}
                  rows={inputs.data?.items ?? []}
                  isPending={inputs.isPending}
                  isError={inputs.isError}
                />
              ) : tab === 'tools' ? (
                <ToolTable
                  key={`tools-${String(selected.workOrderId)}`}
                  rows={tools.data?.items ?? []}
                  isPending={tools.isPending}
                  isError={tools.isError}
                />
              ) : tab === 'returns' ? (
                <ReturnTable
                  key={`returns-${String(selected.workOrderId)}`}
                  rows={returns.data ?? []}
                  isPending={returns.isPending}
                  isError={returns.isError}
                />
              ) : (
                <EventTable
                  key={`events-${String(selected.workOrderId)}`}
                  rows={events.data ?? []}
                  isPending={events.isPending}
                  isError={events.isError}
                />
              )}
            </PuSection>
          )}
        </PuCols>
      </PuScreen>

      {isPeriodOpen ? (
        <PeriodDialog
          initial={customPeriod ?? period}
          onCancel={() => {
            setPeriodOpen(false);
          }}
          onConfirm={(next) => {
            setPeriodOpen(false);
            setCustomPeriod(next);
            setPeriodKind('custom');
            resetList();
          }}
        />
      ) : null}

      {isReasonOpen ? (
        <ReprintReasonDialog
          reasons={reasons}
          target={t.reasons.targetValue(chosen.length)}
          printerName={headPrinter?.printerName ?? null}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startReprint(code);
          }}
        />
      ) : null}
    </main>
  );
};

const WorkOrderCard = ({
  workOrder,
  uomCode,
  isSelected,
  isLocked,
  onSelect,
}: {
  workOrder: WorkOrder;
  uomCode: string | null;
  isSelected: boolean;
  isLocked: boolean;
  onSelect: () => void;
}) => {
  const status = statusOf(workOrder);
  const equipment = equipmentText(workOrder);
  const isClosed = (workOrder.closedAt ?? null) !== null;
  const good = workOrder.progress?.goodQty;

  return (
    <div role="listitem" className="pwh-cell">
      <button
        type="button"
        className={puCx('pu-item pwh-item', isSelected && 'is-selected')}
        aria-pressed={isSelected}
        disabled={isLocked}
        onClick={onSelect}
      >
        <span className="pu-item-top">
          <span className="no">{workOrder.workOrderNo}</span>
          <span className="chips">
            <PuChip tone={status.tone}>{status.text}</PuChip>
          </span>
        </span>
        <span className="pu-item-sub pwh-item-sub">
          <span className="pwh-line">
            <span>{t.list.item}</span> <b>{workOrder.itemCode ?? t.none}</b>
            {equipment === null ? null : (
              <>
                <span>{t.list.equipment}</span> <b title={equipment}>{equipment}</b>
              </>
            )}
          </span>
          <span className="pwh-line">
            <span>{isClosed ? t.list.closedAt : t.list.startedAt}</span>{' '}
            <b>{at(isClosed ? workOrder.closedAt : workOrder.plannedStartAt)}</b>
            <span>{t.list.goodQty}</span>{' '}
            <b>
              {formatBaseQty(good ?? 0, null)} / {formatBaseQty(workOrder.orderQty, uomCode)}
            </b>
          </span>
        </span>
      </button>
    </div>
  );
};

const WorkOrderSummary = ({
  workOrder,
  uomCode,
}: {
  workOrder: WorkOrder;
  uomCode: string | null;
}) => {
  const closedBy = workerText(workOrder.closedWorkerName, workOrder.closedWorkerNo);
  const good = workOrder.progress?.goodQty;
  const defect = workOrder.progress?.defectQty;
  const isClosed = (workOrder.closedAt ?? null) !== null;

  /* 1024 단말에서는 공정 · 설비 · 계획 수량 칸을 접고(`pwh-wide`), 계획 수량은 양품 수량 뒤에 붙인다(`pwh-narrow`). */
  return (
    <dl className="pu-kv pwh-summary">
      <dt>{t.detail.itemCode}</dt>
      <dd className="pu-mono">{workOrder.itemCode ?? t.none}</dd>
      <dt>{t.detail.workOrder}</dt>
      <dd className="pu-mono">{workOrder.workOrderNo}</dd>
      <dt className="pwh-wide">{t.detail.process}</dt>
      <dd className="pwh-wide">
        {(localName(workOrder.processName, workOrder.processNameVi) ?? '').trim() || t.none}
      </dd>
      <dt className="pwh-wide">{t.detail.equipment}</dt>
      <dd className="pwh-wide">{equipmentText(workOrder) ?? t.none}</dd>
      <dt className="pwh-wide">{t.detail.orderQty}</dt>
      <dd className="pwh-wide">{formatBaseQty(workOrder.orderQty, uomCode)}</dd>
      <dt>{t.detail.goodQty}</dt>
      <dd>
        {good === undefined ? (
          t.none
        ) : (
          <>
            {formatQty(good)}
            <span className="pwh-narrow"> / {formatQty(workOrder.orderQty)}</span>
            {uomCode === null ? '' : ` ${uomCode}`}
          </>
        )}
      </dd>
      <dt>{t.detail.defectQty}</dt>
      <dd>{defect === undefined ? t.none : formatBaseQty(defect, uomCode)}</dd>
      {isClosed ? (
        <>
          <dt>{t.detail.closed}</dt>
          <dd className="pwh-span">
            {closedBy === null ? at(workOrder.closedAt) : `${at(workOrder.closedAt)} ${closedBy}`}
          </dd>
        </>
      ) : null}
    </dl>
  );
};

/** 탭 표의 틀 — 남는 높이에 드는 줄만 한 쪽으로 보이고 아래에 쪽 넘김을 둔다. */
const useTablePage = <T,>(rows: readonly T[], resetKey: string) => {
  const fitRef = useRef<HTMLDivElement>(null);
  const size = useFitTableRows(fitRef, { fallback: 6, resetKey });
  const page = useClientPage(rows, size);

  return { fitRef, page };
};

const TableState = ({
  isPending,
  isError,
  isEmpty,
  empty,
}: {
  isPending: boolean;
  isError: boolean;
  isEmpty: boolean;
  empty: string;
}): ReactNode => {
  if (isError) return <PuEmpty icon="bad" title={t.detail.loadFailed} />;
  if (isPending || !isEmpty) return null;

  return <PuEmpty icon="list" title={empty} />;
};

const stateText: Record<RoundState, string> = {
  done: t.lots.stateDone,
  current: t.lots.stateCurrent,
  waiting: t.lots.stateWaiting,
  voided: t.lots.stateVoided,
};

const qty = (value: number | null): string => (value === null ? t.none : formatQty(value));

const LotTable = ({
  rows,
  isPending,
  isError,
  issueOf,
  picked,
  isLocked,
  onToggle,
  onToggleAll,
}: {
  rows: readonly RoundRow[];
  isPending: boolean;
  isError: boolean;
  issueOf: (lotId: number) => { issueCount: number; lastIssuedAt?: string | null } | null;
  picked: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
  onToggleAll: (on: boolean) => void;
}) => {
  const { fitRef, page } = useTablePage(rows, 'lots');
  const pickable = rows.filter(canReprint);
  const allOn = pickable.length > 0 && pickable.every((row) => picked.has(row.lotId));

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        <TableState
          isPending={isPending}
          isError={isError}
          isEmpty={rows.length === 0}
          empty={t.lots.empty}
        />
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.lots.label}>
        <div className="pu-table-wrap">
          <table className="pu-table pwh-lots">
            <thead>
              <tr>
                <th className="fit mid">
                  <button
                    type="button"
                    role="checkbox"
                    className="pwh-box"
                    aria-checked={allOn}
                    aria-label={t.lots.selectAll}
                    disabled={isLocked || pickable.length === 0}
                    onClick={() => {
                      onToggleAll(!allOn);
                    }}
                  >
                    {allOn ? <PuIcon name="check" /> : null}
                  </button>
                </th>
                <th className="fit mid">{t.lots.no}</th>
                <th className="mid">{t.lots.lotNo}</th>
                <th className="fit mid pwh-wide">{t.lots.plannedQty}</th>
                <th className="fit mid">{t.lots.goodQty}</th>
                <th className="fit mid">{t.lots.defectQty}</th>
                <th className="fit mid">{t.lots.issueCount}</th>
                <th className="fit mid">{t.lots.lastIssuedAt}</th>
                <th className="fit mid pwh-wide">{t.lots.state}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => {
                const isPickable = canReprint(row);
                const isChecked = picked.has(row.lotId);
                const issue = issueOf(row.lotId);

                return (
                  <tr
                    key={row.lotId}
                    className={puCx(
                      isPickable && 'is-pick',
                      isChecked && 'is-selected',
                      row.state === 'voided' && 'is-dim',
                    )}
                    onClick={
                      isLocked || !isPickable
                        ? undefined
                        : () => {
                            onToggle(row.lotId);
                          }
                    }
                  >
                    <td className="fit mid">
                      {isPickable ? (
                        <button
                          type="button"
                          role="checkbox"
                          className="pwh-box"
                          aria-checked={isChecked}
                          aria-label={t.lots.select(row.lotNo)}
                          disabled={isLocked}
                          onClick={(event) => {
                            event.stopPropagation();
                            onToggle(row.lotId);
                          }}
                        >
                          {isChecked ? <PuIcon name="check" /> : null}
                        </button>
                      ) : null}
                    </td>
                    <td className="fit mid">{row.round}</td>
                    <td className="pwh-lotcol">
                      <LotNoText lotNo={row.lotNo} />
                    </td>
                    <td className="fit num pwh-wide">{formatQty(row.plannedQty)}</td>
                    <td className="fit num">{qty(row.goodQty)}</td>
                    <td className="fit num">{qty(row.defectQty)}</td>
                    <td className="fit mid">
                      {issue === null ? t.none : t.lots.issueCountValue(issue.issueCount)}
                    </td>
                    <td className="fit mid">{at(issue?.lastIssuedAt)}</td>
                    <td className="fit mid pwh-wide">
                      <PuChip tone={row.state === 'current' ? 'info' : 'idle'}>
                        {stateText[row.state]}
                      </PuChip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.lots.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};

const ResultTable = ({
  rows,
  isPending,
  isError,
}: {
  rows: readonly ResultRow[];
  isPending: boolean;
  isError: boolean;
}) => {
  const { fitRef, page } = useTablePage(rows, 'results');

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        <TableState
          isPending={isPending}
          isError={isError}
          isEmpty={rows.length === 0}
          empty={t.results.empty}
        />
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.results.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">{t.results.no}</th>
                <th className="fit mid">{t.results.occurredAt}</th>
                <th className="mid">{t.results.lotNo}</th>
                <th className="fit mid">{t.results.goodQty}</th>
                <th className="fit mid">{t.results.defectQty}</th>
                <th className="mid pwh-wide">{t.results.defects}</th>
                <th className="mid">{t.results.worker}</th>
                <th className="fit mid">{t.results.kind}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => {
                const defects = row.defects
                  .map((defect) => `${defect.label} ${formatQty(defect.qty)}`)
                  .join(', ');
                const workers = row.workers.join(', ');

                return (
                  <tr
                    key={row.productionResultId}
                    className={row.kind === 'corrected' ? 'is-dim' : undefined}
                  >
                    <td className="fit mid">{row.no}</td>
                    <td className="fit mid">{at(row.occurredAt)}</td>
                    <td className="pwh-lotcol">
                      {row.lotNos.length === 0 ? (
                        t.none
                      ) : (
                        <LotNoText lotNo={row.lotNos.join(', ')} />
                      )}
                    </td>
                    <td className="fit num">{formatQty(row.goodQty)}</td>
                    <td className="fit num">{formatQty(row.defectQty)}</td>
                    <td className="pwh-wide" title={defects}>
                      {defects}
                    </td>
                    <td title={workers}>{workers === '' ? t.none : workers}</td>
                    <td className="fit mid">
                      {row.kind === 'corrected' ? (
                        <PuChip>{t.results.corrected}</PuChip>
                      ) : row.kind === 'correction' ? (
                        <PuChip tone="info">{t.results.correction}</PuChip>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.results.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};

const InputTable = ({
  rows,
  isPending,
  isError,
}: {
  rows: readonly MaterialConsumption[];
  isPending: boolean;
  isError: boolean;
}) => {
  const sorted = useMemo(
    () =>
      [...rows]
        .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
        .map((row, index) => ({ ...row, no: index + 1 })),
    [rows],
  );
  const { fitRef, page } = useTablePage(sorted, 'inputs');

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        <TableState
          isPending={isPending}
          isError={isError}
          isEmpty={rows.length === 0}
          empty={t.inputs.empty}
        />
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.inputs.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">{t.inputs.no}</th>
                <th className="fit mid">{t.inputs.occurredAt}</th>
                <th className="fit mid">{t.inputs.itemCode}</th>
                <th className="mid pwh-wide">{t.inputs.itemName}</th>
                <th className="mid">{t.inputs.lotNo}</th>
                <th className="fit mid">{t.inputs.qty}</th>
                <th className="mid">{t.inputs.worker}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => {
                const worker = workerText(row.workerName, row.workerNo) ?? t.none;
                const isCancelled = row.statusCode === 'CANCELLED';

                return (
                  <tr
                    key={row.materialConsumptionId}
                    className={isCancelled ? 'is-dim' : undefined}
                  >
                    <td className="fit mid">{row.no}</td>
                    <td className="fit mid">{at(row.occurredAt)}</td>
                    <td className="fit">
                      <span className="pu-mono">{row.itemCode ?? t.none}</span>
                    </td>
                    <td className="pwh-wide" title={row.itemName ?? ''}>
                      <b>{row.itemName ?? t.none}</b>
                    </td>
                    <td className="pwh-lotcol">
                      {row.lotNo === undefined ? t.none : <LotNoText lotNo={row.lotNo} />}
                    </td>
                    <td className="fit num">{formatBaseQty(row.inputQty, row.uomCode ?? null)}</td>
                    <td title={worker}>{worker}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.inputs.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};

const EVENT_NAMES: Record<string, string> = t.events.types;

const eventNameOf = (typeCode: string): string => EVENT_NAMES[typeCode] ?? typeCode;

/** 시작 · 재개는 진행(파랑), 중단 · 강제 종료 · 통제 우회는 주의(노랑), 종료 · 마감은 회색. */
const eventToneOf = (typeCode: string): PuChipTone =>
  typeCode === 'START' || typeCode === 'RESUME'
    ? 'info'
    : typeCode === 'STOP' || typeCode === 'FORCE_END' || typeCode === 'CONTROL_OVERRIDE'
      ? 'warn'
      : 'idle';

const ToolTable = ({
  rows,
  isPending,
  isError,
}: {
  rows: readonly ToolUsage[];
  isPending: boolean;
  isError: boolean;
}) => {
  const sorted = useMemo(
    () =>
      [...rows]
        .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
        .map((row, index) => ({ ...row, no: index + 1 })),
    [rows],
  );
  const { fitRef, page } = useTablePage(sorted, 'tools');

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        <TableState
          isPending={isPending}
          isError={isError}
          isEmpty={rows.length === 0}
          empty={t.tools.empty}
        />
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.tools.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">{t.tools.no}</th>
                <th className="fit mid">{t.tools.occurredAt}</th>
                <th className="mid">{t.tools.moldCode}</th>
                <th className="fit mid">{t.tools.shotCount}</th>
                <th className="mid">{t.tools.worker}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => {
                const worker =
                  workerText(row.recordedByWorkerName, row.recordedByWorkerNo) ?? t.none;

                return (
                  <tr key={row.toolUsageId}>
                    <td className="fit mid">{row.no}</td>
                    <td className="fit mid">{at(row.occurredAt)}</td>
                    <td>
                      <span className="pu-mono">{row.moldCode ?? t.none}</span>
                    </td>
                    <td className="fit num">{formatQty(row.shotCount)}</td>
                    <td title={worker}>{worker}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.tools.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};

const ReturnTable = ({
  rows,
  isPending,
  isError,
}: {
  rows: readonly CloseAdjustment[];
  isPending: boolean;
  isError: boolean;
}) => {
  const sorted = useMemo(
    () =>
      [...rows]
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .map((row, index) => ({ ...row, no: index + 1 })),
    [rows],
  );
  const { fitRef, page } = useTablePage(sorted, 'returns');

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        <TableState
          isPending={isPending}
          isError={isError}
          isEmpty={rows.length === 0}
          empty={t.returns.empty}
        />
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.returns.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">{t.returns.no}</th>
                <th className="fit mid">{t.returns.createdAt}</th>
                <th className="fit mid">{t.returns.itemCode}</th>
                <th className="mid pwh-wide">{t.returns.itemName}</th>
                <th className="mid">{t.returns.lotNo}</th>
                <th className="fit mid">{t.returns.qty}</th>
                <th className="mid">{t.returns.worker}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => {
                const worker = row.workerName ?? row.createdByName ?? t.none;

                return (
                  <tr
                    key={row.adjustmentId}
                    className={row.cancelledAt === undefined ? undefined : 'is-dim'}
                  >
                    <td className="fit mid">{row.no}</td>
                    <td className="fit mid">{at(row.createdAt)}</td>
                    <td className="fit">
                      <span className="pu-mono">{row.itemCode}</span>
                    </td>
                    <td className="pwh-wide" title={row.itemName}>
                      <b>{row.itemName}</b>
                    </td>
                    <td className="pwh-lotcol">
                      <LotNoText lotNo={row.lotNo} />
                    </td>
                    <td className="fit num">
                      {row.qty === undefined ? t.none : formatBaseQty(row.qty, row.uomCode ?? null)}
                    </td>
                    <td title={worker}>{worker}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.returns.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};

const EventTable = ({
  rows,
  isPending,
  isError,
}: {
  rows: readonly EventRow[];
  isPending: boolean;
  isError: boolean;
}) => {
  const { fitRef, page } = useTablePage(rows, 'events');

  if (isError || isPending || rows.length === 0) {
    return (
      <div className="pwh-table">
        <TableState
          isPending={isPending}
          isError={isError}
          isEmpty={rows.length === 0}
          empty={t.events.empty}
        />
      </div>
    );
  }

  return (
    <>
      <div ref={fitRef} className="pwh-table" role="group" aria-label={t.events.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">{t.events.no}</th>
                <th className="fit mid">{t.events.at}</th>
                <th className="fit mid">{t.events.kind}</th>
                <th className="mid">{t.events.note}</th>
                <th className="fit mid">{t.events.worker}</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => (
                <tr key={row.key}>
                  <td className="fit mid">{row.no}</td>
                  <td className="fit mid">{at(row.at)}</td>
                  <td className="fit mid">
                    <PuChip tone={eventToneOf(row.typeCode)}>{eventNameOf(row.typeCode)}</PuChip>
                  </td>
                  <td className="pwh-notecol" title={row.note ?? ''}>
                    {row.note ?? ''}
                  </td>
                  <td className="fit">{row.worker ?? t.none}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pwh-foot">
        <PuPager
          label={t.events.label}
          total={page.total}
          page={page.page}
          pages={page.pages}
          onPage={page.setPage}
        />
      </div>
    </>
  );
};
