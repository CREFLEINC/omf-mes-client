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
import { BoardTable } from '../../patterns/board-table';
import { DetailHead } from '../../patterns/detail-head';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { hasChangedFilters } from '../../patterns/filter-more';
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

/** 조회 조건(#209 · 2026-12-09) — 공정 검색어 · 대분류 · 불량코드 검색어. 「조회」를 눌러야 걸린다. */
interface MappingFilters {
  processQ: string;
  q: string;
  categoryId: string;
}

const EMPTY_MAPPING_FILTERS: MappingFilters = { processQ: '', q: '', categoryId: '' };

/** 연결 상태 보기 — 체크 목록 위 붙임 단추로 고른다. 누르면 바로 걸린다. */
type MappingLink = 'all' | 'linked' | 'unlinked';

/** 체크 목록 한 줄 — 대분류(묶음 머리)이거나 그 아래 상세 코드. */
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

/**
 * 한 번 누름에 바꿀 칸들 — 상세 줄은 한 칸, 대분류 줄은 그 아래 상세 코드 여러 칸(사용자 결정 2026-12-09).
 * 서버는 상세 코드 단위 API 만 있어 한 칸씩 차례로 보낸다.
 */
interface MappingBatch {
  toggles: MappingToggle[];
}

/** 대분류 줄 칸의 상태 — 아래 상세 코드가 모두 · 일부 · 하나도 매핑 안 됨. */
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

/** W-06-03의 공정 × 상세 불량코드 N:M 연결 — 공정을 고르고 불량코드를 체크한다(2026-12-09). 체크는 계약대로 즉시 반영한다. */
export const ProcessMappingPane = () => {
  const { client } = useApiClient();
  const toast = useToast();

  const defectsQuery = useQuery({
    queryKey: mappingKeys.defects,
    queryFn: () =>
      /*
       * 미사용까지 받는다(#209 버그 수정) — 상위 대분류만 미사용이면 사용 중인 상세 코드가 「상위를 찾을 수 없는 코드」로 보였다.
       * 표의 줄은 아래에서 사용 중인 상세 코드만 남긴다(종전과 같다).
       * 끝까지 받는다(#209 버그 수정) — 첫 쪽만 받으면 미사용 · 대분류가 칸을 차지해 사용 중인 상세 코드가 표에서 빠졌다.
       */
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
      // 공정도 끝까지 받는다 — 첫 쪽만 받으면 뒤쪽 공정 열이 빠진다(#209 버그 수정).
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
  const processes = processesQuery.data?.items ?? EMPTY_PROCESSES;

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
    /* 차례로 보내고 처음 실패에서 멈춘다 — 앞서 바뀐 칸은 다시 받은 표에 그대로 보인다. 첫 칸은 훅의 키, 나머지는 칸마다 새 키. */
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
    // 불량코드 탭 목록도 공정 조건으로 걸러 캐시하므로 함께 무효화한다(omf-all-around#388).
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

  /*
   * 조회 조건(#209 · 2026-12-09) — 화면에 받은 목록 안에서 거른다. [조회]를 눌러야 걸린다.
   * 공정 검색은 왼쪽 공정 목록을, 대분류 · 불량코드는 오른쪽 체크 목록을 거른다.
   */
  const processQueryId = useId();
  const categoryFieldId = useId();
  const codeFieldId = useId();
  const viewName = useId();
  const [draft, setDraft] = useState<MappingFilters>(EMPTY_MAPPING_FILTERS);
  const [applied, setApplied] = useState<MappingFilters>(EMPTY_MAPPING_FILTERS);
  const [view, setView] = useState<MappingLink>('all');
  /* 접어 둔 대분류 — 이 화면에 머무는 동안만 기억한다. */
  const [folded, setFolded] = useState<ReadonlySet<number>>(() => new Set());
  const resetFilters = (): void => {
    setDraft(EMPTY_MAPPING_FILTERS);
    setApplied(EMPTY_MAPPING_FILTERS);
  };
  const isFilterChanged = hasChangedFilters(EMPTY_MAPPING_FILTERS, draft, applied);

  /* 고른 공정 — 주소에 남는다(새로고침 · 공유가 같은 공정을 연다). */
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
  /* 조회 조건(대분류 · 검색어)으로 거른 코드. */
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

  /*
   * 체크를 누르면 바로 연결 · 해제한다(종전 매트릭스와 같은 동작). 저장 중에는 막는다.
   * 저장 뒤 연결 상태를 다시 받는 동안에도 막는다(#209 버그 수정) — 옛 상태로 같은 요청이 한 번 더 나갔다.
   */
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
      <BoardTable
        label={t.mappingView.processListLabel}
        columns={processColumns}
        rows={shownProcesses}
        getRowId={(process) => String(process.processId)}
        widthKey="omf-mes:defect-process-mapping:process-columns"
        fit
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
    /*
     * 대분류 줄(사용자 결정 2026-12-09) — 줄에 보이는 상세 코드를 묶는다. 조회 조건으로 거른 코드만 바꾼다.
     * 모두 연결됐으면 모두 해제, 아니면 빠진 것만 연결한다.
     */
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

    /* 접고 펼 대분류 — 하위가 있는 것만. 머리의 전체 접기 · 펼치기가 다룬다(2026-12-09). */
    const foldable = groups.filter((group) => group.children.length > 0);
    const anyOpen = foldable.some((group) => !folded.has(group.id));

    const columns: Column<CheckRow>[] = [
      /* 연결 체크는 첫 칸 — 고르는 칸이 맨 앞에 놓인다(사용자 지시 2026-12-09 · 시안). */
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
          return <span title={name}>{name}</span>;
        },
      },
      {
        key: 'nameVi',
        header: t.fields.nameVi,
        width: '180px',
        render: (row) => {
          if (row.code !== null) {
            const nameVi = row.code.nameVi ?? '';
            return <span title={nameVi}>{nameVi === '' ? t.values.empty : nameVi}</span>;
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
            {/* 연결 상태 보기는 라디오(사용자 지시 2026-12-09) — 누르면 바로 거른다. */}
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
          <BoardTable
            label={t.panes.mapping}
            className="defect-cause-rows defect-mapping-rows"
            columns={columns}
            rows={rows}
            getRowId={(row) => row.key}
            widthKey="omf-mes:defect-process-mapping:code-columns"
            fit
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
      {/*
       * 불량코드는 **칸에서 바로 검색해서 고른다**(omf-all-around#226) — 고른 코드가 검색어로 들어간다. 조회를 눌러야 걸린다.
       * 「전체」는 종전 × 자리다 — 검색어만 푼다.
       */}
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
            /* 대분류를 고르면 대분류 조건으로 건다 — 표의 줄은 상세 코드라 대분류 코드로는 걸리지 않는다(#209 버그 수정). */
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
      {/* 입고 관리 짜임 — 위 조회 조건, 왼쪽 공정 목록 | 오른쪽 불량코드 체크 목록(사용자 결정 2026-12-09, 매트릭스를 대신함). */}
      <BoardFrame
        splitKey="omf-mes:defect-process-mapping:split"
        initialRatio={0.38}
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
