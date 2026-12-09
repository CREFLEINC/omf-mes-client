import { AlertBanner, Button, EmptyState, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { createIdempotencyKey, type ApiClient, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Fragment, useId, useMemo, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { hasChangedFilters } from '../../patterns/filter-more';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { defectCodeAdapter } from './adapters';
import { CodeSelect } from './code-select';
import { defectToHierarchyCode } from './mappers';
import { mappingKeys } from './queries';

type DefectCode = components['schemas']['DefectCode'];
type DefectCodeProcess = components['schemas']['DefectCodeProcess'];
type Process = components['schemas']['Process'];
type PageMeta = components['schemas']['PageMeta'];

const t = messages.defectCauseCode;
const EMPTY_DEFECTS: DefectCode[] = [];
const EMPTY_PROCESSES: Process[] = [];

interface ListResponse<T> {
  items: T[];
  page: PageMeta;
}

/** 조회 카드 조건(#209) — 대분류 · 공정 · 검색어. 「조회」를 눌러야 표에 걸린다. */
interface MappingFilters {
  q: string;
  categoryId: string;
  processId: string;
}

const EMPTY_MAPPING_FILTERS: MappingFilters = { q: '', categoryId: '', processId: '' };

/** 연결 상태 — 탭 줄 오른쪽 칩으로 고른다(사용자 지시 2026-10-29 · #209). 누르면 바로 걸린다. */
type MappingLink = 'all' | 'linked' | 'unlinked';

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

/** W-06-03의 공정 × 상세 불량코드 N:M 매핑. 셀 토글은 계약대로 즉시 반영한다. */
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
   * 조회 카드 조건(#209) — 화면에 받은 목록 안에서 거른다. 매핑 저장과 무관하다.
   * 공정을 고르면 그 공정 열만 보이고, 연결 상태도 보이는 공정 기준으로 판단한다.
   */
  const categoryFieldId = useId();
  const processFieldId = useId();
  const [link, setLink] = useState<MappingLink>('all');
  const [draft, setDraft] = useState<MappingFilters>(EMPTY_MAPPING_FILTERS);
  const [applied, setApplied] = useState<MappingFilters>(EMPTY_MAPPING_FILTERS);
  const codeFieldId = useId();
  /* 초기화는 연결 상태 칩도 「전체」로 되돌린다(#209 버그 수정) — 불량코드 탭의 초기화가 사용 여부 칩을 되돌리는 것과 같다. */
  const resetFilters = (): void => {
    setDraft(EMPTY_MAPPING_FILTERS);
    setApplied(EMPTY_MAPPING_FILTERS);
    setLink('all');
  };
  /* 조회 카드의 「초기화」는 바뀐 것이 있을 때만 보인다(C-6) — 초기화가 되돌리는 연결 상태 칩도 함께 견준다. */
  const isFilterChanged = hasChangedFilters(
    { ...EMPTY_MAPPING_FILTERS, link: 'all' },
    { ...draft, link },
    { ...applied, link },
  );
  const shownProcesses =
    applied.processId === ''
      ? processes
      : processes.filter((process) => String(process.processId) === applied.processId);
  const needle = applied.q.trim().toLowerCase();
  const isLinked = (defectId: number): boolean => {
    const mapped = mappedByDefect.get(defectId);
    return shownProcesses.some((process) => mapped?.has(process.processId) === true);
  };
  /* 조회 조건(대분류 · 검색어)으로 거른 코드. */
  const searchedDefects = defects.filter((defect) => {
    if (applied.categoryId !== '' && String(defect.parentId) !== applied.categoryId) return false;
    if (needle === '') return true;
    return [defect.code, defect.name, categories.get(defect.parentId ?? 0)?.name ?? '']
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });
  const shownDefects =
    link === 'all'
      ? searchedDefects
      : searchedDefects.filter((defect) => isLinked(defect.id) === (link === 'linked'));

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

  let content: ReactNode;
  if (loadError !== null) content = <LoadErrorBanner error={loadError} onRetry={retry} />;
  else if (isLoading) {
    content = (
      <div role="status" aria-label={t.loading.mapping}>
        <SkeletonText lines={6} />
      </div>
    );
  } else if (defects.length === 0) {
    content = (
      <EmptyState
        size="sm"
        live
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="list_alt" size={20} />
          </span>
        }
        title={t.empty.mappingNoneTitle}
        description={t.empty.mappingNoneDescription}
      />
    );
  } else if (processes.length === 0) {
    content = (
      <EmptyState
        size="sm"
        live
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="list_alt" size={20} />
          </span>
        }
        title={t.empty.processNoneTitle}
        description={t.empty.processNoneDescription}
      />
    );
  } else if (shownDefects.length === 0) {
    content = (
      <EmptyState
        size="sm"
        live
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="search_off" size={20} />
          </span>
        }
        title={t.mappingView.noMatchTitle}
        description={t.mappingView.noMatchDescription}
        action={
          <Button variant="outlined" onClick={resetFilters}>
            {messages.common.reset}
          </Button>
        }
      />
    );
  } else {
    /*
     * 칸을 누르면 바로 연결 · 해제한다(종전 매트릭스와 같은 동작). 저장 중에는 막는다.
     * 저장 뒤 연결 상태를 다시 받는 동안에도 막는다(#209 버그 수정) — 옛 상태로 같은 요청이 한 번 더 나갔다.
     */
    const isBusy = write.isSaving || mappingQueries.some((query) => query.isFetching);
    const isAssigned = (defectCodeId: number, processId: number): boolean =>
      mappedByDefect.get(defectCodeId)?.has(processId) === true;
    const toggle = (defectCodeId: number, processId: number): void => {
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
     * 모두 매핑됐으면 모두 해제, 아니면 빠진 것만 매핑한다.
     */
    const groups: { id: number; code: string; name: string; children: typeof shownDefects }[] = [];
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
    const groupState = (children: typeof shownDefects, processId: number): GroupState => {
      const count = children.filter((child) => isAssigned(child.id, processId)).length;
      if (count === 0) return 'none';
      return count === children.length ? 'all' : 'some';
    };
    const toggleGroup = (children: typeof shownDefects, processId: number): void => {
      if (isBusy) return;
      const revoke = groupState(children, processId) === 'all';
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

    content =
      (
        /*
         * 공정별 불량코드 설정 표(사용자 시안 · #209) — 왼쪽 「불량코드 · 명칭」, 공정마다 둥근 선택 표시.
         * 칸(셀)이 이름(「코드 · 공정 · 매핑됨/안 됨」)과 상태를 갖고, 칸 안 단추가 키보드로 누르는 길이다.
         */
        <table
          className="defect-mapping-table"
          role="grid"
          aria-label={t.panes.mapping}
          aria-busy={write.isSaving}
        >
          <thead>
            <tr>
              <th scope="col" className="defect-mapping-corner">
                {t.mappingView.rowHeader}
              </th>
              {shownProcesses.map((process) => (
                <th key={process.processId} scope="col">
                  <span className="defect-mapping-col">
                    <span>{process.processName}</span>
                    <span className="defect-mapping-col-code">{process.processCode}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <Fragment key={group.id}>
                <tr className="defect-mapping-group">
                  <th scope="row">
                    <span className="defect-mapping-row-code">
                      {group.code === '' ? group.name : `${group.code} · ${group.name}`}
                    </span>
                  </th>
                  {shownProcesses.map((process) => {
                    const state = groupState(group.children, process.processId);
                    const label = `${group.code} · ${process.processName} · ${stateLabel[state]}`;
                    return (
                      <td
                        key={process.processId}
                        aria-label={label}
                        data-align="center"
                        onClick={() => toggleGroup(group.children, process.processId)}
                      >
                        <button
                          type="button"
                          className="defect-mapping-toggle"
                          data-state={state}
                          aria-pressed={state === 'all' ? true : state === 'some' ? 'mixed' : false}
                          aria-label={label}
                          disabled={isBusy}
                        >
                          {state === 'all' && <Icon name="check" size={16} />}
                          {state === 'some' && <Icon name="remove" size={16} />}
                        </button>
                      </td>
                    );
                  })}
                </tr>
                {group.children.map((defect) => (
                  <tr key={defect.id} className="defect-mapping-child">
                    <th scope="row">{`${defect.code} · ${defect.name}`}</th>
                    {shownProcesses.map((process) => {
                      const assigned = isAssigned(defect.id, process.processId);
                      const label = `${defect.code} · ${process.processName} · ${
                        assigned ? t.mapping.assigned : t.mapping.notAssigned
                      }`;
                      return (
                        <td
                          key={process.processId}
                          aria-label={label}
                          data-align="center"
                          data-status={assigned ? 'success' : undefined}
                          onClick={() => toggle(defect.id, process.processId)}
                        >
                          <button
                            type="button"
                            className="defect-mapping-toggle"
                            aria-pressed={assigned}
                            aria-label={label}
                            disabled={isBusy}
                          >
                            {assigned && <Icon name="check" size={16} />}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      );
  }

  return (
    <>
      {/* 조회 조건 — 불량코드 탭처럼 표와 다른 카드에 둔다(#209). */}
      <section className="pane inspection-standard-search defect-cause-search" role="search">
        <div className="filter-bar">
          {/* 순서: 대분류 선택 · 공정 선택 · 불량코드 검색(사용자 지시 2026-10-29 · #209). */}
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
          <div className="field-cell defect-cause-filter-select">
            <span className="field-label">
              <label htmlFor={processFieldId}>{t.mappingView.processLabel}</label>
            </span>
            <Select
              id={processFieldId}
              options={[
                { value: '', label: t.filters.all },
                ...processes.map((process) => ({
                  value: String(process.processId),
                  label: process.processName,
                })),
              ]}
              value={draft.processId}
              onChange={(value) => setDraft((prev) => ({ ...prev, processId: value }))}
            />
          </div>
          {/* 흐린 안내 글이 잘리지 않는 폭(사용자 지시 2026-10-29 · #209). */}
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
            <Button variant="filled" onClick={() => setApplied(draft)}>
              {messages.common.search}
            </Button>
            {isFilterChanged && (
              <Button variant="outlined" onClick={resetFilters}>
                {messages.common.reset}
              </Button>
            )}
          </div>
        </div>
      </section>

      <section
        className="pane defect-process-mapping-pane inspection-standard-detail-card"
        aria-label={t.panes.mapping}
      >
        <div className="inspection-standard-plan-head">
          <div className="inspection-standard-plan-chips">
            <h2 className="pane-title">{t.panes.mapping}</h2>
            {!isLoading && loadError === null && (
              <span className="defect-cause-child-count">
                {t.mappingView.counts(shownDefects.length, shownProcesses.length)}
              </span>
            )}
          </div>
          {/* 안내 문구는 뺐다(사용자 지시 2026-12-05). 둥근 표시가 연결 여부를 보여 범례도 두지 않는다. */}
        </div>
        {truncated && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.mapping.truncated}</AlertBanner>
          </div>
        )}
        <SaveErrorBanner error={write.error} />
        <div className="defect-mapping-box">{content}</div>
      </section>
    </>
  );
};
