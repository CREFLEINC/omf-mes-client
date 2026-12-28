import {
  Button,
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ListTable } from '../../patterns/list-table';
import { useFitToViewport } from '../../patterns/po-board';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { ErpFilterActions } from '../erp-item/erp-data-parts';
import {
  type SelectOption,
  useDepartmentOptions,
  usePlantOptions,
  useWorkerList,
  type Worker,
  type WorkerListQuery,
} from './queries';

const t = messages.erpEmployee;
const employmentStatusNames = messages.commonCode.worker.values.status;

const orEmpty = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : String(value);

const activeLabel = (isActive: boolean): string => (isActive ? t.values.active : t.values.inactive);

const CutText = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const ActiveChip = ({ isActive }: { isActive: boolean }) => (
  <Chip variant="status" size="sm" status={isActive ? 'success' : 'idle'}>
    {activeLabel(isActive)}
  </Chip>
);

interface Filters {
  q: string;
  plantId: string;
  departmentId: string;
  includeInactive: boolean;
}

const EMPTY_FILTERS: Filters = { q: '', plantId: '', departmentId: '', includeInactive: false };

const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page') ?? '');
  return Number.isInteger(page) && page > 1 ? page : 1;
};

const readSize = (params: URLSearchParams): PageSize | null => {
  const size = Number(params.get('size') ?? '');
  return PAGE_SIZES.find((option) => option === size) ?? null;
};

const toSearchParams = (filters: Filters, page = 1, size: PageSize | null = null) => {
  const next = new URLSearchParams();
  if (filters.q !== '') next.set('q', filters.q);
  if (filters.plantId !== '') next.set('plant', filters.plantId);
  if (filters.departmentId !== '') next.set('dept', filters.departmentId);
  if (filters.includeInactive) next.set('inactive', '1');
  if (page > 1) next.set('page', String(page));
  if (size !== null) next.set('size', String(size));
  return next;
};

const toListQuery = (filters: Filters, page: number, size: PageSize | null): WorkerListQuery => ({
  ...(filters.q !== '' ? { q: filters.q } : {}),
  ...(filters.plantId !== '' ? { plantId: Number(filters.plantId) } : {}),
  ...(filters.departmentId !== '' ? { departmentId: Number(filters.departmentId) } : {}),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  size: size ?? DEFAULT_PAGE_SIZE,
});

interface FilterBarProps {
  applied: Filters;
  plantOptions: SelectOption[];
  departmentOptions: SelectOption[];
  onSearch: (filters: Filters) => void;
  onReset: () => void;
}

const FilterBar = ({
  applied,
  plantOptions,
  departmentOptions,
  onSearch,
  onReset,
}: FilterBarProps) => {
  const [draft, setDraft] = useState<Filters>(applied);
  const searchRef = useFitPlaceholderWidth(t.fields.qPlaceholder);
  const plantId = useId();
  const departmentId = useId();
  const { q, includeInactive } = applied;
  const appliedPlant = applied.plantId;
  const appliedDepartment = applied.departmentId;

  useEffect(() => {
    setDraft({ q, plantId: appliedPlant, departmentId: appliedDepartment, includeInactive });
  }, [q, appliedPlant, appliedDepartment, includeInactive]);

  const reset = (): void => {
    setDraft(EMPTY_FILTERS);
    onReset();
  };

  const isChanged = hasChangedFilters(EMPTY_FILTERS, draft, applied);

  return (
    <form
      className="filter-bar erp-data-filter-row"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch({ ...draft, q: draft.q.trim() });
      }}
    >
      <div className="field-cell">
        <label className="field-label" htmlFor={plantId}>
          {t.fields.plant}
        </label>
        <Select
          id={plantId}
          options={[{ value: '', label: t.filters.allPlants }, ...plantOptions]}
          value={draft.plantId}
          onChange={(value) => {
            setDraft((prev) => ({ ...prev, plantId: value }));
          }}
        />
      </div>
      <div className="field-cell">
        <label className="field-label" htmlFor={departmentId}>
          {t.fields.department}
        </label>
        <Select
          id={departmentId}
          options={[{ value: '', label: t.filters.allDepartments }, ...departmentOptions]}
          value={draft.departmentId}
          onChange={(value) => {
            setDraft((prev) => ({ ...prev, departmentId: value }));
          }}
        />
      </div>
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        containerClassName={FIT_PLACEHOLDER_CLASS}
        label={t.fields.q}
        placeholder={t.fields.qPlaceholder}
        ref={searchRef}
        value={draft.q}
        onChange={(event) => {
          setDraft((prev) => ({ ...prev, q: event.target.value }));
        }}
      />
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={draft.includeInactive}
          onChange={(event) => {
            const { checked } = event.target;
            setDraft((prev) => ({ ...prev, includeInactive: checked }));
          }}
        >
          {t.fields.includeInactive}
        </Checkbox>
      </div>
      <ErpFilterActions onReset={reset} showReset={isChanged} />
    </form>
  );
};

