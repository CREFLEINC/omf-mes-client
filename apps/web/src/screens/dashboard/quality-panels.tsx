import { Chip, Icon, Skeleton, Table, type ChipStatus, type Column } from '@crefle/web-ui';
import type {
  DashboardLotRecordCount,
  DashboardOpenNonconformance,
  DashboardRepeatedItem,
  DashboardJudgmentCode,
  DashboardLotCounts,
  DashboardQuality,
  DashboardQualityLotStatus,
  DashboardQualityTypeBlock,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Link, useNavigate } from 'react-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import {
  blockOf,
  lotTotal,
  shortDate,
  sumLots,
  toRecentLotRows,
  type QualityKind,
  type RecentLotRow,
} from './quality';
import { DefectTypesPanel } from './defect-types-panel';
import { compareEquipmentCode } from './equipment';
import { formatElapsed, pointerFocusProps, usePointerInput } from './equipment-panel';
import { formatFigure, toNiceAxis } from './types';
import { usePeriodTags } from './period';
import { QualityLotsDialog, RepeatedItemsDialog } from './quality-lots-dialog';
import { useFillHeight } from './use-fill-height';
import {
  CHART_H,
  DeltaMark,
  EmptyLine,
  KpiTile,
  MiniLotBar,
  MultiLineChart,
  NoRecords,
  Panel,
  ParetoChart,
  RankBars,
  StatusList,
  type LineSeries,
} from './viz';

const t = messages.dashboard.quality;

export const formatRate = (rate: number | null): string =>
  rate === null ? t.rateNone : t.percent(formatFigure(rate));

export const rateDelta = (
  month: number | null,
  prev: number | null,
  flatText: string = t.deltaFlat,
  unit: 'p' | '%p' = 'p',
): { direction: 'up' | 'down' | 'flat'; text: string } | null => {
  if (month === null || prev === null) return null;
  const diff = Math.round((month - prev) * 10) / 10;

  return diff > 0
    ? { direction: 'up', text: (unit === '%p' ? t.deltaUpPp : t.deltaUp)(formatFigure(diff)) }
    : diff < 0
      ? {
          direction: 'down',
          text: (unit === '%p' ? t.deltaDownPp : t.deltaDown)(formatFigure(-diff)),
        }
      : { direction: 'flat', text: flatText };
};

const JUDGMENT_TONE: Record<DashboardJudgmentCode, ChipStatus> = {
  ACCEPTED: 'success',
  REJECTED: 'error',
  HELD: 'warning',
};

const Row = ({
  kind,
  children,
}: {
  kind: 'row2' | 'row2-single' | 'row3' | 'split';
  children: ReactNode;
}) => (
  <div className={kind === 'row2' ? 'dash-row2 dash-row2-quality' : `dash-${kind}`}>{children}</div>
);

const OverviewPassRateTile = ({
  label,
  block,
}: {
  label: string;
  block: DashboardQualityTypeBlock;
}) => {
  const tags = usePeriodTags();
  const delta = rateDelta(block.monthPassRate, block.prevMonthPassRate, tags.flat, '%p');

  return (
    <KpiTile
      label={label}
      tag={tags.month}
      value={block.monthPassRate === null ? t.rateNone : formatFigure(block.monthPassRate)}
      unit={block.monthPassRate === null ? undefined : '%'}
    >
      <span className="dash-kpi-compare">
        {block.prevMonthPassRate === null ? (
          tags.prevMissing
        ) : (
          <>
            {tags.prev(formatRate(block.prevMonthPassRate))}
            {delta !== null && (
              <>
                {' · '}
                <DeltaMark direction={delta.direction}>{delta.text}</DeltaMark>
              </>
            )}
          </>
        )}
      </span>
    </KpiTile>
  );
};

const OverviewLotTile = ({
  label,
  tag,
  counts,
  unit = t.lotUnit,
}: {
  label: string;
  tag?: string;
  counts: DashboardLotCounts;
  unit?: string;
}) => (
  <KpiTile label={label} tag={tag} value={formatFigure(lotTotal(counts))} unit={unit}>
    <span className="dash-lot-legend">
      {(['accepted', 'rejected', 'held'] as const).map((key) => (
        <span key={key} className="dash-lot-legend-item">
          <span className={`dash-lot-key dash-lot-key-${key}`} aria-hidden="true" />
          {t.lotLegend[key]}
          <strong>{formatFigure(counts[key])}</strong>
        </span>
      ))}
    </span>
    <MiniLotBar counts={counts} order="legend" />
  </KpiTile>
);

const tipDates = (quality: DashboardQuality, kinds: readonly QualityKind[]): string[] =>
  kinds[0] === undefined
    ? []
    : blockOf(quality, kinds[0]).dailyPassRates.map((entry) => entry.date);

const dailySeries = (quality: DashboardQuality, kinds: readonly QualityKind[]): LineSeries[] =>
  kinds.map((kind, index) => ({
    name: kind,
    tone: kinds.length === 1 ? 1 : ((index + 1) as 1 | 2 | 3),
    points: blockOf(quality, kind).dailyPassRates.map((entry) => ({
      label: shortDate(entry.date),
      value: entry.passRate,
    })),
  }));

export const FIT_CHART_MAX_H = 480;

const QUALITY_FILL_MIN_WIDTH = 861;

const FitSlackContext = createContext<(slack: number) => void>(() => undefined);

const QualityTabFrame = ({
  children,
  fill: fillScreen = true,
  className,
}: {
  children: ReactNode;
  fill?: boolean;
  className?: string;
}) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(false);
  const [reduction, setReduction] = useState(0);
  const fill = useFillHeight(element);
  const reportSlack = useCallback((slack: number) => {
    if (Math.abs(slack) < 1) return;
    setReduction((current) => Math.max(0, Math.round(current + slack)));
  }, []);

  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      setWide(element.clientWidth >= QUALITY_FILL_MIN_WIDTH);
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [element]);

  const style =
    fill === null || !wide || !fillScreen
      ? undefined
      : ({ '--dash-fill': `${String(Math.max(0, fill - reduction))}px` } as CSSProperties);

  return (
    <FitSlackContext.Provider value={reportSlack}>
      <div
        ref={setElement}
        className={
          className === undefined
            ? 'dash-tab dash-tab-quality'
            : `dash-tab dash-tab-quality ${className}`
        }
        style={style}
      >
        {children}
      </div>
    </FitSlackContext.Provider>
  );
};

