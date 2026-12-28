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
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useClientPage } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import {
  ERP_DATA_ORIENTATION_KEY,
  ErpDetailGrid,
  ErpFilterActions,
  ErpPickEmpty,
} from '../erp-item/erp-data-parts';
import { isErpCodeGroup } from './erp-groups';
import {
  type CodeGroup,
  type CodeValue,
  type CodeValueListQuery,
  useCodeValues,
  useErpCodeGroups,
} from './queries';
import { localName } from '../../patterns/master-name';

const t = messages.erpCommonCode;

const orEmpty = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.display.empty : String(value);

const activeLabel = (isActive: boolean): string =>
  isActive ? t.display.active : t.display.inactive;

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

interface ValueFilters {
  q: string;
  includeInactive: boolean;
}

const EMPTY_FILTERS: ValueFilters = { q: '', includeInactive: false };

const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page') ?? '');
  return Number.isInteger(page) && page > 1 ? page : 1;
};

const readSize = (params: URLSearchParams): PageSize | null => {
  const size = Number(params.get('size') ?? '');
  return PAGE_SIZES.find((option) => option === size) ?? null;
};

const readGroup = (params: URLSearchParams): string | null => {
  const group = params.get('group') ?? '';
  return isErpCodeGroup(group) ? group : null;
};

const toSearchParams = (
  group: string | null,
  filters: ValueFilters,
  page = 1,
  size: PageSize | null = null,
) => {
  const next = new URLSearchParams();
  if (group !== null) next.set('group', group);
  if (filters.q !== '') next.set('q', filters.q);
  if (filters.includeInactive) next.set('inactive', '1');
  if (page > 1) next.set('page', String(page));
  if (size !== null) next.set('size', String(size));
  return next;
};

const toValueQuery = (
  group: string | null,
  filters: ValueFilters,
  page: number,
  size: PageSize | null,
): CodeValueListQuery | null =>
  group === null
    ? null
    : {
        codeGroupCode: group,
        ...(filters.q !== '' ? { q: filters.q } : {}),
        ...(filters.includeInactive ? { includeInactive: true } : {}),
        ...(page > 1 ? { page } : {}),
        size: size ?? DEFAULT_PAGE_SIZE,
      };

interface FilterBarProps {
  applied: ValueFilters;
  onSearch: (filters: ValueFilters) => void;
  onReset: () => void;
}

const FilterBar = ({ applied, onSearch, onReset }: FilterBarProps) => {
  const [draft, setDraft] = useState<ValueFilters>(applied);
  const { q, includeInactive } = applied;

  useEffect(() => {
    setDraft({ q, includeInactive });
  }, [q, includeInactive]);

  const reset = (): void => {
    setDraft(EMPTY_FILTERS);
    onReset();
  };

  const isChanged = hasChangedFilters(EMPTY_FILTERS, draft, applied);
  const qRef = useFitPlaceholderWidth(t.fields.qPlaceholder);

  return (
    <form
      className="filter-bar erp-data-filter-row"
      aria-label={t.values.filterLabel}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch({ ...draft, q: draft.q.trim() });
      }}
    >
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        containerClassName={FIT_PLACEHOLDER_CLASS}
        label={t.fields.q}
        placeholder={t.fields.qPlaceholder}
        ref={qRef}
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

interface ValuesSectionProps {
  group: string;
  groupName: string;
  filters: ValueFilters;
  page: number;
  size: PageSize | null;
  onApply: (filters: ValueFilters, page?: number, size?: PageSize | null) => void;
}

