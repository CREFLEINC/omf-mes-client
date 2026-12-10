import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  Table,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  SaveErrorBanner,
  codeLockMessage,
  requireIfMatch,
  useMasterWrite,
} from '../../patterns/master';
import { TAB_PAGE_SIZES, type TabPageSize } from '../../patterns/client-page';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { ListAddButton, useFitToViewport } from '../../patterns/po-board';
import { runRequest } from '../../patterns/request';
import { PagedSelect, Select } from '../../patterns/select';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import {
  emptyProcessFormValues,
  isSameProcessValues,
  processToFormValues,
  toProcessCreate,
  toProcessUpdate,
} from './process-master';
import { FieldLabel } from './field-label';
import { LeaveGuard } from './leave-guard';
import { PROCESS_FORM_FIELDS, validateProcess } from './process-validation';
import {
  type ListPaging,
  processDetailPath,
  processKeys,
  processListScope,
  useProcessDetail,
  useProcessList,
  useProcessTypeOptions,
} from './queries';
import { resolveRoutingStatus } from './routing-status';
import type { Process, ProcessDetailResponse, ProcessFilters, ProcessFormValues } from './types';

type ProcessRoutingUsage = NonNullable<ProcessDetailResponse['routingUsage']>;
import './layout.css';

const t = messages.routing;

/** 바뀌면 편집 창(추가 중)이 닫히는 질의 — 「뒤로」로 이 값만 바뀌어도 편집이 사라져 묻는다. */
const PROCESS_EDIT_TARGET_PARAMS = ['mode'] as const;

const DEFAULT_FILTERS: ProcessFilters = { q: '', processTypeCode: '', activeState: '' };

/** 공정 검색 칸이 한 번에 받는 건수 — 목록 끝에 닿으면 다음 쪽을 받는다. */
const PROCESS_SEARCH_PAGE_SIZE = 20;
/** 베트남어명 길이 — 서버 칸이 200자다. */
const NAME_VI_MAX = 200;

interface ProcessFormState {
  source: 'create' | ProcessDetailResponse;
  baseline: ProcessFormValues;
  values: ProcessFormValues;
}

type ActivationIntent = 'activate' | 'deactivate';

/**
 * W-06-01의 두 번째 축. 품목과 무관한 공정 마스터를 목록 하나로 관리한다 — 오른쪽 상세 상자 · 줄 고르기는 걷고,
 * 사용 중지/재사용 · 수정은 행 끝 단추, 수정은 추가와 같은 틀의 팝업으로 한다(사용자 지시 · #360).
 */