const FitChart = ({ children }: { children: (height: number) => ReactNode }) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(CHART_H);
  const [legend, setLegend] = useState(0);
  const reportSlack = useContext(FitSlackContext);

  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;
    const measure = (): void => {
      const legendEl = element.querySelector<HTMLElement>('.dash-legend-inline');
      const legendHeight =
        legendEl === null
          ? 0
          : legendEl.offsetHeight +
            (Number.parseFloat(getComputedStyle(legendEl).marginBottom) || 0);
      setLegend(legendHeight);
      reportSlack(element.clientHeight - legendHeight - FIT_CHART_MAX_H);
      setHeight(
        Math.min(
          FIT_CHART_MAX_H,
          Math.max(CHART_H, Math.floor(element.clientHeight - legendHeight)),
        ),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();

    return () => {
      observer.disconnect();
    };
  }, [element, reportSlack]);

  return (
    <div ref={setElement} className="dash-chart-fit" style={{ minHeight: CHART_H + legend }}>
      {children(height)}
    </div>
  );
};

const DailyPanel = ({
  quality,
  kinds,
  title,
  tooltip = false,
  niceTicks = false,
  gapMarks = false,
  gapDetail = false,
  gapBridge = true,
  sub = t.dailySub,
}: {
  quality: DashboardQuality;
  kinds: readonly QualityKind[];
  title: string;
  gapBridge?: boolean;
  sub?: string;
  gapMarks?: boolean;
  gapDetail?: boolean;
  tooltip?: boolean;
  niceTicks?: boolean;
}) => {
  const tags = usePeriodTags();
  const series = dailySeries(quality, kinds);
  const hasPoints = series.some((entry) => entry.points.some((point) => point.value !== null));

  return (
    <Panel
      title={title}
      sub={sub}
      tag={tags.recent}
      className={hasPoints ? 'dash-span-wide dash-panel-fit' : 'dash-span-wide'}
    >
      {hasPoints ? (
        <FitChart>
          {(height) => (
            <MultiLineChart
              series={series}
              caption={title}
              height={height}
              tooltip={tooltip}
              tipLabels={tooltip ? tipDates(quality, kinds) : undefined}
              niceTicks={niceTicks}
              gapMarks={gapMarks}
              gapDetail={gapDetail}
              gapBridge={gapBridge}
            />
          )}
        </FitChart>
      ) : (
        <MultiLineChart series={series} caption={title} />
      )}
    </Panel>
  );
};

type Counterpart = 'kind' | 'vendor' | 'customer' | 'equipment';

const counterpartColumn = (counterpart: Counterpart): Column<RecentLotRow> => {
  switch (counterpart) {
    case 'kind':
      return { key: 'kind', header: t.column.kind, render: (row) => row.kind };
    case 'vendor':
      return {
        key: 'vendor',
        header: t.column.vendor,
        render: (row) => row.counterpartName ?? t.none,
      };
    case 'customer':
      return {
        key: 'customer',
        header: t.column.customer,
        render: (row) => row.counterpartName ?? t.none,
      };
    case 'equipment':
      return {
        key: 'equipment',
        header: t.column.equipment,
        render: (row) => row.equipmentCode ?? t.none,
      };
  }
};

const InspectedAt = ({ value, withTime = false }: { value: string; withTime?: boolean }) => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return <>{value}</>;

  return (
    <time dateTime={value} title={`${parts.date} ${parts.time}`}>
      {withTime ? `${parts.date} ${parts.time}` : parts.date}
    </time>
  );
};

export const INSPECTION_RESULTS_PATH = '/quality/inspection-results';

export const DISPOSITION_DECISIONS_PATH = '/quality/dispositions';
const DISPOSITION_TAB_PATHS = ['/logistics/iqc-inspection', '/shipment/oqc-inspection'] as const;
const allowsDisposition = (allows: (path: string) => boolean): boolean =>
  DISPOSITION_TAB_PATHS.some((path) => allows(path));

export const inspectionResultPathOf = (row: RecentLotRow): string => {
  const params = new URLSearchParams();
  const date = toPlantDateTimeParts(row.inspectedAt)?.date;
  if (date !== undefined) {
    params.set('from', date);
    params.set('to', date);
  }
  params.set('type', row.kind);
  params.set('selected', String(row.inspectionResultId));
  return `${INSPECTION_RESULTS_PATH}?${params.toString()}`;
};

const RecentLotsPanel = ({
  title,
  rows,
  counterpart,
  itemTitle = false,
  linked = false,
  withTime = false,
}: {
  title: string;
  rows: RecentLotRow[];
  counterpart: Counterpart;
  itemTitle?: boolean;
  linked?: boolean;
  withTime?: boolean;
}) => (
  <Panel title={title} tag={t.recentLotsLead}>
    <div className={linked ? 'dash-table-wrap dash-recent-linked' : 'dash-table-wrap'}>
      <Table
        columns={[
          {
            key: 'inspectedAt',
            header: t.column.inspectedAt,
            render: (row) => <InspectedAt value={row.inspectedAt} withTime={withTime} />,
          },
          counterpartColumn(counterpart),
          {
            key: 'item',
            header: t.column.item,
            render: (row) => {
              const label = (
                <span
                  className="dash-cell-wrap dash-cell-item"
                  title={
                    itemTitle ? [row.itemCode, row.itemName].filter(Boolean).join(' ') : undefined
                  }
                >
                  {row.itemCode}
                </span>
              );
              return linked ? (
                <Link
                  className="dash-recent-link"
                  to={inspectionResultPathOf(row)}
                  aria-label={t.openInspectionResult(row.kind, row.itemCode)}
                >
                  {label}
                </Link>
              ) : (
                label
              );
            },
          },
          {
            key: 'qty',
            header: t.column.qty,
            render: (row) => formatFigure(row.qty),
          },
          {
            key: 'judgment',
            header: t.column.judgment,
            render: (row) => (
              <Chip size="sm" status={JUDGMENT_TONE[row.judgmentCode]}>
                {t.judgment[row.judgmentCode]}
              </Chip>
            ),
          },
          ...(linked
            ? [
                {
                  key: 'go',
                  header: '',
                  render: () => (
                    <Icon
                      name="chevron_right"
                      size={18}
                      className="dash-recent-arrow"
                      aria-hidden="true"
                    />
                  ),
                } satisfies Column<RecentLotRow>,
              ]
            : []),
        ]}
        rows={rows}
        getRowId={(row) => `${row.kind}-${String(row.inspectionResultId)}`}
        density="compact"
        aria-label={title}
        empty={<NoRecords description={t.recentEmpty} />}
      />
    </div>
  </Panel>
);

