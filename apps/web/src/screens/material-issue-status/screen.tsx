import {
  Breadcrumb,
  Button,
  Checkbox,
  Chip,
  DatePicker,
  EmptyState,
  Icon,
  Skeleton,
  Switch,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Column } from '@crefle/web-ui';
import { useSearchParams } from 'react-router';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { CheckFilter } from '../../patterns/check-filter';
import { useColumnWidths } from '../../patterns/column-resize';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListEmptyRow } from '../../patterns/list-empty';
import { ListAddButton } from '../../patterns/po-board';
import { PageNav } from '../../patterns/page-nav';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { ScreenHeader } from '../../patterns/screen-header';
import { Select } from '../../patterns/select';
import { MaterialIssueRequestForm, readPrefill } from '../material-issue-request/screen';
import { DetailPanel } from './detail-panel';
import { ReleaseSwitch, releaseRowNote } from './release-switch';
import {
  EMPTY_FILTERS,
  nextSort,
  sortOf,
  type SortColumn,
  readFilters,
  readSelectedId,
  toSearchParams,
  type StatusFilters,
} from './filters';
import {
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  statusKeys,
  usePlants,
  useRequestList,
  useWarehouseOptions,
  useReleaseSetting,
} from './queries';
import {
  DISPLAY_STATUSES,
  formatDay,
  formatQty,
  isReleaseFailed,
  requestShortage,
  STATUS_TONE,
  statusLabel,
} from './status';
import type { MaterialIssueRequestView } from './api-types';
import { LoadErrorAlert } from '../../patterns/load-error-banner';

const t = messages.materialIssueStatus;

type SortTexts = { toDesc: string; toAsc: string; toNone: string };

const FORM_KEYS = ['new', 'wo', 'woNo', 'item', 'qty', 'reason', 'src'] as const;

const isFormOpen = (params: URLSearchParams): boolean =>
  params.get('new') === '1' || params.has('wo');

const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page'));
  return Number.isInteger(page) && page > 1 ? page : 1;
};

const readPageSize = (params: URLSearchParams): number =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get('size')) ?? PAGE_SIZE;

interface PlanGroup {
  key: string;
  title: string;
  rows: MaterialIssueRequestView[];
}

const groupByPlan = (rows: readonly MaterialIssueRequestView[]): PlanGroup[] => {
  const groups = new Map<string, PlanGroup>();
  for (const row of rows) {
    const key =
      row.productionPlanId === null || row.productionPlanId === undefined
        ? ''
        : String(row.productionPlanId);
    const title =
      key === ''
        ? t.planGroup.none
        : t.planGroup.title(row.productionPlanNo ?? String(row.productionPlanId));
    const group = groups.get(key) ?? { key, title, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) =>
    left.key === '' ? 1 : right.key === '' ? -1 : left.title.localeCompare(right.title),
  );
};

type HiddenFilterKey = 'plant' | 'warehouse' | 'shortageOnly' | 'failedOnly' | 'groupByPlan';

export interface MaterialIssueStatusScreenProps {
  canCreate?: boolean;
  canToggleRelease?: boolean;
}

