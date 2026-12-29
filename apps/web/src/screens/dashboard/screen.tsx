import { Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { AlertCenterButton, AlertPanel } from './alert-panel';
import { CARD_ROUTES } from './card-routes';
import { DashboardFilterBar } from './dashboard-filter-bar';
import { EquipmentBoard, StoppedPanel } from './equipment-panel';
import {
  isLivePeriod,
  isSingleDay,
  plantToday,
  quickPeriodOf,
  readFilters,
  toDrilldownParams,
  toFilterQuery,
  toSearchParams,
  type DashboardFilters,
} from './filters';
import { ItemGroupPanel } from './item-group-panel';
import { LoadErrorBanner, periodErrorOf } from './load-error-banner';
import { OverviewKpis } from './overview-kpis';
import { FilterQueryContext, PeriodRangeContext, SingleDayContext } from './period';
import { ShipmentPanel } from './shipment-panel';
import { usePlantOptions, type DataScope } from './lookups';
import {
  IqcTab,
  NonconformanceTab,
  OqcTab,
  PqcTab,
  QualityGate,
  QualityOverviewTab,
} from './quality-panels';
import { useSession } from '../../patterns/session';
import { useHandoverEventEntries } from '../notification-center/handover-lookups';
import { useNotificationEventOptions } from '../notification-center/lookups';
import { toWebAccess } from '../../patterns/web-access';
import { useDashboardSummary } from './queries';
import { toTrendGroupPalette } from './trend-groups';
import { TrendPanel } from './trend-panel';
import { useFillHeight } from './use-fill-height';
import { useTipInside } from './use-tip-inside';
import type { DashboardAlertView, DashboardCardView } from './types';
import { Panel } from './viz';

const t = messages.dashboard;

type DashboardTab = 'overview' | 'quality' | 'iqc' | 'pqc' | 'oqc' | 'nonconformance';

const DASHBOARD_TABS: readonly DashboardTab[] = [
  'overview',
  'quality',
  'iqc',
  'pqc',
  'oqc',
  'nonconformance',
];

export const TAB_PARAM = 'tab';
export const readTab = (params: URLSearchParams): DashboardTab => {
  const raw = params.get(TAB_PARAM);
  return DASHBOARD_TABS.find((tab) => tab === raw) ?? 'overview';
};
const withTab = (params: URLSearchParams, tab: DashboardTab): URLSearchParams => {
  const next = new URLSearchParams(params);
  if (tab === 'overview') next.delete(TAB_PARAM);
  else next.set(TAB_PARAM, tab);
  return next;
};

const QUALITY_TABS = [
  { value: 'quality', label: t.tabs.quality, TabBody: QualityOverviewTab },
  { value: 'iqc', label: t.tabs.iqc, TabBody: IqcTab },
  { value: 'pqc', label: t.tabs.pqc, TabBody: PqcTab },
  { value: 'oqc', label: t.tabs.oqc, TabBody: OqcTab },
  { value: 'nonconformance', label: t.tabs.nonconformance, TabBody: NonconformanceTab },
] as const;

const EMPTY_CARDS: DashboardCardView[] = [];
const EMPTY_ALERTS: DashboardAlertView[] = [];

const NO_SCOPES: readonly DataScope[] = [];

export const DashboardScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const urlFilters = useMemo<DashboardFilters>(() => readFilters(searchParams), [searchParams]);

  const { session } = useSession();
  const access = toWebAccess(session?.permissions);
  const tab = readTab(searchParams);
  const scopes = session?.scopes ?? NO_SCOPES;
  const plants = usePlantOptions(scopes);
  const onlyPlant =
    scopes.length > 0 && plants.entries.length === 1 ? plants.entries[0]?.value : undefined;
  const today = plantToday();
  const [monthFrom, monthTo] = quickPeriodOf('thisMonth', today);
  const filters = useMemo<DashboardFilters>(
    () => ({
      ...(urlFilters.dateFrom === '' ? { dateFrom: monthFrom, dateTo: monthTo } : urlFilters),
      plant: onlyPlant ?? '',
    }),
    [urlFilters, onlyPlant, monthFrom, monthTo],
  );
  const query = useMemo(() => toFilterQuery(filters), [filters]);

  const isLive = isLivePeriod(filters, today);
  const summary = useDashboardSummary(query, { live: isLive });
  const [overviewEl, setOverviewEl] = useState<HTMLDivElement | null>(null);
  const fillHeight = useFillHeight(overviewEl);
  useTipInside();
  const periodError = periodErrorOf(summary.error);
  const alertEvents = useNotificationEventOptions();
  const handoverEvents = useHandoverEventEntries();
  const view = summary.data;
  const cards = view?.cards ?? EMPTY_CARDS;
  const alerts = view?.alerts ?? EMPTY_ALERTS;

  const axes = useMemo(
    () => toDrilldownParams(filters, view?.baseDate ?? null),
    [filters, view?.baseDate],
  );

  const palette = useMemo(() => toTrendGroupPalette(view?.trend?.points ?? []), [view?.trend]);

  const isFailed = summary.isError && view === undefined;

  const overview = (
    <div className="dash-tab">
      <div className="dash-overview-top">
        <Panel
          title={t.panes.trend}
          sub={
            view?.trend?.unit === null || view?.trend?.unit === undefined
              ? undefined
              : t.trend.unitSuffix(view.trend.unit)
          }
          tag={isSingleDay(filters) ? t.quality.dailyRecent : t.quality.tagPeriod}
        >
          <TrendPanel
            view={view?.trend ?? null}
            palette={palette}
            baseDate={view?.baseDate ?? null}
            isLoading={summary.isPending}
          />
        </Panel>
        <ItemGroupPanel
          production={view?.production ?? null}
          palette={palette}
          isLoading={summary.isPending}
        />
      </div>
      <OverviewKpis
        cards={cards}
        equipment={view?.equipment ?? null}
        production={view?.production ?? null}
        isLoading={summary.isPending}
        axes={axes}
        routes={CARD_ROUTES}
      />

      <div
        className="dash-overview"
        ref={setOverviewEl}
        style={fillHeight === null ? undefined : { minHeight: fillHeight }}
      >
        <EquipmentBoard
          view={view?.equipment ?? null}
          isLoading={summary.isPending}
          isFailed={isFailed}
        />
        <StoppedPanel
          view={view?.equipment ?? null}
          isLoading={summary.isPending}
          isFailed={isFailed}
        />
        <div className="dash-overview-pair">
          <ShipmentPanel
            view={view?.shipment ?? null}
            baseDate={view?.baseDate ?? null}
            isLoading={summary.isPending}
            isFailed={isFailed}
            allows={access.allows}
          />
          <Panel title={t.panes.alerts} action={<AlertCenterButton />}>
            <AlertPanel
              views={alerts}
              events={[...alertEvents.entries, ...handoverEvents]}
              isLoading={summary.isPending}
            />
          </Panel>
        </div>
      </div>
    </div>
  );

  return (
    <SingleDayContext.Provider value={isSingleDay(filters)}>
      <FilterQueryContext.Provider value={query}>
        {summary.isError && periodError === undefined && (
          <LoadErrorBanner
            error={summary.error}
            onRetry={() => {
              void summary.refetch();
            }}
          />
        )}

        <div className="dash-screen">
          <section className="dashboard-filter-pane" aria-label={t.panes.filters}>
            <DashboardFilterBar
              filters={filters}
              isRefreshing={summary.isFetching}
              today={today}
              periodError={periodError}
              onChange={(next) => {
                setSearchParams(withTab(toSearchParams({ ...next, plant: '' }), tab));
              }}
              onRefresh={() => {
                void summary.refetch();
                if (plants.isError) plants.refetch();
              }}
            />
          </section>

          <Tabs
            className="dash-tabs"
            aria-label={t.tabs.label}
            value={tab}
            onChange={(next) => {
              setSearchParams((current) => withTab(current, next as DashboardTab), {
                replace: true,
              });
            }}
            items={[
              { value: 'overview', label: t.tabs.overview, content: overview },
              ...QUALITY_TABS.map(({ value, label, TabBody }) => ({
                value,
                label,
                content: (
                  <QualityGate
                    quality={view?.quality ?? null}
                    isLoading={summary.isPending}
                    isFailed={isFailed}
                  >
                    {(quality) =>
                      value === 'quality' ? (
                        <PeriodRangeContext.Provider
                          value={
                            view === undefined || view === null
                              ? null
                              : {
                                  baseDate: view.baseDate,
                                  dateFrom: query.dateFrom ?? null,
                                  dateTo: query.dateTo ?? null,
                                }
                          }
                        >
                          <TabBody quality={quality} allows={access.allows} />
                        </PeriodRangeContext.Provider>
                      ) : value === 'iqc' ? (
                        <IqcTab quality={quality} allows={access.allows} />
                      ) : value === 'pqc' ? (
                        <PqcTab quality={quality} allows={access.allows} />
                      ) : value === 'oqc' ? (
                        <OqcTab quality={quality} allows={access.allows} />
                      ) : (
                        <NonconformanceTab quality={quality} allows={access.allows} />
                      )
                    }
                  </QualityGate>
                ),
              })),
            ]}
          />
        </div>
      </FilterQueryContext.Provider>
    </SingleDayContext.Provider>
  );
};