const recentOf = (quality: DashboardQuality, kind: QualityKind): RecentLotRow[] =>
  blockOf(quality, kind).recentLots.map((lot) => ({ ...lot, kind }));

const phenomenaEntries = (entries: { defectCodeId: number; defectName: string; qty: number }[]) =>
  entries.map((entry) => ({
    key: String(entry.defectCodeId),
    label: entry.defectName,
    value: entry.qty,
  }));

const countTone = (value: number, tone: ChipStatus): ChipStatus | undefined =>
  value > 0 ? tone : undefined;

const lotRecordValue = (
  counts: DashboardLotRecordCount | undefined,
  fallback: number,
): { value: string; unit: string; records?: string; count: number } =>
  counts === undefined
    ? { value: formatFigure(fallback), unit: t.lotUnit, count: fallback }
    : {
        value: formatFigure(counts.lotCount),
        unit: t.lotUnit,
        records: t.recordsSuffix(formatFigure(counts.recordCount)),
        count: counts.recordCount,
      };

const LOT_STATUS_OF_ROW: Record<string, DashboardQualityLotStatus> = {
  held: 'INSPECTION_HELD',
  receiptHold: 'RECEIPT_HOLD',
  pending: 'PQC_PENDING',
  ncOpen: 'NC_OPEN',
  sorted: 'IQC_SORTED',
};

export const QualityOverviewTab = ({
  quality,
  allows = () => false,
}: {
  quality: DashboardQuality;
  allows?: (path: string) => boolean;
}) => {
  const tags = usePeriodTags();
  const [lotStatus, setLotStatus] = useState<DashboardQualityLotStatus | null>(null);
  const [lotDialogMounted, setLotDialogMounted] = useState(false);
  const [repeatedOpen, setRepeatedOpen] = useState(false);
  const [repeatedMounted, setRepeatedMounted] = useState(false);
  const pointerInput = usePointerInput();
  const todayLots = sumLots([quality.iqc.todayLots, quality.pqc.todayLots, quality.oqc.todayLots]);
  const monthHeld = sumLots([
    quality.iqc.monthLots,
    quality.pqc.monthLots,
    quality.oqc.monthLots,
  ]).held;
  const counts = quality.statusCounts;
  const held = lotRecordValue(counts?.INSPECTION_HELD, monthHeld);
  const receiptHold = lotRecordValue(counts?.RECEIPT_HOLD, quality.iqc.receiptHoldLotCount);
  const pending = lotRecordValue(counts?.PQC_PENDING, quality.pqc.pendingLotCount);

  return (
    <QualityTabFrame fill={false} className="dash-tab-quality-overview">
      <div className="dash-kpis">
        <OverviewPassRateTile label={t.passRateOf('IQC')} block={quality.iqc} />
        <OverviewPassRateTile label={t.passRateOf('PQC')} block={quality.pqc} />
        <OverviewPassRateTile label={t.passRateOf('OQC')} block={quality.oqc} />
        <OverviewLotTile label={t.todayLots} tag={tags.today} counts={todayLots} />
        <KpiTile
          label={t.customerReturn}
          tag={tags.month}
          value={formatFigure(quality.oqc.customerReturnQty)}
          unit={t.qtyUnit}
        >
          <span>{t.customerReturnNoteShort}</span>
        </KpiTile>
      </div>
      <div className="dash-qo-top">
        <DailyPanel
          quality={quality}
          kinds={['IQC', 'PQC', 'OQC']}
          title={t.dailyTitleAll}
          tooltip
          gapMarks
          gapDetail
        />
        <div className="dash-qo-side">
          <Panel title={t.vendorDefects} sub={t.qtyShareSub} tag={tags.monthTotal}>
            <RankBars
              entries={quality.iqc.vendorDefects.map((entry) => ({
                key: String(entry.partnerId),
                label: entry.partnerName,
                value: entry.rejectedQty,
              }))}
            />
          </Panel>
          <Panel title={t.currentTitle} tag={t.tagNow}>
            <StatusList
              rowProps={pointerFocusProps(pointerInput)}
              onSelect={(key) => {
                if (key === 'repeated') {
                  setRepeatedOpen(true);
                  setRepeatedMounted(true);
                  return;
                }
                setLotStatus(LOT_STATUS_OF_ROW[key] ?? null);
                setLotDialogMounted(true);
              }}
              items={[
                {
                  key: 'held',
                  label: t.heldLots,
                  note: t.heldLotsNote,
                  ...held,
                  tone: countTone(held.count, 'warning'),
                  selectable: held.count > 0,
                },
                {
                  key: 'receiptHold',
                  label: t.receiptHold,
                  note: t.receiptHoldNote,
                  ...receiptHold,
                  tone: countTone(receiptHold.count, 'warning'),
                  selectable: receiptHold.count > 0,
                },
                {
                  key: 'pending',
                  label: t.pendingLots,
                  note: t.pendingLotsNote,
                  ...pending,
                  selectable: pending.count > 0,
                },
                {
                  key: 'ncOpen',
                  label: t.ncOpen,
                  ...(counts === undefined
                    ? { value: formatFigure(quality.nonconformance.openCount), unit: t.countUnit }
                    : lotRecordValue(counts.NC_OPEN, quality.nonconformance.openCount)),
                  tone: countTone(quality.nonconformance.openCount, 'error'),
                  selectable: quality.nonconformance.openCount > 0,
                },
                ...(quality.nonconformance.repeatedItemCount === undefined
                  ? []
                  : [
                      {
                        key: 'repeated',
                        label: t.repeatedItemsLine,
                        note: t.repeatedItemsNote(tags.month),
                        value: formatFigure(quality.nonconformance.repeatedItemCount),
                        unit: t.itemUnit,
                        tone: countTone(quality.nonconformance.repeatedItemCount, 'warning'),
                        selectable: quality.nonconformance.repeatedItemCount > 0,
                      },
                    ]),
              ]}
            />
          </Panel>
        </div>
      </div>
      <div className="dash-qo-bottom">
        <DefectTypesPanel
          entries={phenomenaEntries(quality.nonconformance.phenomena)}
          tag={tags.month}
        />
        <RecentLotsPanel
          title={t.recentLots}
          rows={toRecentLotRows(quality)}
          counterpart="kind"
          itemTitle
          linked={allows(INSPECTION_RESULTS_PATH)}
          withTime
        />
      </div>
      {repeatedMounted && (
        <RepeatedItemsDialog
          open={repeatedOpen}
          rows={quality.nonconformance.repeatedItems ?? []}
          total={quality.nonconformance.repeatedItemCount ?? 0}
          onClose={() => {
            setRepeatedOpen(false);
          }}
        />
      )}
      {lotDialogMounted && (
        <QualityLotsDialog
          status={lotStatus}
          onClose={() => {
            setLotStatus(null);
          }}
        />
      )}
    </QualityTabFrame>
  );
};