const ValuesSection = ({ group, groupName, filters, page, size, onApply }: ValuesSectionProps) => {
  const values = useCodeValues(toValueQuery(group, filters, page, size));
  const rows = values.data?.items ?? [];
  const meta = values.data?.page ?? { page, size: size ?? 0, total: 0 };

  const shownPage = meta.page > 0 ? meta.page : 1;
  const totalPages = Math.ceil(meta.total / (meta.size > 0 ? meta.size : 1));
  const isBeyondLast = meta.total > 0 && shownPage > totalPages;

  const columns: Column<CodeValue>[] = [
    {
      key: 'code',
      header: t.values.code,
      width: '112px',
      align: 'center',
      render: (row) => <CutText text={row.code} />,
    },
    {
      key: 'codeName',
      header: t.values.codeName,
      width: '180px',
      render: (row) => <CutText text={localName(row.codeName, row.nameVi)} />,
    },
    { key: 'displayOrder', header: t.values.displayOrder, width: '88px', align: 'center' },
    {
      key: 'effectivePeriod',
      header: t.values.effectivePeriod,
      align: 'center',
      width: '200px',
      render: (row) =>
        row.effectiveFrom == null && row.effectiveTo == null
          ? t.display.empty
          : t.values.period(orEmpty(row.effectiveFrom), orEmpty(row.effectiveTo)),
    },
    {
      key: 'isActive',
      header: t.values.isActive,
      width: '88px',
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
            onApply(filters);
          }}
        >
          {t.actions.goFirstPage}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.noValuesTitle} />
  );

  return (
    <section className="erp-data-sub" aria-label={t.values.label}>
      <div className="erp-data-sub-head">
        <h2 className="pane-title">{t.values.labelOf(groupName)}</h2>
      </div>

      <div className="pane po-board-filter erp-code-value-filter">
        <FilterBar
          applied={filters}
          onSearch={(next) => {
            onApply(next);
          }}
          onReset={() => {
            onApply(EMPTY_FILTERS);
          }}
        />
      </div>

      {values.isError ? (
        <LoadErrorBanner error={values.error} onRetry={() => void values.refetch()} />
      ) : values.isPending ? (
        <div role="status" aria-label={t.loading.values}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          <ListTable
            label={t.values.labelOf(groupName)}
            storageKey="omf-mes:erp-common-code:columns:values"
            scrollX={false}
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.codeValueId)}
            empty={emptySlot}
          />
          <PageNav
            meta={meta}
            buttonSize="md"
            onChangePage={(nextPage) => {
              onApply(filters, nextPage);
            }}
            onChangeSize={(nextSize) => {
              onApply(filters, 1, nextSize);
            }}
          />
        </>
      )}
    </section>
  );
};

const NO_GROUPS: CodeGroup[] = [];

const matchesGroup = (row: CodeGroup, q: string): boolean => {
  const needle = q.trim().toLowerCase();
  return (
    needle === '' ||
    row.groupCode.toLowerCase().includes(needle) ||
    row.groupName.toLowerCase().includes(needle)
  );
};