export const MaterialIssueStatusScreen = ({
  canCreate = true,
  canToggleRelease = true,
}: MaterialIssueStatusScreenProps) => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const formOpen = canCreate && isFormOpen(searchParams);
  const formKey = FORM_KEYS.map((key) => searchParams.get(key) ?? '').join('|');
  const applied = readFilters(searchParams);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedId = readSelectedId(searchParams);

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === applied.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const filters: StatusFilters = {
    ...applied,
    plant: plantId === null ? '' : String(plantId),
  };

  const [draft, setDraft] = useState<StatusFilters>(filters);
  const [draftSource, setDraftSource] = useState(searchParams.toString());
  if (draftSource !== searchParams.toString()) {
    setDraftSource(searchParams.toString());
    setDraft(filters);
  }

  const more = useFilterMore();

  const list = useRequestList(filters, page, pageSize, plantId !== null);
  const warehouses = useWarehouseOptions(plantId);
  const releaseSetting = useReleaseSetting(plantId);

  const go = (next: StatusFilters, nextPage = 1, id?: number, nextSize = pageSize): void => {
    const params = toSearchParams(next, nextPage, nextSize);
    if (id !== undefined) params.set('id', String(id));
    for (const key of FORM_KEYS) {
      const value = searchParams.get(key);
      if (value !== null) params.set(key, value);
    }
    setSearchParams(params);
  };

  const search = (): void => {
    go({ ...draft, plant: draft.plant === '' ? filters.plant : draft.plant });
  };

  const select = (id: number | null): void => {
    const params = new URLSearchParams(searchParams);
    for (const key of FORM_KEYS) params.delete(key);
    if (id === null) params.delete('id');
    else params.set('id', String(id));
    setSearchParams(params);
  };

  const openForm = (): void => {
    const params = new URLSearchParams(searchParams);
    for (const key of FORM_KEYS) params.delete(key);
    params.delete('id');
    params.set('new', '1');
    setSearchParams(params);
  };

  const closeForm = (): void => {
    const params = new URLSearchParams(searchParams);
    for (const key of FORM_KEYS) params.delete(key);
    setSearchParams(params);
  };

  const resetFilters: StatusFilters = { ...EMPTY_FILTERS, plant: filters.plant };
  const sortBy = (column: SortColumn): void => {
    go({ ...filters, sort: nextSort(filters.sort, column) });
  };
  const sortHeader = (column: SortColumn, label: string, texts: SortTexts): ReactNode => {
    const direction = sortOf(filters.sort, column);
    return (
      <button
        type="button"
        className="material-issue-status-sort"
        aria-label={
          direction === 'none'
            ? texts.toDesc
            : direction === 'descending'
              ? texts.toAsc
              : texts.toNone
        }
        onClick={() => sortBy(column)}
      >
        {label}
        <Icon
          name={
            direction === 'descending'
              ? 'arrow_downward'
              : direction === 'ascending'
                ? 'arrow_upward'
                : 'unfold_more'
          }
          size={16}
        />
      </button>
    );
  };
  const listColumns = useColumnWidths<MaterialIssueRequestView>(
    'omf-mes:material-issue-status:columns:list',
    [
      { key: 'status', header: t.columns.status, width: '96px', align: 'center' },
      { key: 'requestNo', header: t.columns.requestNo, width: '184px' },
      {
        key: 'issueWorkDate',
        header: sortHeader('wd', t.columns.issueWorkDate, t.sort.issueWorkDate),
        width: '112px',
        align: 'center',
      },
      {
        key: 'issueCompletedDate',
        header: sortHeader('cd', t.columns.issueCompletedDate, t.sort.issueCompletedDate),
        width: '112px',
        align: 'center',
      },
      { key: 'sourceWarehouse', header: t.columns.sourceWarehouse },
      { key: 'lineCount', header: t.columns.lineCount, width: '72px', align: 'end' },
      { key: 'shortage', header: t.columns.shortage, width: '112px', align: 'end' },
    ] satisfies Column<MaterialIssueRequestView>[],
  );
  const sortedAria = (key: string): 'descending' | 'ascending' | 'none' | undefined =>
    key === 'issueWorkDate'
      ? sortOf(filters.sort, 'wd')
      : key === 'issueCompletedDate'
        ? sortOf(filters.sort, 'cd')
        : undefined;
  const reset = (): void => {
    setDraft(resetFilters);
    go(resetFilters);
  };
  const isChanged = hasChangedFilters(
    resetFilters,
    { ...draft, plant: draft.plant === '' ? filters.plant : draft.plant },
    filters,
  );

  const firstPlant = plants.data?.[0];
  const plantName = plants.data?.find((plant) => plant.plantId === plantId)?.plantName;
  const warehouseName =
    warehouses.data?.find((option) => option.value === filters.warehouse)?.label ??
    filters.warehouse;
  const hiddenChips = [
    ...(firstPlant !== undefined && plantId !== firstPlant.plantId
      ? [{ key: 'plant' as const, label: t.filters.chipPlant(plantName ?? filters.plant) }]
      : []),
    ...(filters.warehouse === ''
      ? []
      : [{ key: 'warehouse' as const, label: t.filters.chipSourceWarehouse(warehouseName) }]),
    ...(filters.shortageOnly
      ? [{ key: 'shortageOnly' as const, label: t.filters.hasShortage }]
      : []),
    ...(filters.failedOnly ? [{ key: 'failedOnly' as const, label: t.filters.releaseFailed }] : []),
    ...(filters.groupByPlan ? [{ key: 'groupByPlan' as const, label: t.filters.groupByPlan }] : []),
  ];
  const removeHidden = (key: HiddenFilterKey): void => {
    switch (key) {
      case 'plant':
        go({ ...filters, plant: '', warehouse: '' });
        return;
      case 'warehouse':
        go({ ...filters, warehouse: '' });
        return;
      case 'groupByPlan':
        go({ ...filters, groupByPlan: false }, page);
        return;
      default:
        go({ ...filters, [key]: false });
    }
  };

  const filterBar = (
    <div className="material-issue-status-filters filter-field-surface">
      <div className="filter-bar material-issue-status-filter-row">
        <FilterField label={t.filters.issueWorkDate} className="filter-field-sm">
          {(id) => (
            <DatePicker
              clearable
              id={id}
              placeholder={t.filters.datePlaceholder}
              value={draft.workDate === '' ? null : draft.workDate}
              onChange={(value) => setDraft({ ...draft, workDate: value ?? '' })}
            />
          )}
        </FilterField>
        <FilterField label={t.filters.issueCompletedDate} className="filter-field-sm">
          {(id) => (
            <DatePicker
              clearable
              id={id}
              placeholder={t.filters.datePlaceholder}
              value={draft.doneDate === '' ? null : draft.doneDate}
              onChange={(value) => setDraft({ ...draft, doneDate: value ?? '' })}
            />
          )}
        </FilterField>
        <DateRangeFields
          clearable
          className="filter-field-sm"
          placeholder={t.filters.datePlaceholder}
          startLabel={t.filters.productionDateFrom}
          endLabel={t.filters.productionDateTo}
          from={draft.prodFrom}
          to={draft.prodTo}
          onChange={(prodFrom, prodTo) => setDraft({ ...draft, prodFrom, prodTo })}
        />
        <div className="field-cell filter-field-md">
          <TextField
            leadingIcon={<Icon name="search" size={18} />}
            label={t.filters.workOrder}
            placeholder={t.filters.workOrderPlaceholder}
            value={draft.q}
            onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') search();
            }}
          />
        </div>
        <div id={more.id} className="material-issue-status-filter-more" hidden={!more.isOpen}>
          <div className="filter-bar material-issue-status-filter-row">
            <FilterField label={t.filters.plant} className="filter-field-place">
              {(id) => (
                <Select
                  id={id}
                  value={draft.plant === '' ? filters.plant : draft.plant}
                  options={(plants.data ?? []).map((plant) => ({
                    value: String(plant.plantId),
                    label: plant.plantName,
                  }))}
                  onChange={(value) => setDraft({ ...draft, plant: value, warehouse: '' })}
                />
              )}
            </FilterField>
            <FilterField label={t.filters.sourceWarehouse} className="filter-field-place">
              {(id) => (
                <Select
                  id={id}
                  value={draft.warehouse}
                  options={[{ value: '', label: t.filters.all }, ...(warehouses.data ?? [])]}
                  onChange={(value) => setDraft({ ...draft, warehouse: value })}
                />
              )}
            </FilterField>
            <div className="material-issue-status-filter-check">
              <Checkbox
                checked={filters.shortageOnly}
                onChange={(event) => go({ ...filters, shortageOnly: event.target.checked })}
              >
                {t.filters.hasShortage}
              </Checkbox>
              <Checkbox
                checked={filters.failedOnly}
                onChange={(event) => go({ ...filters, failedOnly: event.target.checked })}
              >
                {t.filters.releaseFailed}
              </Checkbox>
              <Switch
                label={t.filters.groupByPlan}
                checked={filters.groupByPlan}
                onChange={(event) => go({ ...filters, groupByPlan: event.target.checked }, page)}
              />
            </div>
          </div>
        </div>
        <div className="filter-actions material-issue-status-filter-buttons">
          <Button onClick={search}>{t.filters.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.filters.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
        </div>
        {plantId !== null && releaseSetting.data !== undefined && (
          <ReleaseSwitch
            plantId={plantId}
            plantName={plantName ?? ''}
            setting={releaseSetting.data}
            canToggle={canToggleRelease}
          />
        )}
      </div>
      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeHidden} />
    </div>
  );

  const statusChecks = (
    <CheckFilter
      label={t.filters.status}
      allLabel={t.filters.all}
      options={DISPLAY_STATUSES.map((status) => ({ value: status, label: t.status[status] }))}
      selected={filters.statuses}
      onChange={(statuses) => go({ ...filters, statuses })}
    />
  );

  const row = (request: MaterialIssueRequestView, index: number): ReactNode => (
    <tr
      key={request.materialIssueRequestId}
      aria-selected={request.materialIssueRequestId === selectedId}
      data-parity={index % 2 === 0 ? 'odd' : 'even'}
    >
      <td data-align="center">
        <span className="material-issue-status-chips">
          <Chip size="sm" status={STATUS_TONE[request.displayStatus]}>
            {statusLabel(request)}
          </Chip>
          {isReleaseFailed(request) && (
            <Chip size="sm" status="error">
              {t.releaseFailed}
            </Chip>
          )}
        </span>
      </td>
      <td>
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={request.materialIssueRequestId === selectedId ? 'true' : undefined}
          onClick={() =>
            select(
              request.materialIssueRequestId === selectedId ? null : request.materialIssueRequestId,
            )
          }
        >
          {request.issueRequestNo}
        </button>
      </td>
      <td data-align="center">{formatDay(request.issueWorkDate)}</td>
      <td data-align="center">
        {request.issueCompletedDate === null || request.issueCompletedDate === undefined
          ? ''
          : formatDay(request.issueCompletedDate)}
      </td>
      <td>{request.sourceWarehouseName ?? '—'}</td>
      <td data-align="end">{String(request.lineCount)}</td>
      <td data-align="end">
        {requestShortage(request) > 0 && (
          <Chip size="sm" status="warning">
            {t.shortageChip(formatQty(requestShortage(request)))}
          </Chip>
        )}
      </td>
    </tr>
  );

  const listBody = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;
    const items = list.data.items;
    const groups: PlanGroup[] = filters.groupByPlan
      ? groupByPlan(items)
      : [{ key: 'all', title: '', rows: items }];
    const total = list.data.page.total;

    return (
      <>
        <div className="material-issue-status-list-box" style={listColumns.style}>
          <table
            className="material-issue-status-table is-resizable"
            aria-label={t.listTitle}
            {...rowPickHandlers}
          >
            <colgroup>
              {listColumns.columns.map((column) => (
                <col
                  key={column.key}
                  style={column.width === undefined ? undefined : { width: column.width }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                {listColumns.columns.map((column) => (
                  <th key={column.key} scope="col" aria-sort={sortedAria(column.key)}>
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            {items.length === 0 ? (
              <tbody>
                <ListEmptyRow
                  colSpan={listColumns.columns.length}
                  title={t.empty.title}
                  description={t.empty.description}
                />
              </tbody>
            ) : null}
            {groups.map((group) => (
              <tbody key={group.key}>
                {filters.groupByPlan && (
                  <tr className="material-issue-status-group">
                    <th scope="rowgroup" colSpan={listColumns.columns.length}>
                      <strong>{group.title}</strong>{' '}
                      <span className="field-note">
                        {t.planGroup.meta(
                          group.rows.length,
                          group.rows.filter((request) => requestShortage(request) > 0).length,
                        )}
                      </span>
                    </th>
                  </tr>
                )}
                {group.rows.map(row)}
              </tbody>
            ))}
          </table>
        </div>
        <PageNav
          meta={{ page, size: pageSize, total }}
          onChangePage={(nextPage) => go(filters, nextPage)}
          sizes={LIST_PAGE_SIZES}
          onChangeSize={(nextSize) => go(filters, 1, undefined, nextSize)}
        />
      </>
    );
  };

  const plantGate = (): ReactNode => {
    if (plants.isError) {
      return <LoadErrorAlert error={plants.error} onRetry={() => void plants.refetch()} />;
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.empty.noPlant} />;
    return null;
  };

  const listContent = (): ReactNode => {
    const gate = plantGate();
    if (gate !== null) return gate;
    return (
      <>
        {statusChecks}
        {listBody()}
      </>
    );
  };

  const detailContent = (): ReactNode => {
    if (formOpen) {
      return (
        <MaterialIssueRequestForm
          key={formKey}
          prefill={readPrefill(searchParams)}
          onClose={closeForm}
          onShowExisting={(workOrderNo) => {
            go({ ...filters, q: workOrderNo });
          }}
          onCreated={() => {
            void queryClient.invalidateQueries({ queryKey: statusKeys.all });
          }}
        />
      );
    }
    if (selectedId !== null) {
      return (
        <DetailPanel
          key={selectedId}
          requestId={selectedId}
          releaseNote={releaseRowNote(releaseSetting.data)}
        />
      );
    }
    return (
      <EmptyState size="sm" title={t.noSelection.title} description={t.noSelection.description} />
    );
  };

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[
              { label: t.breadcrumb.root },
              { label: t.breadcrumb.parent },
              { label: t.title },
            ]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      <ListDetailWorkspace
        storageKey="omf-mes:material-issue"
        filter={{
          label: t.filters.label,
          content: filterBar,
        }}
        list={{
          label: t.listTitle,
          title: t.listTitle,
          count: list.data?.page.total,
          content: listContent(),
          ...(canCreate ? { add: <ListAddButton label={t.add} onClick={openForm} /> } : {}),
        }}
        detail={{
          label: formOpen ? messages.materialIssueRequest.form.title : t.detail.label,
          className: 'material-issue-pane-detail',
          content: detailContent(),
        }}
      />
    </>
  );
};