export const IqcTab = ({
  quality,
  allows = () => false,
}: {
  quality: DashboardQuality;
  allows?: (path: string) => boolean;
}) => {
  const tags = usePeriodTags();
  const iqc = quality.iqc;
  const topVendor = iqc.vendorDefects[0];
  const [lotStatus, setLotStatus] = useState<DashboardQualityLotStatus | null>(null);
  const [lotDialogMounted, setLotDialogMounted] = useState(false);
  const pointerInput = usePointerInput();
  const iqcHeld = lotRecordValue(
    quality.statusCounts?.INSPECTION_HELD.byType.IQC,
    iqc.monthLots.held,
  );
  const iqcReceiptHold = lotRecordValue(
    quality.statusCounts?.RECEIPT_HOLD,
    iqc.receiptHoldLotCount,
  );

  return (
    <QualityTabFrame className="dash-tab-quality-detail">
      <div className="dash-kpis">
        <OverviewPassRateTile label={t.passRateOf('IQC')} block={iqc} />
        <OverviewLotTile label={t.monthLots} tag={tags.month} counts={iqc.monthLots} />
        {iqc.fullReinspect !== null && (
          <>
            <KpiTile
              label={t.reinspectInput}
              tag={tags.month}
              value={formatFigure(iqc.fullReinspect.inputQty)}
              unit={t.qtyUnit}
            >
              <span>{t.reinspectInputNote}</span>
            </KpiTile>
            <KpiTile
              label={t.fullReinspect}
              tag={tags.month}
              value={
                iqc.fullReinspect.inputQty > 0
                  ? formatFigure(
                      Math.min(
                        100,
                        Math.round(
                          (iqc.fullReinspect.restoredQty / iqc.fullReinspect.inputQty) * 1000,
                        ) / 10,
                      ),
                    )
                  : t.rateNone
              }
              unit={iqc.fullReinspect.inputQty > 0 ? '%' : undefined}
            >
              <span>
                {t.fullReinspectNote(formatFigure(iqc.fullReinspect.restoredQty), t.qtyUnit)}
              </span>
            </KpiTile>
          </>
        )}
        <KpiTile
          label={t.topVendor}
          tag={tags.month}
          value={topVendor === undefined ? t.none : topVendor.partnerName}
        >
          {topVendor !== undefined && (
            <span>{`${formatFigure(topVendor.rejectedQty)} ${t.qtyUnit}`}</span>
          )}
        </KpiTile>
      </div>
      <div className="dash-qo-top">
        <DailyPanel
          quality={quality}
          kinds={['IQC']}
          title={t.dailyTitleOf('IQC')}
          tooltip
          gapMarks
          gapDetail
          niceTicks
        />
        <div className="dash-qo-side">
          <Panel title={t.vendorDefects} sub={t.vendorTableSub} tag={tags.monthTotal}>
            <RankBars
              entries={iqc.vendorDefects.map((entry) => ({
                key: String(entry.partnerId),
                label: entry.partnerName,
                value: entry.rejectedQty,
              }))}
            />
          </Panel>
          <Panel title={t.currentTitle} tag={t.tagNow}>
            <StatusList
              rowProps={pointerFocusProps(pointerInput)}
              onSelect={(key) => {
                setLotStatus(LOT_STATUS_OF_ROW[key] ?? null);
                setLotDialogMounted(true);
              }}
              items={[
                {
                  key: 'held',
                  label: t.heldLots,
                  note: t.heldLotsNote,
                  ...iqcHeld,
                  tone: countTone(iqcHeld.count, 'warning'),
                  selectable: iqcHeld.count > 0,
                },
                {
                  key: 'receiptHold',
                  label: t.receiptHold,
                  note: t.receiptHoldNote,
                  ...iqcReceiptHold,
                  tone: countTone(iqcReceiptHold.count, 'warning'),
                  selectable: iqcReceiptHold.count > 0,
                },
                ...(iqc.sortedLotCount === undefined
                  ? []
                  : [
                      {
                        key: 'sorted',
                        label: t.sortedLots,
                        note: t.sortedLotsNote(tags.month),
                        value: formatFigure(iqc.sortedLotCount),
                        unit: t.lotUnit,
                        selectable: iqc.sortedLotCount > 0,
                      },
                    ]),
              ]}
            />
          </Panel>
        </div>
      </div>
      <div className="dash-qo-bottom">
        <DefectTypesPanel
          title={t.itemDefects}
          tag={tags.month}
          entries={iqc.itemDefects.map((entry) => ({
            key: String(entry.itemId),
            label: entry.itemCode,
            value: entry.qty,
          }))}
        />
        <RecentLotsPanel
          itemTitle
          title={t.recentLotsOf('IQC')}
          rows={recentOf(quality, 'IQC')}
          counterpart="vendor"
          linked={allows(INSPECTION_RESULTS_PATH)}
          withTime
        />
      </div>
      {lotDialogMounted && (
        <QualityLotsDialog
          status={lotStatus}
          inspectionType={lotStatus === 'INSPECTION_HELD' ? 'IQC' : null}
          onClose={() => {
            setLotStatus(null);
          }}
        />
      )}
    </QualityTabFrame>
  );
};

