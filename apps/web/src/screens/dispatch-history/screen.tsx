import { AlertBanner, Button, EmptyState, Icon, Skeleton, type SelectItems } from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { handoverTypeName, useHandoverAlertTypes } from '../../patterns/handover-alert-types';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { PageNav } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { ErpDetailFields, type ErpDetailField } from '../erp-item/erp-data-parts';

import { Select } from '../../patterns/select';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { DeliveryTable, toDeliveryView } from './delivery-table';
import { DispatchTable, resultLabel } from './dispatch-table';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  readPeriod,
  readSelected,
  toFilterQuery,
  toSearchParams,
  type DispatchFilters,
} from './filters';
import { defaultPeriod, toPeriodQuery, validatePeriod, type PeriodInput } from './period';
import { PAGE_SIZE, useDeliveries, useDepartments, useDispatches, useEvents } from './queries';
import './layout.css';

const t = messages.dispatchHistory;
const w = t.workspace;

export const DispatchHistoryScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize, pageSizes } =
    usePageSizeSearchParams(PAGE_SIZE);
  const fieldId = useId();
  const more = useFilterMore();
  const periodReasonId = `${fieldId}-period-reason`;
  const applied = readPeriod(searchParams);
  const appliedFilters = readFilters(searchParams);
  const page = readPage(searchParams);
  const selected = readSelected(searchParams);
  const hasPeriod = searchParams.has('from') || searchParams.has('to');

  const [period, setPeriod] = useState<PeriodInput>(applied);
  const [filters, setFilters] = useState<DispatchFilters>(appliedFilters);
  const [deliveryStatus, setDeliveryStatus] = useState('');

  useEffect(() => {
    if (hasPeriod) return;
    const seeded = defaultPeriod(new Date());
    setPeriod(seeded);
    setSearchParams((prev) => toSearchParams(seeded, readFilters(prev)), { replace: true });
  }, [hasPeriod, setSearchParams]);

  const periodReason = validatePeriod(applied);
  const periodQuery =
    periodReason === null && hasPeriod
      ? toPeriodQuery(applied, -new Date().getTimezoneOffset())
      : null;
  const query =
    periodQuery !== null
      ? {
          ...periodQuery,
          ...toFilterQuery(appliedFilters),
          page,
          size: pageSize,
        }
      : null;

  const dispatches = useDispatches(query);
  const deliveries = useDeliveries(selected, periodQuery);
  const events = useEvents();
  const handoverTypes = useHandoverAlertTypes();
  const departments = useDepartments();

  const eventName = (code: string): string => {
    const handover = handoverTypes.data?.find((type) => type.alertTypeCode === code);
    if (handover !== undefined) return handoverTypeName(handover, code);
    const name = events.data?.find((event) => event.eventCode === code)?.eventName ?? '';
    return name.trim() === '' ? code : name;
  };

  const eventOptions = (events.data ?? []).map((event) => ({
    value: event.eventCode,
    label: eventName(event.eventCode),
  }));
  const handoverOptions = (handoverTypes.data ?? []).map((type) => ({
    value: type.alertTypeCode,
    label: eventName(type.alertTypeCode),
  }));

  const draftReason = validatePeriod(period);
  const search = (): void => {
    if (draftReason !== null) return;
    setSearchParams(toSearchParams(period, filters));
  };

  const reset = (): void => {
    const seeded = defaultPeriod(new Date());
    setPeriod(seeded);
    setFilters(EMPTY_FILTERS);
    setSearchParams(toSearchParams(seeded, EMPTY_FILTERS));
  };

  const isChanged = hasChangedFilters(
    { ...defaultPeriod(new Date()), ...EMPTY_FILTERS },
    { ...period, ...filters },
    { ...applied, ...appliedFilters },
  );

  const go = (nextPage: number, nextSelected: number | null): void => {
    setSearchParams(toSearchParams(applied, appliedFilters, nextPage, nextSelected));
  };

  const departmentOptions = (departments.data ?? []).map((item) => ({
    value: String(item.departmentId),
    label: named(item.departmentName, item.departmentCode),
  }));

  const hiddenChips =
    appliedFilters.department === ''
      ? []
      : [
          {
            key: 'department' as const,
            label: t.filters.chipDepartment(
              departmentOptions.find((option) => option.value === appliedFilters.department)
                ?.label ?? appliedFilters.department,
            ),
            removeLabel: messages.common.filterMore.remove(t.filters.department),
          },
        ];

  const removeDepartment = (): void => {
    setFilters((prev) => ({ ...prev, department: '' }));
    setSearchParams(toSearchParams(applied, { ...appliedFilters, department: '' }));
  };

  const selectField = (
    key: string,
    label: string,
    value: string,
    options: SelectItems,
    onChange: (value: string) => void,
  ): ReactNode => (
    <div className="field-cell wide-select">
      <label className="field-label" htmlFor={`${fieldId}-${key}`}>
        {label}
      </label>
      <Select
        id={`${fieldId}-${key}`}
        value={value}
        placeholder={t.filters.all}
        options={[{ value: '', label: t.filters.all }, ...options]}
        onChange={onChange}
      />
    </div>
  );

  const loadError = (error: unknown, onRetry: () => void): ReactNode => (
    <LoadErrorAlert error={error} onRetry={onRetry} />
  );

  const dispatchSlot = (): ReactNode => {
    if (periodReason !== null) return <AlertBanner variant="warning">{periodReason}</AlertBanner>;
    if (dispatches.isError) return loadError(dispatches.error, () => void dispatches.refetch());
    if (dispatches.data === undefined) return <Skeleton variant="rect" height="12rem" />;

    const { items, page: meta } = dispatches.data;
    return (
      <>
        <DispatchTable
          rows={items}
          selectedId={selected}
          eventName={eventName}
          onSelect={(id) => go(page, id === selected ? null : id)}
        />
        <PageNav
          meta={meta}
          buttonSize="md"
          sizes={pageSizes}
          onChangePage={(next) => go(next, null)}
          onChangeSize={(next) => changePageSize(next)}
        />
      </>
    );
  };

  const deliverySlot = (): ReactNode => {
    if (deliveries.isError) return loadError(deliveries.error, () => void deliveries.refetch());
    if (deliveries.data === undefined) return <Skeleton variant="rect" height="8rem" />;

    const rows = deliveries.data.items.filter(
      (row) => deliveryStatus === '' || toDeliveryView(row.status) === deliveryStatus,
    );
    return (
      <>
        <div className="pane po-board-filter dispatch-delivery-filter">
          <div className="filter-bar">
            {selectField(
              'deliveryStatus',
              t.filters.deliveryStatus,
              deliveryStatus,
              Object.entries(t.deliveryStatus).map(([value, label]) => ({ value, label })),
              setDeliveryStatus,
            )}
          </div>
        </div>
        <DeliveryTable rows={rows} />
      </>
    );
  };

  const selectedHead = (): { target: string; fields: ErpDetailField[] } | null => {
    const listed = dispatches.data?.items.find((item) => item.notificationEventId === selected);
    const row = listed ?? deliveries.data?.items[0];
    if (row === undefined) return null;
    const c = t.columns;
    const fields: ErpDetailField[] = [
      {
        key: 'occurredAt',
        label: c.occurredAt,
        value: formatPlantDateTime(row.occurredAt) ?? row.occurredAt,
      },
      { key: 'event', label: c.event, value: eventName(row.eventCode) },
      { key: 'department', label: c.department, value: row.departmentName ?? '—' },
      ...(listed === undefined
        ? []
        : [
            { key: 'result', label: c.result, value: resultLabel(listed) },
            {
              key: 'count',
              label: c.notificationCount,
              value: String(listed.notificationCount),
            },
            {
              key: 'zalo',
              label: c.zalo,
              value: t.zaloSummary(
                listed.zalo.sent,
                listed.zalo.failed,
                listed.zalo.pending,
                listed.zalo.expired,
                listed.zalo.skippedNoPhone,
              ),
            },
          ]),
    ];
    return { target: row.targetLabel ?? '—', fields };
  };

  const deliveryDetail = (): ReactNode => {
    if (selected === null) {
      return (
        <EmptyState
          size="sm"
          className="users-roles-pick-empty"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="send" size={20} />
            </span>
          }
          title={w.selectTitle}
          description={w.select}
        />
      );
    }
    const head = selectedHead();
    const sub = (
      <>
        <div className="erp-data-sub-head">
          <h2 className="pane-title">{t.panes.deliveries}</h2>
        </div>
        {deliverySlot()}
      </>
    );
    return (
      <div className="erp-data-detail">
        {head !== null && <ErpDetailFields title={head.target} fields={head.fields} />}
        {head === null ? (
          <div className="erp-data-sub">{sub}</div>
        ) : (
          <section className="erp-data-sub" aria-label={t.panes.deliveries}>
            {sub}
          </section>
        )}
      </div>
    );
  };

  const filter = (
    <>
      <div className="filter-bar notify-filter-row">
        <DateRangeFields
          required
          clearable
          startLabel={messages.common.startDate}
          endLabel={messages.common.endDate}
          placeholder={messages.common.selectDate}
          invalid={draftReason !== null}
          describedBy={draftReason === null ? undefined : periodReasonId}
          from={period.from}
          to={period.to}
          onChange={(from, to) => setPeriod({ from, to })}
          note={
            draftReason !== null && (
              <span id={periodReasonId} className="field-error">
                {draftReason}
              </span>
            )
          }
        />
        {selectField(
          'event',
          t.filters.eventSelect,
          filters.event,
          handoverOptions.length === 0
            ? eventOptions
            : [
                ...(eventOptions.length === 0
                  ? []
                  : [{ label: t.filters.eventGroup, options: eventOptions }]),
                { label: t.filters.handoverGroup, options: handoverOptions },
              ],
          (value) => setFilters((prev) => ({ ...prev, event: value })),
        )}
        <div className="filter-actions field-cell-unlabeled">
          <Button
            disabled={draftReason !== null}
            aria-describedby={draftReason === null ? undefined : periodReasonId}
            onClick={search}
          >
            {t.filters.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {w.clear}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen} className="dispatch-filter-more">
        <div className="filter-bar">
          {selectField(
            'department',
            t.filters.departmentSelect,
            filters.department,
            departmentOptions,
            (value) => setFilters((prev) => ({ ...prev, department: value })),
          )}
        </div>
      </div>

      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeDepartment} />
    </>
  );

  const head = selected === null ? null : selectedHead();

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:dispatch-history"
      initialRatio={0.55}
      filter={{ label: w.filter, content: filter }}
      list={{
        label: w.list,
        title: w.list,
        count: periodReason === null ? dispatches.data?.page.total : undefined,
        content: dispatchSlot(),
      }}
      detail={{
        label: selected === null ? w.selectTitle : (head?.target ?? t.panes.deliveries),
        content: deliveryDetail(),
      }}
    />
  );
};