export const ProcessMasterPane = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { client } = useApiClient();
  const toast = useToast();
  /* 조회 상자 · 목록 — 목록이 화면 폭을 다 쓰고 창 바닥에서 멈춘다(#360). */
  const { splitRef, aboveRef } = useFitToViewport();

  const filters = useMemo<ProcessFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      processTypeCode: searchParams.get('type') ?? '',
      activeState:
        searchParams.get('active') === '1'
          ? 'ACTIVE'
          : searchParams.get('active') === '0'
            ? 'INACTIVE'
            : '',
    }),
    [searchParams],
  );
  /* 공정 목록 쪽 — 주소가 소유한다(#231). */
  const paging = useMemo<ListPaging>(
    () => ({
      page: Math.max(1, Number(searchParams.get('page')) || 1),
      size: TAB_PAGE_SIZES.find((size) => String(size) === searchParams.get('size')) ?? 20,
    }),
    [searchParams],
  );
  /* 공정 추가는 팝업(사용자 지시 · #231) — 주소의 `mode` 로 연다(뒤로가기로 닫힌다). */
  const isCreateOpen = searchParams.get('mode') === 'create';
  /* 행 끝 단추(수정 · 사용 중지/재사용)가 다루는 공정 — 줄 고르기를 걷어 주소에 두지 않는다(#360). */
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const list = useProcessList(filters, paging);
  const processes = list.data?.items ?? [];
  const detail = useProcessDetail(selectedId);
  const typeOptions = useProcessTypeOptions();

  const [formState, setFormState] = useState<ProcessFormState | null>(null);
  /* 수정 팝업 — 행 끝 [수정]이 상세(잠금 토큰)를 받은 뒤 연다(#360). */
  const [isEditing, setIsEditing] = useState(false);
  const formSource: ProcessFormState['source'] | null = detail.data ?? null;

  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded = processToFormValues(formSource.process);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const values = formState?.values ?? emptyProcessFormValues();
  const isDirty = formState !== null && !isSameProcessValues(values, formState.baseline);
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof ProcessFormValues, string>>>(
    {},
  );

  /** 저장 직후의 이동(추가 팝업 닫기)은 묻지 않는다 — 이동이 끝나면 되돌린다. */
  const savedMoveRef = useRef(false);
  useEffect(() => {
    savedMoveRef.current = false;
  }, [searchParams]);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next);
  };

  const write = useMasterWrite<ProcessFormValues, Process>({
    request: (nextValues, headers) =>
      client.PUT('/mdm/processes/{processId}', {
        params: {
          path: { processId: selectedId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body: toProcessUpdate(nextValues),
      }),
    etagPath: selectedId === null ? null : processDetailPath(selectedId),
    invalidateKeys: [processKeys.all],
    knownFields: PROCESS_FORM_FIELDS,
    onSuccess: (saved) => {
      setLocalErrors({});
      const seeded = processToFormValues(saved);
      setFormState((current) =>
        current === null ? current : { source: current.source, baseline: seeded, values: seeded },
      );
      setIsEditing(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [activationIntent, setActivationIntent] = useState<ActivationIntent | null>(null);
  /** 창 없이 바로 보낸 사용 중지 — 실패하면 오류를 보일 창을 한 번만 연다. 창을 닫은 뒤 다시 열면 안 된다. */
  const immediateDeactivate = useRef(false);
  /** 쓰는 라우팅이 없는 공정의 사용 중지는 창 없이 바로 보낸다 — 그리기 도중에 보낼 수 없어 표시만 해 둔다. */
  const [deactivateNow, setDeactivateNow] = useState(false);
  const activationWrite = useMasterWrite<ActivationIntent, Process>({
    request: (intent, headers) =>
      intent === 'deactivate'
        ? client.POST('/mdm/processes/{processId}:deactivate', {
            params: {
              path: { processId: selectedId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': requireIfMatch(headers),
              },
            },
          })
        : client.POST('/mdm/processes/{processId}:activate', {
            params: {
              path: { processId: selectedId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': requireIfMatch(headers),
              },
            },
          }),
    etagPath: selectedId === null ? null : processDetailPath(selectedId),
    invalidateKeys: [processKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      immediateDeactivate.current = false;
      setActivationIntent(null);
      /* 문구는 응답으로 고른다 — 바로 보낸 중지와 창에서 보낸 바꿈이 겹쳐도 각자 맞는 문구가 된다. */
      toast.show({
        variant: 'success',
        description: saved.isActive ? t.dialog.processReactivated : t.dialog.processDeactivated,
      });
    },
  });

  const applyFilters = (nextFilters: ProcessFilters) => {
    updateParams({
      q: nextFilters.q === '' ? null : nextFilters.q,
      type: nextFilters.processTypeCode === '' ? null : nextFilters.processTypeCode,
      /* 「미사용 포함」 확인칸은 사용 여부 라벨로 바뀌었다(#231) — 옛 주소 값은 지운다. */
      inactive: null,
      active:
        nextFilters.activeState === '' ? null : nextFilters.activeState === 'ACTIVE' ? '1' : '0',
      /* 조건이 바뀌면 첫 쪽부터 본다. */
      page: null,
      mode: null,
    });
  };

  const changeValues = (patch: Partial<ProcessFormValues>) => {
    setFormState((current) =>
      current === null ? current : { ...current, values: { ...current.values, ...patch } },
    );
    for (const field of Object.keys(patch) as (keyof ProcessFormValues)[]) {
      write.clearFieldError(field);
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  };

  const handleSave = () => {
    const errors = validateProcess(values);
    setLocalErrors(errors);
    if (Object.keys(errors).length === 0) write.write(values);
  };

  const reloadDetail = () => {
    write.reset();
    activationWrite.reset();
    setLocalErrors({});
    setFormState(null);
    void detail.refetch();
  };

  /*
   * 행 끝 단추(#360) — 그 공정의 상세(잠금 토큰 · 사용 여부 · 참조 건수)를 받은 뒤 창을 연다.
   * 상세 없이 열면 잠금 토큰이 비어 저장 · 사용 중지가 실패한다(종전 상세 상자와 같은 순서).
   */
  const [pendingAction, setPendingAction] = useState<{
    id: number;
    kind: 'edit' | 'status';
  } | null>(null);
  if (pendingAction !== null && detail.data?.process.processId === pendingAction.id) {
    setPendingAction(null);
    if (pendingAction.kind === 'edit') setIsEditing(true);
    else if (detail.data.process.isActive === false) setActivationIntent('activate');
    /* 쓰는 라우팅이 없다고 서버가 알린 때만 창 없이 바로 바꾼다. 건수를 모르면 종전 확인 창을 띄운다. */
    else if (detail.data.routingUsage?.routingCount === 0) setDeactivateNow(true);
    else setActivationIntent('deactivate');
  }
  useEffect(() => {
    if (!deactivateNow) return;
    setDeactivateNow(false);
    immediateDeactivate.current = true;
    activationWrite.write('deactivate');
  }, [deactivateNow, activationWrite]);
  /* 바로 바꾸다 실패하면 오류를 보일 자리가 없다 — 확인 창을 열어 오류 띠를 보인다. */
  useEffect(() => {
    if (activationWrite.error == null || !immediateDeactivate.current) return;
    immediateDeactivate.current = false;
    setActivationIntent('deactivate');
  }, [activationWrite.error]);
  /* 바로 보낸 중지가 끝나기 전에 다른 줄을 누르면 두 바꿈이 겹친다 — 끝날 때까지 줄 단추를 잠근다. */
  const rowActionsLocked = activationWrite.isSaving || pendingAction !== null || deactivateNow;
  const startRowAction = (id: number, kind: 'edit' | 'status') => {
    setIsEditing(false);
    if (kind === 'edit') {
      write.reset();
      setLocalErrors({});
    } else {
      activationWrite.reset();
    }
    setPendingAction({ id, kind });
    setSelectedId(id);
  };

  const columns: Column<Process>[] = [
    {
      key: 'processCode',
      header: t.fields.processCode,
      /* 코드는 본문 글자 — 줄을 눌러 상세를 여는 동작은 걷었다(사용자 지시 · #360). */
      render: (process) => (
        <span className="routing-process-open" title={process.processCode}>
          {process.processCode}
        </span>
      ),
    },
    { key: 'processName', header: t.fields.processName },
    /* 베트남어 화면(POP)이 공정명 대신 보이는 이름 — 비어 있으면 공정명이 보인다. */
    {
      key: 'nameVi',
      header: t.fields.processNameVi,
      render: (process) => <span lang="vi">{process.nameVi ?? ''}</span>,
    },
    {
      key: 'processTypeCode',
      header: t.fields.processType,
      align: 'center',
      render: (process) =>
        typeOptions.data?.find((option) => option.value === process.processTypeCode)?.label ??
        process.processTypeCode,
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      /* 사용 여부는 작은 라벨 — 공정 경로 목록의 상태 라벨과 같은 모양(사용자 지시 · #231). */
      render: (process) => (
        <Chip variant="status" size="sm" status={process.isActive ? 'success' : 'idle'}>
          {process.isActive ? t.values.active : t.values.inactive}
        </Chip>
      ),
    },
    /* 상세 상자의 사용 중지 · 재사용 · 수정을 목록 줄로 옮겼다 — 불량코드 목록과 같은 단추 · 아이콘(사용자 지시 · #360). */
    {
      key: 'manage',
      header: t.fields.manage,
      align: 'center',
      width: '208px',
      render: (process) => (
        <span className="defect-cause-row-actions">
          <Button
            variant="outlined"
            size="sm"
            leadingIcon={
              <Icon name={process.isActive ? 'block' : 'restart_alt'} size={16} aria-hidden />
            }
            disabled={rowActionsLocked}
            onClick={() => startRowAction(process.processId, 'status')}
          >
            {process.isActive ? messages.common.deactivate : t.actions.activateProcess}
          </Button>
          <Button
            variant="outlined"
            size="sm"
            leadingIcon={<Icon name="edit" size={16} aria-hidden />}
            disabled={rowActionsLocked}
            onClick={() => startRowAction(process.processId, 'edit')}
          >
            {t.actions.editProcess}
          </Button>
        </span>
      ),
    },
  ];

  const listTotal = list.data?.page.total;
  return (
    <>
      {/*
       * 공정 추가 · 편집 중 저장하지 않고 옮기면 묻는다(사용자 지시 · #231) — 다른 공정 · 공정 추가 · 조회 조건(고른 공정이
       * 풀린다) · 다른 탭 · 메뉴 · 뒤로가기. 새로 고침 · 탭 닫기는 브라우저가 묻는다. 공정 경로 탭과 같은 확인 창.
       */}
      <LeaveGuard
        when={isDirty}
        watchedParams={PROCESS_EDIT_TARGET_PARAMS}
        bypassRef={savedMoveRef}
      />

      {/* 조회 조건 — 목록과 다른 상자에 둔다. 「공정 추가」는 조회 · 초기화 뒤 구분선 너머에 선다(#231). */}
      <section
        ref={aboveRef}
        className="pane inspection-standard-search routing-search"
        role="search"
      >
        <ProcessFilterBar
          filters={filters}
          typeOptions={typeOptions.data ?? []}
          onApplyFilters={applyFilters}
        />
      </section>

      {/*
       * 줄 끝 단추로 받던 상세가 실패하면 알린다 — 상세 상자가 하던 실패 안내를 이어받는다(#360).
       * 다시 시도로 받으면 기다리던 창이 그대로 열린다.
       */}
      {pendingAction !== null && detail.isError && (
        <div className="banner-slot">
          <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
        </div>
      )}

      {/* 목록 하나 — 오른쪽 상세 상자 · 가운데 막대 · 높이 막대를 걷었다(사용자 지시 · #360). */}
      <div
        ref={splitRef}
        className="po-board-split inspection-split inspection-standard-split routing-split routing-process-split"
      >
        <ProcessListPane
          /* 목록 제목 줄 — 「공정 목록 N건」. 접을 상세가 없어 「목록 접기」는 걷었다(#360). */
          head={
            <div className="po-board-list-head">
              <h2 className="pane-title">{t.panes.processList}</h2>
              {listTotal !== undefined && (
                <span className="po-board-list-count">
                  {messages.common.paneList.count(listTotal)}
                </span>
              )}
              <div className="po-board-list-action">
                <ListAddButton
                  label={t.actions.addProcessTarget}
                  onClick={() => updateParams({ mode: 'create' })}
                />
              </div>
            </div>
          }
          processes={processes}
          columns={columns}
          filters={filters}
          isLoading={list.isPending}
          loadError={
            list.isError ? (
              <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
            ) : null
          }
          pageMeta={list.data?.page ?? { ...paging, total: 0 }}
          onChangePage={(page) => updateParams({ page: page === 1 ? null : String(page) })}
          onChangePageSize={(size) =>
            updateParams({ page: null, size: size === 20 ? null : String(size) })
          }
        />
      </div>

      {/* 공정 수정 팝업 — 상세 상자의 수정 폼을 공정 추가와 같은 틀로 옮겼다(#360). 저장 요청 · 잠금은 그대로. */}
      {isEditing && detail.data !== undefined && formState !== null && (
        <ProcessEditDialog
          values={values}
          codeLockReason={codeLockMessage(detail.data.editability)}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          typeOptions={typeOptions.data ?? []}
          typeOptionsError={typeOptions.isError}
          isDirty={isDirty}
          isSaving={write.isSaving}
          writeError={write.error}
          onChange={changeValues}
          onSave={handleSave}
          onCancel={() => {
            write.reset();
            setLocalErrors({});
            setFormState((current) =>
              current === null ? current : { ...current, values: current.baseline },
            );
            setIsEditing(false);
          }}
          onReload={reloadDetail}
        />
      )}

      {isCreateOpen && (
        <ProcessCreateDialog
          typeOptions={typeOptions.data ?? []}
          onClose={() => updateParams({ mode: null })}
          onCreated={() => {
            /* 저장하면 팝업을 닫는다 — 줄 고르기 · 상세 상자는 걷었다(#360). */
            savedMoveRef.current = true;
            updateParams({ mode: null });
            toast.show({ variant: 'success', description: messages.common.saved });
          }}
        />
      )}

      <ProcessActivationDialog
        intent={activationIntent}
        referenceCount={detail.data?.editability.referenceCount ?? null}
        routingUsage={detail.data?.routingUsage ?? null}
        process={detail.data?.process ?? null}
        isSaving={activationWrite.isSaving}
        banner={<SaveErrorBanner error={activationWrite.error} onReload={reloadDetail} />}
        onClose={() => setActivationIntent(null)}
        onConfirm={() => {
          if (activationIntent !== null) activationWrite.write(activationIntent);
        }}
      />
    </>
  );
};

interface ProcessFilterBarProps {
  filters: ProcessFilters;
  /** 공정 유형 선택지(공통코드 PROCESS_TYPE). 앞에 「전체」를 붙인다. */
  typeOptions: { value: string; label: string }[];
  onApplyFilters: (filters: ProcessFilters) => void;
}

/** 공정 조회 조건 — 검색 · 공정 유형 · 조회 · 초기화. 공정 추가는 목록 제목 줄 「+ 공정」(사용자 결정 2026-12-05). */
const ProcessFilterBar = ({ filters, typeOptions, onApplyFilters }: ProcessFilterBarProps) => {
  const { client } = useApiClient();
  const searchId = useId();
  const typeId = useId();
  const [draft, setDraft] = useState(filters.q);
  /* 공정 유형도 검색어처럼 「조회」를 눌러야 걸린다(사용자 지시 · #231). */
  const [typeDraft, setTypeDraft] = useState(filters.processTypeCode);

  useEffect(() => setDraft(filters.q), [filters.q]);
  useEffect(() => setTypeDraft(filters.processTypeCode), [filters.processTypeCode]);
  /* 「초기화」는 바뀐 것이 있을 때만 보인다(C-6) — 초기화가 사용 여부 칩도 되돌리므로 함께 견준다. */
  const isChanged = hasChangedFilters(
    DEFAULT_FILTERS,
    { ...filters, q: draft, processTypeCode: typeDraft },
    filters,
  );

  return (
    <div className="filter-bar routing-process-filter">
      {/* 공정 유형을 먼저, 그다음 공정 검색(사용자 지시 · #231). */}
      <div className="field-cell">
        <label className="field-label" htmlFor={typeId}>
          {t.fields.processType}
        </label>
        <Select
          id={typeId}
          options={[{ value: '', label: t.filters.all }, ...typeOptions]}
          value={typeDraft}
          onChange={(value) => setTypeDraft(value ?? '')}
        />
      </div>
      {/*
       * 공정은 칸에서 바로 검색해서 고른다(다른 화면과 같다 · #226 · #231) — 고른 공정코드가 검색어로 들어간다.
       * 「전체」는 조건을 푼다. 조회를 눌러야 목록에 걸린다(종전 검색어와 같은 트리거 · 같은 서버 조건 `q`).
       */}
      <div className="field-cell search-select-cell">
        <label className="field-label" htmlFor={searchId}>
          {t.filters.processSearchLabel}
        </label>
        <PagedSelect
          id={searchId}
          queryKey={[
            'routing-processes',
            'process-select',
            filters.activeState,
            filters.processTypeCode,
          ]}
          fetchPage={async (q, page) => {
            const data = await runRequest(() =>
              client.GET('/mdm/processes', {
                params: {
                  query: {
                    ...(q === '' ? {} : { q }),
                    /* 목록과 같은 범위에서 찾는다 — 목록에 없는 공정을 고르지 않게. */
                    ...processListScope(filters.activeState),
                    ...(filters.processTypeCode === ''
                      ? {}
                      : { processTypeCode: filters.processTypeCode }),
                    page,
                    size: PROCESS_SEARCH_PAGE_SIZE,
                  },
                },
              }),
            );
            return {
              options: data.items.map((process) => ({
                value: process.processCode,
                label: `${process.processCode} · ${process.processName}`,
              })),
              total: data.page.total,
            };
          }}
          selectedOption={draft === '' ? null : { value: draft, label: draft }}
          leadingOptions={[{ value: '', label: t.filters.all }]}
          value={draft}
          placeholder={t.filters.all}
          onChange={setDraft}
        />
      </div>
      <div className="filter-actions field-cell-unlabeled">
        <Button
          onClick={() => onApplyFilters({ ...filters, q: draft, processTypeCode: typeDraft })}
        >
          {messages.common.search}
        </Button>
        {isChanged && (
          <Button
            variant="outlined"
            onClick={() => {
              setDraft(DEFAULT_FILTERS.q);
              setTypeDraft(DEFAULT_FILTERS.processTypeCode);
              onApplyFilters(DEFAULT_FILTERS);
            }}
          >
            {messages.common.reset}
          </Button>
        )}
      </div>
    </div>
  );
};

interface ProcessListPaneProps {
  processes: Process[];
  columns: Column<Process>[];
  filters: ProcessFilters;
  isLoading: boolean;
  loadError: ReactNode;
  /** 목록 맨 위 제목 줄(「공정 목록 N건」 · #350 · #360). */
  head?: ReactNode;
  /** 쪽 이동 줄 — 총 건수 · 건수 고르기 · 처음/이전/다음/마지막(#231). */
  pageMeta: PageNavMeta;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: TabPageSize) => void;
}

const ProcessListPane = ({
  processes,
  columns,
  filters,
  isLoading,
  loadError,
  pageMeta,
  onChangePage,
  onChangePageSize,
  head,
}: ProcessListPaneProps) => {
  /* 열 순서·폭은 사용자가 바꾸고 브라우저에 남는다(표 공통 · #231). */
  const ordered = useColumnOrder('omf-mes:routing:process-columns:order', columns);
  const resizable = useColumnWidths('omf-mes:routing:process-columns', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  let listSlot: ReactNode;
  if (loadError !== null && loadError !== undefined) listSlot = loadError;
  else if (isLoading) {
    listSlot = (
      <div role="status" aria-label={t.loading.processes}>
        <SkeletonText lines={5} />
      </div>
    );
  } else if (processes.length === 0) {
    /*
     * 빈 목록은 빈 표 머리 대신 아이콘 안내 하나 — 상세의 「공정을 고르거나…」와 같은 모양으로 가운데에(사용자 지시 · #231).
     */
    const isFiltered =
      filters.q !== '' || filters.processTypeCode !== '' || filters.activeState !== '';
    listSlot = (
      <div className="routing-detail-empty">
        <EmptyState
          size="sm"
          live
          icon={<PaneEmptyIcon name="layers" />}
          title={isFiltered ? t.empty.processNoMatchTitle : t.empty.processNoneTitle}
          description={
            isFiltered ? t.empty.processNoMatchDescription : t.empty.processNoneDescription
          }
        />
      </div>
    );
  } else {
    listSlot = (
      /* 줄을 눌러 고르는 동작은 걷었다 — 행 끝 단추만 동작한다(사용자 지시 · #360). */
      <div
        ref={fit.ref}
        className="inspection-queue-table inspection-standard-plan-rows inspection-standard-table-box wide-table routing-process-rows"
        style={resizable.style}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={processes}
          getRowId={(process) => String(process.processId)}
        />
      </div>
    );
  }

  return (
    <section
      className="pane inspection-standard-list-pane routing-process-list-pane"
      aria-label={t.panes.processList}
    >
      {/* 목록 제목 줄 「공정 목록 · N건 · 목록 접기」 — #350 시안이 #231 의 「제목 글 없음」을 대신한다(라우팅 탭의 품목 목록과 같다). */}
      {head}
      {listSlot}

      {(loadError === null || loadError === undefined) && !isLoading && (
        <PageNav
          meta={pageMeta}
          buttonSize="md"
          sizes={TAB_PAGE_SIZES}
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </section>
  );
};

interface ProcessEditDialogProps {
  values: ProcessFormValues;
  /** 코드 잠금 사유 — 있으면 공정코드 칸을 잠근다(종전 상세 상자와 같다). */
  codeLockReason: string | null;
  fieldErrors: Partial<Record<keyof ProcessFormValues, string>>;
  typeOptions: { value: string; label: string }[];
  typeOptionsError: boolean;
  isDirty: boolean;
  isSaving: boolean;
  writeError: ApiError | null;
  onChange: (patch: Partial<ProcessFormValues>) => void;
  onSave: () => void;
  onCancel: () => void;
  onReload: () => void;
}

/**
 * 공정 수정 팝업(사용자 지시 · #360) — 공정 추가 팝업과 같은 틀(세 칸을 한 줄에 하나씩 · [취소][저장]).
 * 값 · 검증 · 저장 요청(If-Match) · 코드 잠금은 종전 상세 상자의 수정 폼과 같다.
 */
const ProcessEditDialog = ({
  values,
  codeLockReason,
  fieldErrors,
  typeOptions,
  typeOptionsError,
  isDirty,
  isSaving,
  writeError,
  onChange,
  onSave,
  onCancel,
  onReload,
}: ProcessEditDialogProps) => {
  const typeId = useId();
  const codeId = useId();
  const nameId = useId();
  const nameViId = useId();
  const codeLockNoteId = useId();
  const typeErrorId = `${typeId}-error`;

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      size="sm"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.actions.editProcessTitle}
      onClose={onCancel}
      footer={
        <>
          {/* 취소 — 고친 값을 되돌리고 닫는다. */}
          <Button variant="outlined" onClick={onCancel}>
            {messages.common.cancel}
          </Button>
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {typeOptionsError && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      )}
      <SaveErrorBanner error={writeError} onReload={onReload} />
      <div className="form-grid routing-process-create-form">
        <div className="field-cell">
          <FieldLabel htmlFor={codeId} label={t.fields.processCode} required />
          <TextField
            id={codeId}
            value={values.processCode}
            onChange={(event) => onChange({ processCode: event.target.value })}
            disabled={codeLockReason !== null}
            error={fieldErrors.processCode}
            aria-required
            /* 필수인데 비어 있으면 빨간 테두리(사용자 지시 · #231). */
            containerClassName={
              values.processCode.trim() === '' ? 'routing-required-empty' : undefined
            }
            {...(codeLockReason === null ? {} : { 'aria-describedby': codeLockNoteId })}
          />
          {/* 코드 잠금 사유는 화면에 펼치지 않고 숨긴 글로만 — 「변경 불가」 라벨은 두지 않는다(omf-all-around#360). */}
          {codeLockReason !== null && (
            <span id={codeLockNoteId} className="visually-hidden">
              {codeLockReason}
            </span>
          )}
        </div>
        <div className="field-cell">
          <FieldLabel htmlFor={nameId} label={t.fields.processName} required />
          <TextField
            id={nameId}
            value={values.processName}
            onChange={(event) => onChange({ processName: event.target.value })}
            error={fieldErrors.processName}
            aria-required
            containerClassName={
              values.processName.trim() === '' ? 'routing-required-empty' : undefined
            }
          />
        </div>
        <div className="field-cell">
          <FieldLabel htmlFor={nameViId} label={t.fields.processNameVi} />
          <TextField
            id={nameViId}
            lang="vi"
            maxLength={NAME_VI_MAX}
            value={values.nameVi}
            onChange={(event) => onChange({ nameVi: event.target.value })}
            error={fieldErrors.nameVi}
          />
        </div>
        <div className="field-cell">
          <FieldLabel htmlFor={typeId} label={t.fields.processType} required />
          <Select
            id={typeId}
            value={values.processTypeCode}
            options={typeOptions}
            onChange={(value) => onChange({ processTypeCode: value })}
            invalid={fieldErrors.processTypeCode !== undefined || values.processTypeCode === ''}
            aria-required
            aria-describedby={fieldErrors.processTypeCode === undefined ? undefined : typeErrorId}
          />
          {fieldErrors.processTypeCode !== undefined && (
            <span id={typeErrorId} className="field-error">
              {fieldErrors.processTypeCode}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  );
};

interface ProcessCreateDialogProps {
  typeOptions: { value: string; label: string }[];
  onClose: () => void;
  onCreated: (saved: Process) => void;
}

/**
 * 공정 추가 팝업(사용자 지시 · #231) — 공정코드 · 공정명 · 공정 유형을 받아 등록한다. 저장 규칙 · 검증은 종전 추가와 같다.
 * 취소 단추가 닫기라 우상단 X 는 두지 않는다. 입력이 남은 채 다른 화면으로 가면 묻는다.
 */
const ProcessCreateDialog = ({ typeOptions, onClose, onCreated }: ProcessCreateDialogProps) => {
  const { client } = useApiClient();
  const codeId = useId();
  const nameId = useId();
  const nameViId = useId();
  const typeId = useId();
  const [values, setValues] = useState<ProcessFormValues>(emptyProcessFormValues);
  const [localErrors, setLocalErrors] = useState<Partial<Record<keyof ProcessFormValues, string>>>(
    {},
  );
  const isDirty = !isSameProcessValues(values, emptyProcessFormValues());

  const write = useMasterWrite<ProcessFormValues, Process>({
    request: (nextValues, headers) =>
      client.POST('/mdm/processes', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toProcessCreate(nextValues),
      }),
    etagPath: null,
    invalidateKeys: [processKeys.all],
    knownFields: PROCESS_FORM_FIELDS,
    onSuccess: onCreated,
  });
  const errors = { ...write.fieldErrors, ...localErrors };

  const change = (patch: Partial<ProcessFormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    for (const field of Object.keys(patch) as (keyof ProcessFormValues)[]) {
      write.clearFieldError(field);
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
  };

  const save = () => {
    const found = validateProcess(values);
    setLocalErrors(found);
    if (Object.keys(found).length === 0) write.write(values);
  };

  return (
    <>
      <LeaveGuard when={isDirty} />
      <Dialog
        className="dialog-icon-add"
        open
        size="sm"
        closeOnBackdropClick={false}
        showCloseButton={false}
        title={t.actions.addProcess}
        onClose={onClose}
        footer={
          <>
            <Button variant="outlined" onClick={onClose}>
              {messages.common.cancel}
            </Button>
            <Button disabled={write.isSaving} loading={write.isSaving} onClick={save}>
              {messages.common.save}
            </Button>
          </>
        }
      >
        <SaveErrorBanner error={write.error} />
        {/* 세 칸을 한 줄에 하나씩(사용자 지시 · #231). */}
        <div className="form-grid routing-process-create-form">
          <div className="field-cell">
            <FieldLabel htmlFor={codeId} label={t.fields.processCode} required />
            <TextField
              id={codeId}
              placeholder={t.dialog.processCodePlaceholder}
              value={values.processCode}
              onChange={(event) => change({ processCode: event.target.value })}
              error={errors.processCode}
              aria-required
              /* 필수인데 비어 있으면 빨간 테두리(사용자 지시 · #231). */
              containerClassName={
                values.processCode.trim() === '' ? 'routing-required-empty' : undefined
              }
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={nameId} label={t.fields.processName} required />
            <TextField
              id={nameId}
              placeholder={t.dialog.operationNamePlaceholder}
              value={values.processName}
              onChange={(event) => change({ processName: event.target.value })}
              error={errors.processName}
              aria-required
              containerClassName={
                values.processName.trim() === '' ? 'routing-required-empty' : undefined
              }
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={nameViId} label={t.fields.processNameVi} />
            <TextField
              id={nameViId}
              lang="vi"
              maxLength={NAME_VI_MAX}
              placeholder={t.dialog.processNameViPlaceholder}
              value={values.nameVi}
              onChange={(event) => change({ nameVi: event.target.value })}
              error={errors.nameVi}
            />
          </div>
          <div className="field-cell">
            <FieldLabel htmlFor={typeId} label={t.fields.processType} required />
            <Select
              id={typeId}
              placeholder={t.dialog.processTypePlaceholder}
              value={values.processTypeCode}
              options={typeOptions}
              onChange={(value) => change({ processTypeCode: value ?? '' })}
              invalid={errors.processTypeCode !== undefined || values.processTypeCode === ''}
              aria-required
              aria-describedby={
                errors.processTypeCode === undefined ? undefined : `${typeId}-error`
              }
            />
            {errors.processTypeCode !== undefined && (
              <span id={`${typeId}-error`} className="field-error">
                {errors.processTypeCode}
              </span>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
};

interface ProcessActivationDialogProps {
  intent: ActivationIntent | null;
  referenceCount: number | null;
  /** 이 공정을 쓰는 라우팅 — 있으면 사용 중지 창이 경고가 된다. */
  routingUsage: ProcessRoutingUsage | null;
  /** 대상 상자에 담을 공정 — 상세를 받기 전이면 상자를 두지 않는다. */
  process: { processCode: string; processName: string } | null;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

const ProcessActivationDialog = ({
  intent,
  referenceCount,
  routingUsage,
  process,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: ProcessActivationDialogProps) => {
  const isDeactivate = intent === 'deactivate';
  const routingCount = routingUsage?.routingCount ?? 0;
  const warnRoutings = isDeactivate && routingCount > 0;

  return (
    <Dialog
      className={isDeactivate ? 'dialog-icon-block' : 'dialog-icon-restart'}
      open={intent !== null}
      onClose={onClose}
      size="md"
      closeOnBackdropClick={false}
      /* 취소 단추가 닫기라 우상단 X 는 두지 않는다 — 공정 경로 확인 창과 같다(#231). */
      showCloseButton={false}
      title={isDeactivate ? t.dialog.deactivateProcessTitle : t.dialog.activateProcessTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
            {warnRoutings
              ? t.dialog.deactivateProcessContinue
              : isDeactivate
                ? messages.common.deactivate
                : t.actions.activateProcess}
          </Button>
        </>
      }
    >
      {banner}
      {/* 단말 사용 중지 창과 같은 짜임 — 대상 상자 · 질문 · 안내 줄(#360). */}
      <div className="users-roles-worker-dialog">
        {process !== null && (
          <div className="users-roles-worker-block">
            <span className="users-roles-worker-block-caption">
              {isDeactivate ? t.dialog.deactivateProcessCaption : t.dialog.activateProcessCaption}
            </span>
            <strong>{process.processName}</strong>
            <span>{process.processCode}</span>
          </div>
        )}
        {warnRoutings ? (
          <>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.dialog.deactivateProcessRoutingWarning(routingCount)}
            </p>
            <ul className="routing-process-usage">
              {(routingUsage?.examples ?? []).map((example) => (
                <li key={example.routingId}>
                  {t.dialog.deactivateProcessRoutingExample(
                    example.routingCode,
                    example.routingVersion,
                    example.itemCode,
                    resolveRoutingStatus(example.statusCode).label,
                  )}
                </li>
              ))}
              {routingCount > (routingUsage?.examples.length ?? 0) && (
                <li>
                  {t.dialog.deactivateProcessRoutingMore(
                    routingCount - (routingUsage?.examples.length ?? 0),
                  )}
                </li>
              )}
            </ul>
            <p>{t.dialog.deactivateProcessContinueQuestion}</p>
          </>
        ) : (
          <p>
            {isDeactivate ? t.dialog.deactivateProcessQuestion : t.dialog.activateProcessQuestion}
          </p>
        )}
        {warnRoutings ? null : isDeactivate ? (
          <>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {t.dialog.deactivateProcessDescription}
            </p>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
              <Icon name="info" size={16} aria-hidden />
              {t.dialog.deactivateProcessImpact(referenceCount)}
            </p>
          </>
        ) : (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
            <Icon name="info" size={16} aria-hidden />
            {t.dialog.activateProcessDescription}
          </p>
        )}
      </div>
    </Dialog>
  );
};