const lotCountValue = (
  counts: DashboardLotRecordCount | undefined,
  fallbackRecords: number,
): { value: string; unit: string; records?: string; count: number } =>
  counts === undefined
    ? { value: formatFigure(fallbackRecords), unit: t.countUnit, count: fallbackRecords }
    : {
        value: formatFigure(counts.lotCount),
        unit: t.lotUnit,
        records: t.recordsSuffix(formatFigure(counts.recordCount)),
        count: counts.recordCount,
      };

export const pendingElapsedMinutes = (
  since: string | null | undefined,
  now: Date,
): number | null => {
  if (since === null || since === undefined) return null;
  const at = Date.parse(since);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.floor((now.getTime() - at) / 60_000));
};

const useLotDialog = () => {
  const [lotStatus, setLotStatus] = useState<DashboardQualityLotStatus | null>(null);
  const [mounted, setMounted] = useState(false);
  const pointerInput = usePointerInput();

  return {
    lotStatus,
    mounted,
    rowProps: pointerFocusProps(pointerInput),
    open: (key: string) => {
      setLotStatus(LOT_STATUS_OF_ROW[key] ?? null);
      setMounted(true);
    },
    close: () => {
      setLotStatus(null);
    },
  };
};

const EquipmentRateBars = ({
  rates,
}: {
  rates: readonly {
    equipmentId: number;
    equipmentCode: string;
    defectRate: number;
    ngQty: number;
  }[];
}) => {
  if (rates.length === 0) return <NoRecords />;
  const sorted = [...rates].sort(
    (a, b) =>
      b.defectRate - a.defectRate ||
      b.ngQty - a.ngQty ||
      compareEquipmentCode(a.equipmentCode, b.equipmentCode),
  );
  const max = Math.max(...sorted.map((entry) => entry.defectRate));

  return (
    <ol className="dash-eqrate" aria-label={t.equipmentDefectRates}>
      {sorted.map((entry) => (
        <li key={entry.equipmentId} className="dash-eqrate-row">
          <span className="dash-eqrate-name" title={entry.equipmentCode}>
            {entry.equipmentCode}
          </span>
          <span className="dash-eqrate-track" aria-hidden="true">
            <span
              className={
                entry.defectRate === max && max > 0
                  ? 'dash-eqrate-bar dash-eqrate-bar-top'
                  : 'dash-eqrate-bar'
              }
              style={{ width: `${String(max > 0 ? (entry.defectRate / max) * 100 : 0)}%` }}
            />
          </span>
          <span className="dash-eqrate-rate">{formatRate(entry.defectRate)}</span>
          <span className="dash-eqrate-qty">
            {formatFigure(entry.ngQty)}
            <span className="dash-kpi-unit">{t.qtyUnit}</span>
          </span>
        </li>
      ))}
    </ol>
  );
};

type PqcBreakdownView = 'phenomena' | 'item';

