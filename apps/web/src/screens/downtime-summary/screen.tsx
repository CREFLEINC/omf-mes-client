import { Breadcrumb, Button, PageHeader, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { columnsOf, DistributionTable } from './distribution-table';
import { saveCsv, toCsv, type CsvColumn } from './download';
import { DowntimeFilterBar } from './downtime-filter-bar';
import {
  BUCKET_VALUES,
  EMPTY_FILTERS,
  readBucket,
  readFilters,
  readGroupBy,
  readPeriodParams,
  toFilterQuery,
  toSearchParams,
  type Bucket,
  type DowntimeFilters,
  type GroupBy,
} from './filters';
import { IntervalDialog } from './interval-dialog';
import { LoadErrorBanner } from './load-error-banner';
import {
  lookupNote,
  useEquipmentGroupOptions,
  useEquipmentOptions,
  usePlantOptions,
} from './lookups';
import { defaultPeriod, resolvePeriod, type PeriodInput } from './period';
import { useDowntimeIntervals, useDowntimeSummary, type IntervalKind } from './queries';
import { SelectField } from './select-field';
import { SummaryPanel } from './summary-panel';
import type { DistributionRow, DowntimeIntervalView, SelectOption } from './types';

const t = messages.downtimeSummary;

const EMPTY_ROWS: DistributionRow[] = [];
const EMPTY_INTERVALS: DowntimeIntervalView[] = [];

const BUCKET_LABELS: Record<Bucket, string> = {
  DAY: t.bucket.day,
  WEEK: t.bucket.week,
  MONTH: t.bucket.month,
};

const TAB_LABELS: Record<GroupBy, string> = {
  REASON: t.tabs.reason,
  EQUIPMENT: t.tabs.equipment,
  PERIOD: t.tabs.period,
};

const toReferenceId = (value: string): number | undefined =>
  value === '' ? undefined : Number(value);

export const DowntimeSummaryScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const [fallbackPeriod] = useState<PeriodInput>(() => defaultPeriod(new Date()));

  const urlPeriod = useMemo(() => readPeriodParams(searchParams), [searchParams]);
  const period: PeriodInput =
    urlPeriod.from === '' || urlPeriod.to === '' ? fallbackPeriod : urlPeriod;

  const filters = useMemo<DowntimeFilters>(() => readFilters(searchParams), [searchParams]);
  const groupBy = readGroupBy(searchParams.get('tab'));
  const bucket = readBucket(searchParams.get('bucket'));

  const [openKind, setOpenKind] = useState<IntervalKind | null>(null);

  const periodState = resolvePeriod(period);
  const filterQuery = useMemo(() => toFilterQuery(filters), [filters]);

  const summaryQuery =
    periodState.kind === 'ready'
      ? {
          ...periodState.query,
          ...filterQuery,
          groupBy,
          ...(groupBy === 'PERIOD' ? { bucket } : {}),
        }
      : null;

  const summary = useDowntimeSummary(summaryQuery);
  const view = summary.data ?? null;
  const rows = view?.rows ?? EMPTY_ROWS;

  const intervals = useDowntimeIntervals(
    openKind,
    periodState.kind === 'ready' ? periodState.query : null,
    filterQuery,
  );

  const plantId = toReferenceId(filters.plant);
  const plants = usePlantOptions();
  const equipmentGroups = useEquipmentGroupOptions(plantId);
  const equipments = useEquipmentOptions(plantId);

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
    entries.map((entry) => ({ value: entry.value, label: entry.label }));

  const apply = (
    nextPeriod: PeriodInput,
    nextFilters: DowntimeFilters,
    nextGroupBy: GroupBy,
    nextBucket: Bucket,
  ): void => {
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextGroupBy, nextBucket));
  };

  const download = (): void => {
    const columns: CsvColumn[] = columnsOf(groupBy).map((column) => ({
      header: typeof column.header === 'string' ? column.header : column.key,
      value: (row) => {
        const rendered = column.render?.(row, 0);

        return typeof rendered === 'string' ? rendered : '';
      },
    }));

    saveCsv(t.download.fileName(TAB_LABELS[groupBy], period.from, period.to), toCsv(rows, columns));
  };

  const canDownload = periodState.kind === 'ready' && !summary.isPending && rows.length > 0;
  const isSummaryVisible = summaryQuery !== null && (view !== null || summary.isPending);

  return (
    <>
      <PageHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />

      {summary.isError && (
        <LoadErrorBanner
          error={summary.error}
          onRetry={() => {
            void summary.refetch();
          }}
        />
      )}

      <section className="pane downtime-summary-pane" aria-labelledby="downtime-filters-title">
        <h2 id="downtime-filters-title" className="pane-title">
          {t.panes.filters}
        </h2>
        <DowntimeFilterBar
          appliedPeriod={period}
          appliedFilters={filters}
          defaultPeriod={fallbackPeriod}
          plantOptions={toOptions(plants.entries)}
          equipmentGroupOptions={toOptions(equipmentGroups.entries)}
          equipmentOptions={toOptions(equipments.entries)}
          plantNote={lookupNote(plants, t.filters.plant)}
          equipmentGroupNote={lookupNote(equipmentGroups, t.filters.equipmentGroup)}
          equipmentNote={lookupNote(equipments, t.filters.equipment)}
          onSearch={(nextPeriod, nextFilters) => {
            apply(nextPeriod, nextFilters, groupBy, bucket);
          }}
          onReset={() => {
            apply(fallbackPeriod, EMPTY_FILTERS, groupBy, bucket);
          }}
        />
      </section>

      {!summary.isError && (
        <>
          {isSummaryVisible && (
            <section
              className="pane downtime-summary-pane"
              aria-labelledby="downtime-summary-title"
            >
              <h2 id="downtime-summary-title" className="pane-title">
                {t.panes.summary}
              </h2>
              <SummaryPanel
                view={view}
                isLoading={summary.isPending && summaryQuery !== null}
                onOpenIntervals={setOpenKind}
              />
            </section>
          )}

          <section
            className="pane downtime-summary-pane"
            aria-labelledby="downtime-distribution-title"
          >
            <h2 id="downtime-distribution-title" className="pane-title">
              {t.panes.detail}
            </h2>
            <Tabs
              aria-label={t.panes.detail}
              value={groupBy}
              onChange={(value) => {
                apply(period, filters, readGroupBy(value), bucket);
              }}
              items={[
                { value: 'REASON', label: TAB_LABELS.REASON, content: null },
                { value: 'EQUIPMENT', label: TAB_LABELS.EQUIPMENT, content: null },
                { value: 'PERIOD', label: TAB_LABELS.PERIOD, content: null },
              ]}
            />

            {groupBy === 'PERIOD' && (
              <div className="filter-bar downtime-summary-bucket-filter">
                <SelectField
                  label={t.bucket.label}
                  options={BUCKET_VALUES.map((value) => ({
                    value,
                    label: BUCKET_LABELS[value],
                  }))}
                  value={bucket}
                  onChange={(value) => {
                    apply(period, filters, groupBy, readBucket(value));
                  }}
                />
              </div>
            )}

            <DistributionTable
              rows={rows}
              groupBy={groupBy}
              isLoading={summary.isPending && summaryQuery !== null}
              hasQuery={summaryQuery !== null}
            />

            <div className="form-actions">
              <Button variant="outlined" onClick={download} disabled={!canDownload}>
                {t.filters.download}
              </Button>
            </div>
            <p className="pane-lead">{canDownload ? t.download.note : t.download.disabled}</p>
          </section>
        </>
      )}

      <IntervalDialog
        kind={openKind}
        isScopeNarrowed={filters.plant !== '' || filters.equipmentGroup !== ''}
        rows={intervals.data?.items ?? EMPTY_INTERVALS}
        isLoading={intervals.isPending && openKind !== null}
        isError={intervals.isError}
        error={intervals.error}
        onRetry={() => {
          void intervals.refetch();
        }}
        onClose={() => {
          setOpenKind(null);
        }}
      />
    </>
  );
};