export const ErpCommonCodeScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [groupSearch, setGroupSearch] = useState('');
  const searchRef = useFitPlaceholderWidth(t.fields.groupSearchPlaceholder);
  const [appliedGroupSearch, setAppliedGroupSearch] = useState('');

  const group = readGroup(searchParams);
  const filters: ValueFilters = {
    q: searchParams.get('q') ?? '',
    includeInactive: searchParams.get('inactive') === '1',
  };
  const page = readPage(searchParams);
  const size = readSize(searchParams);

  const groups = useErpCodeGroups();
  const allGroups = groups.data ?? NO_GROUPS;
  const shownGroups = allGroups.filter((row) => matchesGroup(row, appliedGroupSearch));
  const groupPage = useClientPage(shownGroups);
  const selected = allGroups.find((row) => row.groupCode === group) ?? null;

  const groupColumns: Column<CodeGroup>[] = [
    {
      key: 'groupCode',
      header: t.groups.groupCode,
      width: '128px',
      align: 'center',
      render: (row) => <CutText text={row.groupCode} />,
    },
    {
      key: 'groupName',
      header: t.groups.groupName,
      width: '160px',
      render: (row) => <CutText text={messages.codeGroupNames[row.groupCode] ?? row.groupName} />,
    },
    {
      key: 'isActive',
      header: t.groups.isActive,
      width: '88px',
      align: 'center',
      render: (row) => <ActiveChip isActive={row.isActive} />,
    },
  ];

  return (
    <ListDetailWorkspace
      storageKey="omf-mes:erp-common-code"
      orientationKey={ERP_DATA_ORIENTATION_KEY}
      filter={{
        label: t.panes.filter,
        content: (
          <form
            className="filter-bar erp-data-filter-row"
            onSubmit={(event) => {
              event.preventDefault();
              setAppliedGroupSearch(groupSearch.trim());
            }}
          >
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              containerClassName={FIT_PLACEHOLDER_CLASS}
              label={t.fields.groupSearch}
              placeholder={t.fields.groupSearchPlaceholder}
              ref={searchRef}
              value={groupSearch}
              onChange={(event) => {
                setGroupSearch(event.target.value);
              }}
            />
            <ErpFilterActions
              showReset={hasChangedFilters(
                { q: '' },
                { q: groupSearch },
                { q: appliedGroupSearch },
              )}
              onReset={() => {
                setGroupSearch('');
                setAppliedGroupSearch('');
              }}
            />
          </form>
        ),
      }}
      list={{
        label: t.groups.label,
        title: t.groups.label,
        count: groups.data === undefined ? undefined : shownGroups.length,
        content: (
          <>
            {groups.isError ? (
              <LoadErrorBanner error={groups.error} onRetry={() => void groups.refetch()} />
            ) : groups.isPending ? (
              <div role="status" aria-label={t.loading.groups}>
                <SkeletonText lines={3} />
              </div>
            ) : (
              <>
                <ListTable
                  label={t.groups.label}
                  storageKey="omf-mes:erp-common-code:columns:groups"
                  scrollX={false}
                  columns={groupColumns}
                  rows={groupPage.rows}
                  getRowId={(row) => row.groupCode}
                  pick={{
                    currentId: group,
                    onPick: (row) => {
                      setSearchParams(toSearchParams(row.groupCode, EMPTY_FILTERS, 1, size));
                    },
                    onUnpick: () => {
                      setSearchParams(toSearchParams(null, EMPTY_FILTERS, 1, size));
                    },
                  }}
                  empty={
                    <EmptyState
                      size="sm"
                      live
                      title={allGroups.length === 0 ? t.empty.noGroupsTitle : t.empty.noMatchTitle}
                    />
                  }
                />
                <PageNav {...groupPage.nav} buttonSize="md" />
              </>
            )}
          </>
        ),
      }}
      detail={{
        label: t.panes.detail,
        content:
          group === null ? (
            <ErpPickEmpty
              icon="list_alt"
              title={t.empty.pickTitle}
              description={t.empty.pickDescription}
            />
          ) : (
            <div className="erp-data-detail erp-data-detail-fill">
              <ErpDetailGrid
                title={t.panes.detail}
                fields={[
                  {
                    key: 'groupName',
                    label: t.groups.groupName,
                    value: orEmpty(
                      selected == null
                        ? undefined
                        : (messages.codeGroupNames[selected.groupCode] ?? selected.groupName),
                    ),
                  },
                  { key: 'groupCode', label: t.groups.groupCode, value: group },
                  {
                    key: 'description',
                    label: t.groups.description,
                    value: orEmpty(selected?.description),
                  },
                  {
                    key: 'isActive',
                    label: t.groups.isActive,
                    value:
                      selected === null ? (
                        t.display.empty
                      ) : (
                        <ActiveChip isActive={selected.isActive} />
                      ),
                  },
                ]}
              />
              <ValuesSection
                group={group}
                groupName={
                  selected == null
                    ? group
                    : (messages.codeGroupNames[selected.groupCode] ?? selected.groupName)
                }
                filters={filters}
                page={page}
                size={size}
                onApply={(next, nextPage = 1, nextSize = size) => {
                  setSearchParams(toSearchParams(group, next, nextPage, nextSize));
                }}
              />
            </div>
          ),
      }}
    />
  );
};