const PqcDefectBreakdown = ({ pqc, tag }: { pqc: DashboardQuality['pqc']; tag: string }) => {
  const [view, setView] = useState<PqcBreakdownView>('phenomena');
  const items = pqc.itemDefects;
  const active: PqcBreakdownView = items === undefined ? 'phenomena' : view;
  const itemEntries =
    items?.map((entry) => ({
      key: String(entry.itemId),
      label: entry.itemCode,
      value: entry.qty,
    })) ?? [];
  const itemRest = Math.max(
    0,
    pqc.monthDefectQty - itemEntries.reduce((sum, entry) => sum + entry.value, 0),
  );
  const basis = active === 'item' ? t.pqcDefectBasis : t.pqcPhenomenaSub;
  const views: { value: PqcBreakdownView; label: string }[] = [
    { value: 'phenomena', label: t.pqcBreakdownPhenomena },
    { value: 'item', label: t.pqcBreakdownItem },
  ];

  return (
    <DefectTypesPanel
      title={t.pqcBreakdownTitle}
      caption={active === 'item' ? t.pqcItemDefects : t.phenomenaOf('PQC')}
      sub={items === undefined ? basis : null}
      tag={tag}
      entries={active === 'item' ? itemEntries : phenomenaEntries(pqc.defectPhenomena)}
      remainder={active === 'item' ? itemRest : 0}
      toolbar={
        items === undefined ? undefined : (
          <div className="dash-breakdown-head">
            <div className="dash-seg" role="group" aria-label={t.pqcBreakdownTitle}>
              {views.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="dash-seg-button"
                  aria-pressed={active === option.value}
                  onClick={() => {
                    setView(option.value);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <span className="dash-breakdown-basis">{basis}</span>
          </div>
        )
      }
    />
  );
};

export const PqcTab = ({
  quality,
  allows = () => false,
}: {
  quality: DashboardQuality;
  allows?: (path: string) => boolean;
}) => {
  const tags = usePeriodTags();
  const pqc = quality.pqc;
  const dialog = useLotDialog();
  const navigate = useNavigate();
  const held = lotRecordValue(quality.statusCounts?.INSPECTION_HELD.byType.PQC, pqc.monthLots.held);
  const pending = lotRecordValue(quality.statusCounts?.PQC_PENDING, pqc.pendingLotCount);
  const oldest = pendingElapsedMinutes(pqc.oldestPendingSince, new Date());

  return (
    <QualityTabFrame className="dash-tab-quality-detail">
      <div className="dash-kpis">
        <OverviewPassRateTile label={t.passRateOf('PQC')} block={pqc} />
        <OverviewLotTile
          label={t.pqcLots}
          tag={tags.month}
          counts={pqc.monthLots}
          unit={t.countUnit}
        />
        {pqc.fullReinspect !== undefined && pqc.fullReinspect !== null && (
          <KpiTile
            label={t.fullReinspect}
            tag={tags.month}
            value={
              pqc.fullReinspect.inputQty > 0
                ? formatFigure(
                    Math.min(
                      100,
                      Math.round(
                        (pqc.fullReinspect.restoredQty / pqc.fullReinspect.inputQty) * 1000,
                      ) / 10,
                    ),
                  )
                : t.rateNone
            }
            unit={pqc.fullReinspect.inputQty > 0 ? '%' : undefined}
          >
            <span>
              {t.pqcReinspectNote(
                formatFigure(pqc.fullReinspect.inputQty),
                formatFigure(pqc.fullReinspect.restoredQty),
              )}
            </span>
          </KpiTile>
        )}
        <KpiTile
          label={t.monthDefectQty}
          tag={tags.month}
          value={formatFigure(pqc.monthDefectQty)}
          unit={t.qtyUnit}
          tone={pqc.monthDefectQty > 0 ? 'error' : undefined}
        >
          <span>{t.pqcDefectBasis}</span>
        </KpiTile>
      </div>
      <div className="dash-qo-top">
        <DailyPanel
          quality={quality}
          kinds={['PQC']}
          title={t.dailyTitleOf('PQC')}
          sub={t.pqcDailySub}
          tooltip
          gapMarks
          gapDetail
          niceTicks
        />
        <div className="dash-qo-side">
          <Panel title={t.equipmentDefectRates} sub={t.equipmentDefectRatesSub} tag={tags.month}>
            <EquipmentRateBars rates={pqc.equipmentDefectRates} />
          </Panel>
          <Panel title={t.currentTitle} tag={t.tagNow}>
            <StatusList
              rowProps={dialog.rowProps}
              onSelect={(key) => {
                dialog.open(key);
              }}
              items={[
                {
                  key: 'held',
                  label: t.pqcHeld,
                  note: t.pqcMonthNote,
                  ...lotCountValue(
                    quality.statusCounts?.INSPECTION_HELD.byType.PQC,
                    pqc.monthLots.held,
                  ),
                  tone: countTone(held.count, 'warning'),
                  selectable: held.count > 0,
                },
                {
                  key: 'pending',
                  label: t.pqcPending,
                  note:
                    oldest === null ? t.pendingLotsNote : t.pendingOldest(formatElapsed(oldest)),
                  ...lotCountValue(quality.statusCounts?.PQC_PENDING, pqc.pendingLotCount),
                  tone: countTone(pending.count, 'warning'),
                  selectable: pending.count > 0,
                },
                {
                  key: 'rework',
                  label: t.reworkRequests,
                  note: t.pqcMonthNote,
                  ...lotCountValue(pqc.reworkRequestCounts, pqc.reworkRequestCount),
                  selectable: false,
                },
              ]}
            />
          </Panel>
        </div>
      </div>
      <div className="dash-qo-bottom">
        <PqcDefectBreakdown pqc={pqc} tag={tags.month} />
        <RecentLotsPanel
          itemTitle
          title={t.recentLotsOf('PQC')}
          rows={recentOf(quality, 'PQC')}
          counterpart="equipment"
          linked={allows(INSPECTION_RESULTS_PATH)}
          withTime
        />
      </div>
      {dialog.mounted && (
        <QualityLotsDialog
          status={dialog.lotStatus}
          inspectionType={dialog.lotStatus === 'INSPECTION_HELD' ? 'PQC' : null}
          onClose={dialog.close}
        />
      )}
    </QualityTabFrame>
  );
};

const DailyReturnOutPanel = ({
  days,
}: {
  days: readonly { date: string; qty: number | null }[];
}) => {
  const tags = usePeriodTags();
  const top = Math.max(0, ...days.map((day) => day.qty ?? 0));
  const empty = top === 0;
  const axis = toNiceAxis(top);
  const max = axis?.max ?? 1;
  const tickCount = axis?.ticks ?? 2;
  const ticks = Array.from(
    { length: tickCount },
    (_, index) => (max * index) / (tickCount - 1),
  ).reverse();

  return (
    <Panel
      title={t.dailyReturnOut}
      sub={empty ? t.dailyReturnOutEmpty : t.dailyReturnOutSub}
      tag={tags.recent}
      className="dash-dayout-panel"
    >
      {days.length === 0 ? (
        <NoRecords />
      ) : (
        <div className="dash-dayout">
          <ol className="dash-dayout-axis" aria-hidden="true">
            {ticks.map((tick) => (
              <li key={tick}>{formatFigure(tick)}</li>
            ))}
          </ol>
          <div className="dash-dayout-plot">
            {ticks.map((tick) => (
              <span
                key={`grid-${String(tick)}`}
                className="dash-dayout-grid"
                style={{ bottom: `${String((tick / max) * 100)}%` }}
                aria-hidden="true"
              />
            ))}
            <ol className="dash-dayout-cols" aria-label={t.dailyReturnOut}>
              {days.map((day) => {
                const date = day.date;
                const label =
                  day.qty === null
                    ? `${date} ${t.dailyReturnOutNone}`
                    : `${date} ${formatFigure(day.qty)} ${t.qtyUnit}`;
                return (
                  <li
                    key={date}
                    className="dash-dayout-col"
                    tabIndex={day.qty === null ? undefined : 0}
                    aria-label={label}
                    data-tip={day.qty === null ? undefined : label}
                  >
                    {day.qty !== null && (
                      <span
                        className="dash-dayout-bar"
                        style={{ height: `${String((day.qty / max) * 100)}%` }}
                      >
                        <span className="dash-dayout-value">{formatFigure(day.qty)}</span>
                      </span>
                    )}
                    <span className="dash-dayout-label">{date.slice(5)}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </Panel>
  );
};

export const OqcTab = ({
  quality,
  allows = () => false,
}: {
  quality: DashboardQuality;
  allows?: (path: string) => boolean;
}) => {
  const tags = usePeriodTags();
  const oqc = quality.oqc;
  const pendingReturn = oqc.pendingReturnLotCount;
  const hasReturnOut = oqc.dailyReturnOutQty !== undefined;

  return (
    <QualityTabFrame className="dash-tab-quality-detail">
      <div className="dash-kpis">
        <OverviewPassRateTile label={t.passRateOf('OQC')} block={oqc} />
        <OverviewLotTile label={t.oqcLots} tag={tags.month} counts={oqc.monthLots} />
        <KpiTile
          label={t.customerReturn}
          tag={tags.month}
          value={formatFigure(oqc.customerReturnQty)}
          unit={t.qtyUnit}
        >
          <span>{t.customerReturnNoteShort}</span>
        </KpiTile>
        {pendingReturn !== undefined && (
          <KpiTile
            label={t.pendingReturn}
            tag={t.tagNow}
            value={formatFigure(pendingReturn.lotCount)}
            unit={t.lotUnit}
            tone={pendingReturn.recordCount > 0 ? 'warning' : undefined}
          >
            <span>{t.pendingReturnKpiNote(formatFigure(pendingReturn.recordCount))}</span>
          </KpiTile>
        )}
      </div>
      <div className="dash-qo-top">
        <DailyPanel
          quality={quality}
          kinds={['OQC']}
          title={t.dailyTitleOf('OQC')}
          tooltip
          gapMarks
          gapDetail
          gapBridge={false}
          niceTicks
        />
        <div className="dash-qo-side">
          <Panel title={t.customerDefects} sub={t.vendorTableSub} tag={tags.monthTotal}>
            <RankBars
              entries={(oqc.customerDefects ?? []).map((entry) => ({
                key: String(entry.customerId),
                label: entry.customerName,
                value: entry.rejectedQty,
              }))}
            />
          </Panel>
          {oqc.returnReasons !== undefined && (
            <Panel title={t.returnByReason} sub={t.returnByReasonSub} tag={tags.month}>
              <RankBars
                entries={oqc.returnReasons.map((entry) => ({
                  key: entry.reasonCode ?? 'NO_REASON',
                  label: entry.reasonName ?? t.returnReasonNone,
                  value: entry.qty,
                }))}
                showShare={false}
              />
            </Panel>
          )}
        </div>
      </div>
      <div className={hasReturnOut ? 'dash-oqc-bottom' : 'dash-oqc-bottom dash-oqc-bottom-single'}>
        {hasReturnOut && oqc.dailyReturnOutQty !== undefined && (
          <DailyReturnOutPanel days={oqc.dailyReturnOutQty} />
        )}
        <RecentLotsPanel
          itemTitle
          title={t.recentLotsOf('OQC')}
          rows={recentOf(quality, 'OQC')}
          counterpart="customer"
          linked={allows(INSPECTION_RESULTS_PATH)}
          withTime
        />
      </div>
    </QualityTabFrame>
  );
};

const dispositionOfNonconformance = (nonconformanceId: number): string =>
  `${DISPOSITION_DECISIONS_PATH}?nonconformanceId=${String(nonconformanceId)}`;

const dispositionOfItem = (itemId: number): string =>
  `${DISPOSITION_DECISIONS_PATH}?item=${String(itemId)}`;

const SEVERITY_TONE: Record<string, ChipStatus> = {
  CRITICAL: 'error',
  MAJOR: 'warning',
};

export const elapsedDays = (openedAt: string, now: Date): number | null => {
  const at = Date.parse(openedAt);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.floor((now.getTime() - at) / 86_400_000));
};

const OpenNonconformancePanel = ({
  rows,
  total,
  linked,
}: {
  rows: readonly DashboardOpenNonconformance[];
  total: number;
  linked: boolean;
}) => {
  const now = new Date();
  const statuses = new Set(rows.map((row) => row.statusName ?? row.statusCode));
  const sameStatus =
    rows.length > 0 && rows.length >= total && statuses.size === 1 ? [...statuses][0] : undefined;

  return (
    <Panel
      title={t.ncOpenList}
      sub={sameStatus === undefined ? t.ncOpenListSub : t.ncOpenListSubStatus(sameStatus)}
      tag={t.tagNow}
    >
      <div
        className={
          linked
            ? 'dash-table-wrap dash-recent-linked dash-nc-open'
            : 'dash-table-wrap dash-nc-open'
        }
      >
        <Table
          columns={[
            {
              key: 'no',
              header: t.column.ncNo,
              render: (row) => {
                const no = (
                  <span className="dash-nc-no" title={row.nonconformanceNo}>
                    {row.nonconformanceNo}
                  </span>
                );
                const status =
                  sameStatus === undefined ? (
                    <span className="dash-nc-status">{row.statusName ?? row.statusCode}</span>
                  ) : null;
                return linked ? (
                  <Link
                    className="dash-recent-link dash-nc-no-cell"
                    to={dispositionOfNonconformance(row.nonconformanceId)}
                    aria-label={t.openDisposition(row.nonconformanceNo)}
                  >
                    {no}
                    {status}
                  </Link>
                ) : (
                  <span className="dash-nc-no-cell">
                    {no}
                    {status}
                  </span>
                );
              },
            },
            {
              key: 'item',
              header: t.column.item,
              render: (row) => (
                <span
                  className="dash-cell-wrap dash-cell-item"
                  title={[row.itemCode, row.itemName].filter(Boolean).join(' ') || undefined}
                >
                  {row.itemCode ?? t.none}
                </span>
              ),
            },
            {
              key: 'severity',
              header: t.column.severity,
              render: (row) =>
                row.severityCode === null ? (
                  t.none
                ) : (
                  <Chip size="sm" status={SEVERITY_TONE[row.severityCode] ?? 'idle'}>
                    {row.severityName ?? row.severityCode}
                  </Chip>
                ),
            },
            {
              key: 'opened',
              header: t.column.elapsed,
              render: (row) => {
                const days = elapsedDays(row.openedAt, now);
                const date = toPlantDateTimeParts(row.openedAt)?.date ?? row.openedAt;
                return (
                  <span title={t.openedOn(date)}>
                    {days === null ? date : t.elapsedDaysText(String(days))}
                  </span>
                );
              },
            },
            ...(linked
              ? [
                  {
                    key: 'go',
                    header: '',
                    render: () => (
                      <Icon
                        name="chevron_right"
                        size={18}
                        className="dash-recent-arrow"
                        aria-hidden="true"
                      />
                    ),
                  } satisfies Column<DashboardOpenNonconformance>,
                ]
              : []),
          ]}
          rows={[...rows]}
          getRowId={(row) => String(row.nonconformanceId)}
          density="compact"
          aria-label={t.ncOpenList}
          empty={<NoRecords description={t.ncOpenEmpty} />}
        />
      </div>
      {total > rows.length && (
        <p className="dash-panel-foot">{t.ncOpenMore(String(total), String(rows.length))}</p>
      )}
    </Panel>
  );
};

const RepeatedItemsPanel = ({
  rows,
  total,
  tag,
  linked,
}: {
  rows: readonly DashboardRepeatedItem[];
  total: number;
  tag: string;
  linked: boolean;
}) => (
  <Panel title={t.ncRepeated} sub={t.ncRepeatedSub} tag={tag}>
    <p className="dash-panel-lead">
      {total > rows.length
        ? t.ncRepeatedTopOf(String(rows.length), String(total))
        : t.ncRepeatedCount(String(total))}
    </p>
    <div className={linked ? 'dash-table-wrap dash-recent-linked' : 'dash-table-wrap'}>
      <Table
        columns={[
          {
            key: 'item',
            header: t.column.item,
            render: (row) => {
              const label = (
                <span
                  className="dash-cell-wrap dash-cell-item"
                  title={[row.itemCode, row.itemName].filter(Boolean).join(' ')}
                >
                  {row.itemCode}
                </span>
              );
              return linked ? (
                <Link
                  className="dash-recent-link"
                  to={dispositionOfItem(row.itemId)}
                  aria-label={t.openItemDisposition(row.itemCode)}
                >
                  {label}
                </Link>
              ) : (
                label
              );
            },
          },
          {
            key: 'count',
            header: t.column.ncCount,
            render: (row) => t.countOf(formatFigure(row.ncCount)),
          },
          {
            key: 'last',
            header: t.column.lastOpenedAt,
            render: (row) => toPlantDateTimeParts(row.lastOpenedAt)?.date ?? row.lastOpenedAt,
          },
          ...(linked
            ? [
                {
                  key: 'go',
                  header: '',
                  render: () => (
                    <Icon
                      name="chevron_right"
                      size={18}
                      className="dash-recent-arrow"
                      aria-hidden="true"
                    />
                  ),
                } satisfies Column<DashboardRepeatedItem>,
              ]
            : []),
        ]}
        rows={[...rows]}
        getRowId={(row) => String(row.itemId)}
        density="compact"
        aria-label={t.ncRepeated}
        empty={<NoRecords description={t.ncRepeatedEmpty} />}
      />
    </div>
  </Panel>
);

export const NonconformanceTab = ({
  quality,
  allows = () => false,
}: {
  quality: DashboardQuality;
  allows?: (path: string) => boolean;
}) => {
  const tags = usePeriodTags();
  const nc = quality.nonconformance;
  const paretoEntries = nc.phenomena.map((entry) => ({
    key: String(entry.defectCodeId),
    label: entry.defectName,
    value: entry.qty,
  }));

  return (
    <QualityTabFrame className="dash-tab-quality-detail">
      <div className="dash-kpis">
        <KpiTile
          label={t.ncMonthQty}
          tag={tags.month}
          value={formatFigure(nc.monthQty)}
          unit={t.qtyUnit}
          tone={nc.monthQty > 0 ? 'error' : undefined}
        />
        {quality.iqc.fullReinspect !== null && (
          <KpiTile
            label={t.ncRate}
            tag={tags.month}
            value={
              quality.iqc.fullReinspect.inputQty > 0
                ? formatFigure(
                    Math.max(
                      0,
                      Math.round(
                        ((quality.iqc.fullReinspect.inputQty -
                          quality.iqc.fullReinspect.restoredQty) /
                          quality.iqc.fullReinspect.inputQty) *
                          1000,
                      ) / 10,
                    ),
                  )
                : t.rateNone
            }
            unit={quality.iqc.fullReinspect.inputQty > 0 ? '%' : undefined}
          >
            <span>{t.ncRateNote(formatFigure(quality.iqc.fullReinspect.inputQty))}</span>
          </KpiTile>
        )}
        <KpiTile
          label={t.ncScrap}
          tag={tags.month}
          value={formatFigure(nc.scrapQty)}
          unit={t.qtyUnit}
        >
          <span>{t.ncScrapNote}</span>
        </KpiTile>
        <KpiTile
          label={t.ncReworkReleased}
          tag={tags.month}
          value={formatFigure(nc.reworkReleasedQty)}
          unit={t.qtyUnit}
        >
          <span>{t.ncReworkReleasedNote}</span>
        </KpiTile>
        <KpiTile
          label={t.ncOpen}
          tag={t.tagNow}
          value={formatFigure(nc.openCount)}
          unit={t.countUnit}
        />
        {nc.overdueCount !== null && (
          <KpiTile
            label={t.ncOverdue}
            tag={t.tagNow}
            value={formatFigure(nc.overdueCount)}
            unit={t.countUnit}
            tone={nc.overdueCount > 0 ? 'warning' : undefined}
          />
        )}
      </div>
      <Row kind="row2">
        <Panel
          title={t.ncPareto}
          sub={t.paretoSub}
          tag={tags.month}
          className={paretoEntries.length > 0 ? 'dash-span-wide dash-panel-fit' : 'dash-span-wide'}
        >
          {paretoEntries.length > 0 ? (
            <FitChart>
              {(height) => (
                <ParetoChart entries={paretoEntries} caption={t.ncPareto} height={height} />
              )}
            </FitChart>
          ) : (
            <ParetoChart entries={paretoEntries} caption={t.ncPareto} />
          )}
        </Panel>
        {nc.openList !== undefined && (
          <OpenNonconformancePanel
            rows={nc.openList}
            total={nc.openCount}
            linked={allowsDisposition(allows)}
          />
        )}
      </Row>
      {nc.repeatedItems !== undefined && (
        <Row kind="row3">
          <RepeatedItemsPanel
            rows={nc.repeatedItems}
            total={nc.repeatedItemCount ?? nc.repeatedItems.length}
            tag={tags.month}
            linked={allowsDisposition(allows)}
          />
        </Row>
      )}
    </QualityTabFrame>
  );
};

export interface QualityGateProps {
  quality: DashboardQuality | null;
  isLoading: boolean;
  isFailed: boolean;
  children: (quality: DashboardQuality) => ReactNode;
}

export const QualityGate = ({ quality, isLoading, isFailed, children }: QualityGateProps) => {
  if (isLoading) return <Skeleton variant="rect" height="16rem" />;

  if (quality === null) {
    return <EmptyLine live text={isFailed ? t.failed : t.absent} />;
  }

  return <>{children(quality)}</>;
};