const EMPTY_ROWS: Worker[] = [];

export const ErpEmployeeScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { splitRef, aboveRef } = useFitToViewport();

  const filters: Filters = {
    q: searchParams.get('q') ?? '',
    plantId: searchParams.get('plant') ?? '',
    departmentId: searchParams.get('dept') ?? '',
    includeInactive: searchParams.get('inactive') === '1',
  };
  const page = readPage(searchParams);
  const size = readSize(searchParams);

  const list = useWorkerList(toListQuery(filters, page, size));
  const plantOptions = usePlantOptions();
  const departmentOptions = useDepartmentOptions();
  const rows = list.data?.items ?? EMPTY_ROWS;
  const meta = list.data?.page ?? { page, size: size ?? 0, total: 0 };

  const shownPage = meta.page > 0 ? meta.page : 1;
  const totalPages = Math.ceil(meta.total / (meta.size > 0 ? meta.size : 1));
  const isBeyondLast = meta.total > 0 && shownPage > totalPages;

  const applyQuery = (nextFilters: Filters, nextPage = 1, nextSize = size) => {
    setSearchParams(toSearchParams(nextFilters, nextPage, nextSize));
  };

  const columns: Column<Worker>[] = [
    {
      key: 'workerNo',
      header: t.table.workerNo,
      width: '120px',
      align: 'center',
      render: (row) => <CutText text={row.workerNo} />,
    },
    {
      key: 'workerName',
      header: t.table.workerName,
      width: '160px',
      align: 'center',
      render: (row) => <CutText text={row.workerName} />,
    },
    { key: 'businessUnitId', header: t.table.businessUnitId, width: '72px', align: 'center' },
    { key: 'plantId', header: t.table.plantId, width: '72px', align: 'center' },
    {
      key: 'departmentId',
      header: t.table.departmentId,
      width: '72px',
      align: 'center',
      render: (row) => orEmpty(row.departmentId),
    },
    {
      key: 'statusCode',
      header: t.table.statusCode,
      width: '96px',
      align: 'center',
      render: (row) => employmentStatusNames[row.statusCode] ?? row.statusCode,
    },
    {
      key: 'isActive',
      header: t.table.isActive,
      width: '96px',
      align: 'center',
      render: (row) => <ActiveChip isActive={row.isActive} />,
    },
  ];

  const emptySlot = isBeyondLast ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.beyondLastTitle}
      action={
        <Button
          variant="outlined"
          onClick={() => {
            applyQuery(filters);
          }}
        >
          {t.actions.goFirstPage}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.noResultTitle} />
  );

  return (
    <div className="list-detail-workspace">
      <section
        ref={aboveRef}
        className="pane po-board-filter list-detail-filter"
        aria-label={t.panes.filter}
      >
        <FilterBar
          applied={filters}
          plantOptions={plantOptions}
          departmentOptions={departmentOptions}
          onSearch={(next) => {
            applyQuery(next);
          }}
          onReset={() => {
            applyQuery(EMPTY_FILTERS);
          }}
        />
      </section>
      <div ref={splitRef} className="po-board-split list-detail-split erp-data-list-only-split">
        <section className="pane list-detail-list" aria-label={t.panes.list}>
          <div className="po-board-list-head">
            <h2 className="pane-title">{t.panes.list}</h2>
            {list.data !== undefined && (
              <span className="po-board-list-count">
                {messages.common.paneList.count(list.data.page.total)}
              </span>
            )}
          </div>
          {list.isError ? (
            <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
          ) : list.isPending ? (
            <div role="status" aria-label={t.loading.list}>
              <SkeletonText lines={3} />
            </div>
          ) : (
            <>
              <ListTable
                label={t.panes.list}
                storageKey="omf-mes:erp-employee:columns:workers"
                scrollX={false}
                columns={columns}
                rows={rows}
                getRowId={(row) => String(row.workerId)}
                empty={emptySlot}
              />
              <PageNav
                meta={meta}
                buttonSize="md"
                onChangePage={(nextPage) => {
                  applyQuery(filters, nextPage);
                }}
                onChangeSize={(nextSize) => {
                  applyQuery(filters, 1, nextSize);
                }}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
};
