import { Breadcrumb, Button, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo } from 'react';

import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { ChangeDetailDialog } from './change-detail-dialog';
import { EventFilterBar } from './event-filter-bar';
import { EventTable } from './event-table';
import {
  PLACEHOLDER_EVENT_TYPE_CODES,
  PLACEHOLDER_TARGET_TYPE_CODES,
  toCodeOptions,
} from './filter-options';
import {
  EMPTY_FILTERS,
  hasAnyFilter,
  readFilters,
  readPage,
  toFilterQuery,
  toSearchParams,
  type EventFilters,
} from './filters';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { defaultPeriod, toPeriodQuery, validatePeriod, type PeriodInput } from './period';
import { useAuditEventList, useFilterOptions } from './queries';

const t = messages.masterChange;

const LIST_PAGE_SIZE = 50;

export const MasterChangeScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);
  const newRevisionReasonId = useId();

  const period = useMemo<PeriodInput>(
    () => ({ from: searchParams.get('from') ?? '', to: searchParams.get('to') ?? '' }),
    [searchParams],
  );
  const filters = useMemo<EventFilters>(() => readFilters(searchParams), [searchParams]);
  const hasPeriodParams = searchParams.has('from') || searchParams.has('to');
  const page = readPage(searchParams);
  const selectedId = Number(searchParams.get('sel') ?? '') || null;

  useEffect(() => {
    if (hasPeriodParams) return;

    const seeded = defaultPeriod(new Date());

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('from', seeded.from);
        next.set('to', seeded.to);

        return next;
      },
      { replace: true },
    );
  }, [hasPeriodParams, setSearchParams]);

  const offsetMinutes = -new Date().getTimezoneOffset();

  const periodReason = validatePeriod(period);
  const periodQuery = periodReason === null ? toPeriodQuery(period, offsetMinutes) : null;
  const listQuery =
    periodQuery === null
      ? null
      : {
          ...periodQuery,
          ...toFilterQuery(filters),
          ...(page > 1 ? { page } : {}),
          ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
        };

  const list = useAuditEventList(listQuery);
  const rows = list.data?.items ?? [];
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const needsOptionQuery = hasAnyFilter(filters) || page > 1;
  const options = useFilterOptions(needsOptionQuery ? periodQuery : null);
  const optionRows = needsOptionQuery ? options.rows : rows;

  const applyQuery = (nextPeriod: PeriodInput, nextFilters: EventFilters, nextPage = 1) => {
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextPage));
  };

  const selectedRow = rows.find((row) => row.auditEventId === selectedId) ?? null;

  const openDiff = (id: number) => {
    const next = toSearchParams(period, filters, page);
    next.set('sel', String(id));
    setSearchParams(next);
  };

  const closeDiff = () => {
    setSearchParams(toSearchParams(period, filters, page));
  };

  useEffect(() => {
    if (selectedId === null) return;
    if (list.data === undefined) return;
    if (list.data.items.some((row) => row.auditEventId === selectedId)) return;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('sel');

        return next;
      },
      { replace: true },
    );
  }, [selectedId, list.data, setSearchParams]);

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
        actions={
          <div className="field-cell">
            <Button variant="outlined" disabled aria-describedby={newRevisionReasonId}>
              {t.actions.newRevision}
            </Button>
            <span id={newRevisionReasonId} className="field-note">
              {t.reasons.newRevisionElsewhere}
            </span>
          </div>
        }
      />

      {list.isError && <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />}

      <section className="pane" aria-label={t.title}>
        <EventFilterBar
          appliedPeriod={period}
          appliedFilters={filters}
          targetTypeOptions={toCodeOptions(
            PLACEHOLDER_TARGET_TYPE_CODES,
            optionRows,
            (row) => row.targetTypeCode,
            filters.targetType,
          )}
          eventTypeOptions={toCodeOptions(
            PLACEHOLDER_EVENT_TYPE_CODES,
            optionRows,
            (row) => row.eventTypeCode,
            filters.eventType,
          )}
          onSearch={(nextPeriod, nextFilters) => {
            applyQuery(nextPeriod, nextFilters);
          }}
          onRemoveFilter={(key) => {
            applyQuery(period, { ...filters, [key]: '' });
          }}
          onReset={() => {
            applyQuery(defaultPeriod(new Date()), EMPTY_FILTERS);
          }}
        />

        {!list.isError && (
          <>
            <EventTable
              rows={rows}
              isLoading={listQuery !== null && list.isPending}
              hasPeriod={listQuery !== null}
              isBeyondLast={pageView.isBeyondLast}
              onFirstPage={() => {
                applyQuery(period, filters);
              }}
              onOpenDiff={openDiff}
            />
            {listQuery !== null && !list.isPending && (
              <PageNav
                view={pageView}
                onChange={(nextPage) => {
                  applyQuery(period, filters, nextPage);
                }}
                sizes={PAGE_SIZES}
                onChangeSize={changePageSize}
              />
            )}
          </>
        )}
      </section>

      <ChangeDetailDialog row={selectedRow} onClose={closeDiff} />
    </>
  );
};
