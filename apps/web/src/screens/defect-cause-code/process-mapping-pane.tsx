import {
  AlertBanner,
  Button,
  type Column,
  EmptyState,
  Icon,
  Radio,
  RadioGroup,
  SkeletonText,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { createIdempotencyKey, type ApiClient, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ListTable } from '../../patterns/list-table';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { defectCodeAdapter } from './adapters';
import { CodeSelect } from './code-select';
import { FoldAllHeader } from './fold-all-header';
import { defectToHierarchyCode } from './mappers';
import { mappingKeys } from './queries';
import type { HierarchyCode } from './types';

type DefectCode = components['schemas']['DefectCode'];
type DefectCodeProcess = components['schemas']['DefectCodeProcess'];
type Process = components['schemas']['Process'];
type PageMeta = components['schemas']['PageMeta'];

const t = messages.defectCauseCode;
const hub = messages.common.inspectionHub;
const EMPTY_DEFECTS: DefectCode[] = [];
const EMPTY_PROCESSES: Process[] = [];

interface ListResponse<T> {
  items: T[];
  page: PageMeta;
}

interface MappingFilters {
  processQ: string;
  q: string;
  categoryId: string;
}

const EMPTY_MAPPING_FILTERS: MappingFilters = { processQ: '', q: '', categoryId: '' };

type MappingLink = 'all' | 'linked' | 'unlinked';

interface CheckRow {
  key: string;
  role: 'group' | 'child';
  group: { id: number; code: string; name: string; children: HierarchyCode[] };
  code: HierarchyCode | null;
}

interface MappingToggle {
  defectCodeId: number;
  processId: number;
  intent: 'assign' | 'revoke';
}

interface MappingBatch {
  toggles: MappingToggle[];
}

type GroupState = 'all' | 'some' | 'none';

const toToggleResult = <T,>(result: {
  data?: T;
  error?: unknown;
  response: Response;
}): ApiCallResult<DefectCodeProcess | null> => ({
  data: (result.data as DefectCodeProcess | undefined) ?? null,
  error: result.error,
  response: result.response,
});

const assignMapping = async (
  client: ApiClient['client'],
  input: MappingToggle,
  idempotencyKey: string,
): Promise<ApiCallResult<DefectCodeProcess | null>> =>
  toToggleResult(
    await client.POST('/quality/defect-codes/{defectCodeId}/processes', {
      params: {
        path: { defectCodeId: input.defectCodeId },
        header: { 'Idempotency-Key': idempotencyKey },
      },
      body: { processId: input.processId },
    }),
  );

const revokeMapping = async (
  client: ApiClient['client'],
  input: MappingToggle,
  idempotencyKey: string,
): Promise<ApiCallResult<DefectCodeProcess | null>> =>
  toToggleResult(
    await client.DELETE('/quality/defect-codes/{defectCodeId}/processes/{processId}', {
      params: {
        path: { defectCodeId: input.defectCodeId, processId: input.processId },
        header: { 'Idempotency-Key': idempotencyKey },
      },
    }),
  );

export const ProcessMappingPane = () => {
  const { client } = useApiClient();
  const toast = useToast();

  const defectsQuery = useQuery({
    queryKey: mappingKeys.defects,
    queryFn: () =>
      fetchAllPages(
        (page, size) =>
          runRequest(() =>
            client.GET('/quality/defect-codes', {
              params: { query: { includeInactive: true, page, size } },
            }),
          ) as Promise<ListResponse<DefectCode>>,
      ),
  });
  const processesQuery = useQuery({
    queryKey: mappingKeys.processes,
    queryFn: () =>
      fetchAllPages(
        (page, size) =>
          runRequest(() =>
            client.GET('/mdm/processes', { params: { query: { page, size } } }),
          ) as Promise<ListResponse<Process>>,
      ),
  });

  const allDefects = defectsQuery.data?.items ?? EMPTY_DEFECTS;
  const defects = useMemo(
    () =>
      allDefects
        .map(defectToHierarchyCode)
        .filter((item) => item.parentId !== null && item.isActive),
    [allDefects],
  );
  const inCurrentPlant = useCurrentPlantFilter();
  const processes = useMemo(
    () =>
      (processesQuery.data?.items ?? EMPTY_PROCESSES).filter((process) =>
        inCurrentPlant(process.plantId),
      ),
    [processesQuery.data, inCurrentPlant],
  );

  const mappingQueries = useQueries({
    queries: defects.map((defect) => ({
      queryKey: mappingKeys.row(defect.id),
      queryFn: () =>
        runRequest(() =>
          client.GET('/quality/defect-codes/{defectCodeId}/processes', {
            params: { path: { defectCodeId: defect.id } },
          }),
        ),
    })),
  });

  const mappedByDefect = useMemo(
    () =>
      new Map(
        defects.map((defect, index) => [
          defect.id,
          new Set(mappingQueries[index]?.data?.items.map((mapping) => mapping.processId) ?? []),
        ]),
      ),
    [defects, mappingQueries],
  );

  const write = useMasterWrite<MappingBatch, DefectCodeProcess | null>({
    request: async ({ toggles }, headers) => {
      let last: ApiCallResult<DefectCodeProcess | null> | null = null;
      for (const [index, toggle] of toggles.entries()) {
        const key = index === 0 ? headers['Idempotency-Key'] : createIdempotencyKey();
        last =
          toggle.intent === 'assign'
            ? await assignMapping(client, toggle, key)
            : await revokeMapping(client, toggle, key);
        if (!last.response.ok) return last;
      }
      if (last === null) throw new Error('empty mapping batch');
      return last;
    },
    etagPath: null,
    invalidateKeys: [mappingKeys.all, defectCodeAdapter.keys.all],
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.mapping.saved });
    },
  });

  const categories = useMemo(
    () =>
      new Map(
        allDefects
          .map(defectToHierarchyCode)
          .filter((item) => item.parentId === null)
          .map((item) => [item.id, item]),
      ),
    [allDefects],
  );

  const processQueryId = useId();
  const categoryFieldId = useId();
  const codeFieldId = useId();
  const viewName = useId();
  const [draft, setDraft] = useState<MappingFilters>(EMPTY_MAPPING_FILTERS);
  const [applied, setApplied] = useState<MappingFilters>(EMPTY_MAPPING_FILTERS);
  const [view, setView] = useState<MappingLink>('all');
  const [folded, setFolded] = useState<ReadonlySet<number>>(() => new Set());
  const resetFilters = (): void => {
    setDraft(EMPTY_MAPPING_FILTERS);
    setApplied(EMPTY_MAPPING_FILTERS);
  };
  const isFilterChanged = hasChangedFilters(EMPTY_MAPPING_FILTERS, draft, applied);

  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open') ?? '';
  const openProcessId = /^\d+$/.test(openParam) ? Number(openParam) : null;
  const pickProcess = (processId: number | null): void => {
    const next = new URLSearchParams(searchParams);
    if (processId === null) next.delete('open');
    else next.set('open', String(processId));
    setSearchParams(next);
  };

  const processNeedle = applied.processQ.trim().toLowerCase();
  const shownProcesses =
    processNeedle === ''
      ? processes
      : processes.filter((process) =>
          `${process.processCode} ${process.processName}`.toLowerCase().includes(processNeedle),
        );
  const openProcess =
    openProcessId === null
      ? undefined
      : processes.find((process) => process.processId === openProcessId);

  const isAssigned = (defectCodeId: number, processId: number): boolean =>
    mappedByDefect.get(defectCodeId)?.has(processId) === true;
  const linkedCount = (processId: number): number =>
    defects.filter((defect) => isAssigned(defect.id, processId)).length;

  const needle = applied.q.trim().toLowerCase();
  const searchedDefects = defects.filter((defect) => {
    if (applied.categoryId !== '' && String(defect.parentId) !== applied.categoryId) return false;
    if (needle === '') return true;
    return [defect.code, defect.name, categories.get(defect.parentId ?? 0)?.name ?? '']
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });

  const firstMappingError = mappingQueries.find((query) => query.isError)?.error;
  const loadError = defectsQuery.error ?? processesQuery.error ?? firstMappingError ?? null;
  const isLoading =
    defectsQuery.isPending ||
    processesQuery.isPending ||
    mappingQueries.some((query) => query.isPending);
  const truncated =
    (defectsQuery.data !== undefined &&
      defectsQuery.data.page.total > defectsQuery.data.items.length) ||
    (processesQuery.data !== undefined &&
      processesQuery.data.page.total > processesQuery.data.items.length);

  const retry = () => {
    void defectsQuery.refetch();
    void processesQuery.refetch();
    for (const query of mappingQueries) void query.refetch();
  };

  const isBusy = write.isSaving || mappingQueries.some((query) => query.isFetching);

  const emptyIcon = (name: string): ReactNode => (
    <span className="inspection-standard-empty-icon">
      <Icon name={name} size={20} />
    </span>
  );

  const processColumns: Column<Process>[] = [
    { key: 'processName', align: 'start', header: t.mappingView.processName, width: '160px' },
    { key: 'processCode', align: 'start', header: t.mappingView.processCode, width: '140px' },
    {
      key: 'linked',
      align: 'end',
      header: t.mappingView.linkedColumn,
      width: '120px',
      render: (process) => t.mappingView.linkedOf(linkedCount(process.processId), defects.length),
    },
  ];

  const listContent = (): ReactNode => {
    if (loadError !== null) return <LoadErrorBanner error={loadError} onRetry={retry} />;
    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.mapping}>
          <SkeletonText lines={6} />
        </div>
      );
    }
    if (processes.length === 0) {
      return (
        <EmptyState
          size="sm"
          live
          icon={emptyIcon('list_alt')}
          title={t.empty.processNoneTitle}
          description={t.empty.processNoneDescription}
        />
      );
    }
    return (
      <ListTable
        label={t.mappingView.processListLabel}
        storageKey="omf-mes:defect-process-mapping:process-columns"
        className="defect-mapping-process-rows"
        scrollX={false}
        columns={processColumns}
        rows={shownProcesses}
        getRowId={(process) => String(process.processId)}
        pick={{
          columnKey: 'processName',
          label: (process) => `${process.processCode} · ${process.processName}`,
          currentId: openProcessId === null ? null : String(openProcessId),
          onPick: (process) => pickProcess(process.processId),
          onUnpick: () => pickProcess(null),
        }}
        empty={
          <EmptyState
            size="sm"
            live
            icon={emptyIcon('search_off')}
            title={t.mappingView.processNoMatchTitle}
            action={
              <Button variant="outlined" onClick={resetFilters}>
                {messages.common.reset}
              </Button>
            }
          />
        }
      />
    );
  };

  const detailContent = (): ReactNode => {
    if (openProcess === undefined || loadError !== null || isLoading) {
      return (
        <EmptyState
          size="sm"
          title={t.mappingView.pickTitle}
          description={t.mappingView.pickHint}
        />
      );
    }
    if (defects.length === 0) {
      return (
        <EmptyState
          size="sm"
          live
          icon={emptyIcon('list_alt')}
          title={t.empty.mappingNoneTitle}
          description={t.empty.mappingNoneDescription}
        />
      );
    }
    const processId = openProcess.processId;
    const shownDefects =
      view === 'all'
        ? searchedDefects
        : searchedDefects.filter(
            (defect) => isAssigned(defect.id, processId) === (view === 'linked'),
          );

    const toggle = (defectCodeId: number): void => {
      if (isBusy) return;
      write.write({
        toggles: [
          {
            defectCodeId,
            processId,
            intent: isAssigned(defectCodeId, processId) ? 'revoke' : 'assign',
          },
        ],
      });
    };
    const groups: { id: number; code: string; name: string; children: HierarchyCode[] }[] = [];
    for (const defect of shownDefects) {
      const parentId = defect.parentId ?? 0;
      let group = groups.find((item) => item.id === parentId);
      if (group === undefined) {
        const category = categories.get(parentId);
        group = {
          id: parentId,
          code: category?.code ?? '',
          name: category?.name ?? t.groupHeaderOrphan,
          children: [],
        };
        groups.push(group);
      }
      group.children.push(defect);
    }
    groups.sort((a, b) => a.code.localeCompare(b.code));
    for (const group of groups) group.children.sort((a, b) => a.code.localeCompare(b.code));
    const groupState = (children: readonly HierarchyCode[]): GroupState => {
      const count = children.filter((child) => isAssigned(child.id, processId)).length;
      if (count === 0) return 'none';
      return count === children.length ? 'all' : 'some';
    };
    const toggleGroup = (children: readonly HierarchyCode[]): void => {
      if (isBusy) return;
      const revoke = groupState(children) === 'all';
      const toggles = children
        .filter((child) => isAssigned(child.id, processId) === revoke)
        .map((child): MappingToggle => ({
          defectCodeId: child.id,
          processId,
          intent: revoke ? 'revoke' : 'assign',
        }));
      if (toggles.length > 0) write.write({ toggles });
    };
    const stateLabel: Record<GroupState, string> = {
      all: t.mapping.assigned,
      some: t.mapping.partial,
      none: t.mapping.notAssigned,
    };

    const rows: CheckRow[] = [];
    for (const group of groups) {
      const groupKey = `group:${String(group.id)}`;
      rows.push({ key: groupKey, role: 'group', group, code: null });
      if (folded.has(group.id)) continue;
      for (const child of group.children)
        rows.push({ key: `code:${String(child.id)}`, role: 'child', group, code: child });
    }

    const foldable = groups.filter((group) => group.children.length > 0);
    const anyOpen = foldable.some((group) => !folded.has(group.id));

    const columns: Column<CheckRow>[] = [
      {
        key: 'linked',
        align: 'center',
        header: t.mappingView.linkedHead,
        width: '72px',
        render: (row) => {
          if (row.code === null) {
            const state = groupState(row.group.children);
            const label = `${row.group.code} · ${openProcess.processName} · ${stateLabel[state]}`;
            return (
              <button
                type="button"
                className="defect-mapping-toggle"
                data-state={state}
                aria-pressed={state === 'all' ? true : state === 'some' ? 'mixed' : false}
                aria-label={label}
                disabled={isBusy}
                onClick={() => toggleGroup(row.group.children)}
              >
                {state === 'all' && <Icon name="check" size={14} />}
                {state === 'some' && <Icon name="remove" size={14} />}
              </button>
            );
          }
          const code = row.code;
          const assigned = isAssigned(code.id, processId);
          const label = `${code.code} · ${openProcess.processName} · ${
            assigned ? t.mapping.assigned : t.mapping.notAssigned
          }`;
          return (
            <button
              type="button"
              className="defect-mapping-toggle"
              aria-pressed={assigned}
              aria-label={label}
              disabled={isBusy}
              onClick={() => toggle(code.id)}
            >
              {assigned && <Icon name="check" size={14} />}
            </button>
          );
        },
      },
      {
        key: 'code',
        align: 'start',
        header: (
          <FoldAllHeader
            anyOpen={anyOpen}
            disabled={foldable.length === 0}
            onCollapseAll={() => setFolded(new Set(foldable.map((group) => group.id)))}
            onExpandAll={() => setFolded(new Set())}
          >
            {t.listColumns.defectCode}
          </FoldAllHeader>
        ),
        width: '200px',
        render: (row) => {
          if (row.role === 'child' && row.code !== null) {
            return (
              <span className="defect-cause-tree-child">
                <span className="defect-cause-open">{row.code.code}</span>
              </span>
            );
          }
          const isOpen = !folded.has(row.group.id);
          return (
            <span className="defect-cause-tree-head">
              <button
                type="button"
                className="defect-cause-fold"
                aria-expanded={isOpen}
                aria-label={isOpen ? t.tree.collapse : t.tree.expand}
                onClick={() =>
                  setFolded((prev) => {
                    const next = new Set(prev);
                    if (next.has(row.group.id)) next.delete(row.group.id);
                    else next.add(row.group.id);
                    return next;
                  })
                }
              >
                <Icon name={isOpen ? 'expand_more' : 'chevron_right'} size={18} />
              </button>
              <span className="defect-cause-head-text">
                <span className="defect-cause-open">{row.group.code || row.group.name}</span>
              </span>
            </span>
          );
        },
      },
      {
        key: 'name',
        header: t.listColumns.defectName,
        width: '180px',
        render: (row) => {
          const name = row.code === null ? row.group.name : row.code.name;
          return (
            <CutHint className="cut-hint-text" text={name}>
              {name}
            </CutHint>
          );
        },
      },
      {
        key: 'nameVi',
        header: t.fields.nameVi,
        width: '180px',
        render: (row) => {
          if (row.code !== null) {
            const nameVi = row.code.nameVi ?? '';
            const shown = nameVi === '' ? t.values.empty : nameVi;
            return (
              <CutHint className="cut-hint-text" text={shown}>
                {shown}
              </CutHint>
            );
          }
          const linked = row.group.children.filter((child) =>
            isAssigned(child.id, processId),
          ).length;
          return (
            <span className="defect-cause-child-count">
              {t.mappingView.groupLinked(linked, row.group.children.length)}
            </span>
          );
        },
      },
    ];

    return (
      <div className="defect-cause-detail">
        <DetailHead
          label={t.mappingView.detailLabel}
          cells={[
            { key: 'name', label: t.mappingView.processName, value: openProcess.processName },
            { key: 'code', label: t.mappingView.processCode, value: openProcess.processCode },
            {
              key: 'linked',
              label: t.mappingView.linkedColumn,
              value: t.mappingView.linkedOf(linkedCount(processId), defects.length),
            },
          ]}
        />
        <SaveErrorBanner error={write.error} />
        <section className="defect-cause-section" aria-label={t.mappingView.codesTitle}>
          <div className="defect-cause-section-head">
            <h3 className="defect-cause-section-title">{t.mappingView.codesTitle}</h3>
            <span className="defect-cause-section-count">
              {t.values.referenceCount(shownDefects.length)}
            </span>
            <span className="defect-cause-section-action defect-mapping-view">
              <RadioGroup
                name={viewName}
                aria-label={t.mappingView.viewLabel}
                orientation="horizontal"
                value={view}
                onChange={(next) =>
                  setView(next === 'linked' || next === 'unlinked' ? next : 'all')
                }
              >
                <Radio value="all">{t.mappingView.viewAll}</Radio>
                <Radio value="linked">{t.mappingView.viewLinked}</Radio>
                <Radio value="unlinked">{t.mappingView.viewUnlinked}</Radio>
              </RadioGroup>
            </span>
          </div>
          <ListTable
            label={t.panes.mapping}
            storageKey="omf-mes:defect-process-mapping:code-columns"
            className="defect-cause-rows defect-mapping-rows"
            scrollX={false}
            columns={columns}
            rows={rows}
            getRowId={(row) => row.key}
            empty={
              <EmptyState
                size="sm"
                live
                icon={emptyIcon('search_off')}
                title={t.mappingView.noMatchTitle}
                description={t.mappingView.noMatchDescription}
                action={
                  <Button
                    variant="outlined"
                    onClick={() => {
                      resetFilters();
                      setView('all');
                    }}
                  >
                    {messages.common.reset}
                  </Button>
                }
              />
            }
          />
        </section>
      </div>
    );
  };

  const filterBar = (
    <form
      className="filter-bar"
      onSubmit={(event) => {
        event.preventDefault();
        setApplied(draft);
      }}
    >
      <div className="field-cell defect-mapping-process-field">
        <span className="field-label">
          <label htmlFor={processQueryId}>{t.mappingView.processSearchLabel}</label>
        </span>
        <TextField
          id={processQueryId}
          type="search"
          fullWidth
          leadingIcon={<Icon name="search" size={18} />}
          placeholder={t.mappingView.processSearchPlaceholder}
          value={draft.processQ}
          onChange={(event) => setDraft((prev) => ({ ...prev, processQ: event.target.value }))}
        />
      </div>
      <div className="field-cell defect-cause-filter-select">
        <span className="field-label">
          <label htmlFor={categoryFieldId}>{t.mappingView.categoryLabel}</label>
        </span>
        <Select
          id={categoryFieldId}
          options={[
            { value: '', label: t.filters.all },
            ...[...categories.values()].map((category) => ({
              value: String(category.id),
              label: category.name,
            })),
          ]}
          value={draft.categoryId}
          onChange={(value) => setDraft((prev) => ({ ...prev, categoryId: value }))}
        />
      </div>
      <div className="field-cell defect-mapping-search-field search-select-cell">
        <span className="field-label">
          <label htmlFor={codeFieldId}>{t.mappingView.searchLabel}</label>
        </span>
        <CodeSelect
          id={codeFieldId}
          adapter={defectCodeAdapter}
          includeInactive={false}
          value={draft.q}
          onPick={(code) =>
            setDraft((prev) =>
              code === null
                ? { ...prev, q: '' }
                : code.parentId === null
                  ? { ...prev, categoryId: String(code.id), q: '' }
                  : { ...prev, q: code.code },
            )
          }
        />
      </div>
      <div className="filter-actions field-cell-unlabeled">
        <Button type="submit" variant="filled">
          {messages.common.search}
        </Button>
        {isFilterChanged && (
          <Button variant="outlined" onClick={resetFilters}>
            {messages.common.reset}
          </Button>
        )}
      </div>
    </form>
  );

  return (
    <>
      {truncated && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.mapping.truncated}</AlertBanner>
        </div>
      )}
      <BoardFrame
        splitKey="omf-mes:defect-process-mapping:split"
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.mappingView.filterLabel,
          content: (
            <div
              className="pane po-board-filter inspection-standard-search defect-cause-search"
              role="search"
            >
              {filterBar}
            </div>
          ),
        }}
        list={{
          label: t.mappingView.processListLabel,
          count: loadError === null && !isLoading ? shownProcesses.length : undefined,
          content: listContent(),
        }}
        detail={{
          label: t.mappingView.detailLabel,
          content: detailContent(),
          openKey: openProcessId === null ? null : String(openProcessId),
        }}
      />
    </>
  );
};
