import { AlertBanner, Breadcrumb, PageHeader, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { BoardFrame } from '../../patterns/board-frame';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { ListAddButton } from '../../patterns/po-board';
import { CodeDetailEmpty, CodeDetailPane, type LinkedProcess } from './code-detail-pane';
import { CodeFilterBar } from './code-filter-bar';
import { CodeFormPane } from './code-form-pane';
import { CodeListPane } from './code-list-pane';
import { selectableCategoryOptions } from './code-options';
import { validateCode } from './code-validation';
import { DeactivateConfirmDialog } from './deactivate-confirm-dialog';
import {
  categoryOptionsFor,
  childCountOf,
  hasChildren,
  indexById,
  isCategory,
  orderForGrouping,
} from './hierarchy';
import {
  codeToFormValues,
  emptyCodeFormValues,
  isSameCodeValues,
  toFormFieldErrors,
  toServerFieldName,
} from './mappers';
import {
  mappingKeys,
  useCodeDetail,
  useCodeList,
  useCodeOptions,
  useAllProcesses,
  useCodeReferenceCounts,
  useLinkedProcesses,
  useProcessLabels,
} from './queries';
import { ProcessMappingPane } from './process-mapping-pane';
import { resolveTab } from './tabs';
import type {
  CodeDetailResult,
  Editability,
  CodeFilters,
  CodeFormValues,
  CodeKind,
  HierarchyCode,
} from './types';
import { usePageHub } from '../../patterns/page-hub';
import { LoadErrorBanner } from '../../patterns/load-error-banner';

const t = messages.defectCauseCode;
const hub = messages.common.inspectionHub;

/**
 * 코드 잠금 사유 — 다른 기록에서 쓰는 코드는 짧은 한 줄로(사용자 시안 · #209), 그 밖(ERP 수신 등)은 공용 문구 그대로.
 * 잠김 판정의 주인은 `codeEditable` 이다(공용 문구가 정한다).
 */
const codeLockReasonOf = (editability: Editability): string | null => {
  const message = codeLockMessage(editability);
  if (message === null) return null;
  return editability.reason === 'REFERENCED' ? t.actionReasons.codeLockedReferenced : message;
};

/**
 * 폼의 현재 값과 그것이 어디서 나왔는지.
 * 「고친 것이 있는가」는 둘의 비교로 판정하고, 출처가 바뀔 때만 폼을 다시 세운다 —
 * 사용자가 입력하는 동안 값이 되돌아가면 안 된다.
 */
interface CodeFormState {
  /** 등록은 「어느 탭에서 어느 상위로 여는가」를 담은 문자열, 수정은 상세 응답 객체다. */
  source: string | CodeDetailResult;
  baseline: CodeFormValues;
  values: CodeFormValues;
}

/**
 * W-06-03 컨테이너. 입고 관리 짜임 — 위 조회 조건, 왼쪽 목록 | 오른쪽 상세(사용자 결정 2026-12-09, #360 의 목록 한 구획을 되돌림).
 * 조회 조건과 고른 코드(`open`)를 주소에 둔다. 어느 코드를 다룰지는 주소(경로)가 정한다(#208).
 */
const CodeMasterWorkspace = ({ kind }: { kind: CodeKind }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client } = useApiClient();

  const tab = resolveTab(kind);
  const adapter = tab.adapter;

  const navigate = useNavigate();
  /* 「수정」 창 — 상세 위 [수정]으로 고른 코드의 값을 고친다(#209). 등록 창은 주소(`mode=create`)가 연다. */
  const [isEditOpen, setIsEditOpen] = useState(false);

  const filters = useMemo<CodeFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      includeInactive: searchParams.get('inactive') === '1',
      // `usage=off` 는 미사용만 — 미사용 포함이 켜져 있을 때만 뜻이 있다(#209).
      inactiveOnly: searchParams.get('inactive') === '1' && searchParams.get('usage') === 'off',
      // 처분 유형 · 공정 조건(불량코드 탭 · #209) — 주소가 소유한다(새로고침 · 공유가 같은 결과).
      dispositionTypeCode:
        adapter.hasDisposition &&
        (searchParams.get('disp') === 'REWORKABLE' || searchParams.get('disp') === 'SCRAP')
          ? (searchParams.get('disp') as 'REWORKABLE' | 'SCRAP')
          : '',
      // 숫자가 아닌 값은 버린다 — 그대로 보내면 서버가 거절해 목록이 실패한다(#209 버그 수정).
      processId: /^\d+$/.test(searchParams.get('proc') ?? '')
        ? (searchParams.get('proc') ?? '')
        : '',
      page: Math.max(1, Number(searchParams.get('page')) || 1),
      size: PAGE_SIZES.find((size) => String(size) === searchParams.get('size')) ?? 20,
    }),
    [searchParams, adapter.hasDisposition],
  );

  const isCreateMode = searchParams.get('mode') === 'create';
  /* 고른 코드 — 목록 줄을 누르면 주소에 남는다(새로고침 · 공유가 같은 코드를 연다). 숫자가 아니면 버린다. */
  const openParam = searchParams.get('open') ?? '';
  const openId = /^\d+$/.test(openParam) ? Number(openParam) : null;
  /* 수정 창이 다루는 코드 — 등록 중에는 없다. */
  const selectedId = isCreateMode ? null : openId;
  /*
   * 「하위 코드 추가」(대분류 줄 끝 단추 · #360)는 `parent=<대분류 번호>` 로 연다 — 그 대분류가 상위 초기값이 된다.
   * 「대분류 추가」는 `as=category` 로 연다 — 상위 씨앗이 없다.
   */
  const isCategoryCreate = isCreateMode && searchParams.get('as') === 'category';
  const createParentSeed =
    isCreateMode && !isCategoryCreate ? Number(searchParams.get('parent') ?? '') || null : null;

  const list = useCodeList(adapter, filters);
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  /*
   * 목록은 쪽으로 나뉘어 오므로(#209) 상세 코드의 대분류가 다른 쪽에 있을 수 있다 — 그룹 머리글과 상위 판정은
   * 선택지용 전체 목록까지 합친 색인으로 한다. 그래야 다른 쪽의 대분류 밑 상세가 「상위를 찾을 수 없는 코드」로 가지 않는다.
   */
  const options = useCodeOptions(adapter, true);
  const byId = useMemo(() => indexById([...options.items, ...items]), [options.items, items]);
  const rows = useMemo(() => orderForGrouping(items, byId), [items, byId]);
  const processLabelOf = useProcessLabels();

  const selected = selectedId === null ? null : (byId.get(selectedId) ?? null);

  /* 등록 창을 여는 동안에도 오른쪽 상세는 고른 코드를 그대로 보인다. */
  const detail = useCodeDetail(adapter, openId);

  /*
   * 폼의 기준값 출처. 수정은 상세 응답 객체가, 등록은 「어느 탭에서 어느 상위로 여는가」가 정한다.
   * 출처가 그대로면 다시 세우지 않아 사용자가 입력하는 동안 값이 서버 값으로 되돌아가지 않는다.
   * 캐시가 같은 값을 돌려주면 객체 동일성이 유지되므로 다시 세우지 않는다.
   */
  const formSource: string | CodeDetailResult | null = isCreateMode
    ? `create:${adapter.kind}:${String(createParentSeed ?? '')}`
    : (detail.data ?? null);

  const [formState, setFormState] = useState<CodeFormState | null>(null);

  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded =
      typeof formSource === 'string'
        ? emptyCodeFormValues(createParentSeed === null ? '' : String(createParentSeed))
        : codeToFormValues(formSource.code);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const formValues = formState?.values ?? emptyCodeFormValues();
  const isDirty = formState !== null && !isSameCodeValues(formState.values, formState.baseline);

  /** 보내기 전에 화면에서 잡은 오류. 저장을 누른 뒤에만 세운다 — 입력 도중에 붉은 글씨를 띄우지 않는다. */
  const [localFieldErrors, setLocalFieldErrors] = useState<
    Partial<Record<keyof CodeFormValues, string>>
  >({});

  const write = useMasterWrite<CodeFormValues, HierarchyCode>({
    request: (values, headers) =>
      isCreateMode
        ? // 등록에는 낙관적 잠금이 없다 — 계약이 If-Match를 요구하지 않는다.
          adapter.create(client, values, headers)
        : adapter.update(
            client,
            selectedId ?? 0,
            values,
            // 화면에 입력칸이 없는 값을 그대로 되돌려 보낸다 — 빠뜨리면 조용히 지워진다.
            detail.data?.processId ?? null,
            headers,
          ),
    // 잠금 토큰은 상세 경로에 보관돼 있다. 저장 응답의 ETag도 같은 경로로 갱신돼 연속 수정이 된다.
    etagPath: selectedId === null ? null : adapter.detailPath(selectedId),
    // 공정 매핑 탭도 불량코드 목록을 따로 캐시한다 — 함께 무효화한다(omf-all-around#388).
    invalidateKeys: [adapter.keys.all, mappingKeys.all],
    // 어댑터가 아는 세 이름만 인라인으로 낸다. 그 밖의 이름은 훅이 배너로 올린다.
    knownFields: Object.values(adapter.serverFields),
    onSuccess: (saved) => {
      setLocalFieldErrors({});

      if (isCreateMode) {
        // 등록하면 창을 닫고 새 코드를 고른다 — 오른쪽 상세에 바로 선다.
        updateParams({ mode: null, as: null, parent: null, open: String(saved.id) });
        toast.show({ variant: 'success', description: messages.common.created });
        return;
      }

      const next = codeToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      setIsEditOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);
  /* 확인 창이 사용 중지인지 재사용인지 — 고른 코드의 사용 여부가 정한다(#209). */
  const statusMode: 'deactivate' | 'activate' =
    detail.data?.code.isActive === false ? 'activate' : 'deactivate';

  const deactivateWrite = useMasterWrite<void, HierarchyCode>({
    request: (_variables, headers) =>
      statusMode === 'activate'
        ? adapter.activate(client, selectedId ?? 0, headers)
        : adapter.deactivate(client, selectedId ?? 0, headers),
    /*
     * 잠금 토큰은 상세 경로에 보관돼 있다. 요청 경로(`…:deactivate`)로 꺼내면 언제나 비어 있어
     * 사용 중지가 전부 실패한다.
     */
    etagPath: selectedId === null ? null : adapter.detailPath(selectedId),
    // 응답에 ETag가 없어 보관된 토큰이 낡는다 — 상세까지 무효화해야 다음 쓰기가 된다.
    // 공정 매핑 탭의 불량코드 목록도 함께 무효화한다(omf-all-around#388).
    invalidateKeys: [adapter.keys.all, mappingKeys.all],
    // 대응하는 입력칸이 없다 — 필드 오류도 전부 배너로 올린다.
    knownFields: [],
    onSuccess: () => {
      setIsDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    setSearchParams(next);
  };

  // 조회 조건은 화면 상태가 아니라 주소가 소유한다 — 새로고침·뒤로가기·공유가 같은 결과를 낸다.
  // 조건을 바꾸면 1쪽으로 돌아간다 — 지난 쪽 번호가 새 결과의 범위 밖일 수 있다(#209).
  const handleApplyFilters = (next: CodeFilters) => {
    updateParams({
      q: next.q === '' ? null : next.q,
      inactive: next.includeInactive ? '1' : null,
      usage: next.includeInactive && next.inactiveOnly ? 'off' : null,
      disp: next.dispositionTypeCode === '' ? null : next.dispositionTypeCode,
      proc: next.processId === '' ? null : next.processId,
      page: null,
      size: next.size === 20 ? null : String(next.size),
    });
  };

  const openCreateForm = (patch: Record<string, string | null>) => {
    write.reset();
    setLocalFieldErrors({});
    setIsEditOpen(false);
    updateParams({ mode: 'create', as: null, parent: null, ...patch });
  };

  /** 창의 「취소」 — 고친 값을 버리고 닫는다. 등록 창은 주소에서 `mode` 를 지워 닫는다. */
  const closeForm = () => {
    setLocalFieldErrors({});
    write.reset();
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setIsEditOpen(false);
    if (isCreateMode) updateParams({ mode: null, as: null, parent: null });
  };

  /** 값을 고치는 중에 옛 오류가 남아 있으면 무엇을 고쳐야 하는지 알 수 없다. */
  const changeFormValues = (patch: Partial<CodeFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch) as (keyof CodeFormValues)[]) {
      write.clearFieldError(toServerFieldName(field, adapter.serverFields));
      setLocalFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSave = () => {
    const errors = validateCode(formValues, {
      items: options.items,
      editingId: selectedId,
      /*
       * 수정에서는 폼의 기준값이 곧 「서버에 저장돼 있는 상위」다 — 저장에 성공하면 함께 갱신된다.
       * 등록에는 저장된 상위가 **없다.** 그때의 기준값은 「상세 추가」가 심은 씨앗이지 서버 값이
       * 아니므로 넘기지 않는다 — 값의 이름과 실제가 어긋난 채로 두면 다음 사람이 또 넘긴다.
       */
      savedParentId: isCreateMode ? '' : (formState?.baseline.parentId ?? ''),
    });
    setLocalFieldErrors(errors);

    // 화면에서 잡히는 오류는 서버로 보내지 않는다.
    if (Object.keys(errors).length > 0) return;

    write.write(formValues);
  };

  /**
   * 저장 충돌을 푸는 유일한 경로. 계약이 덮어쓰기 강제를 제공하지 않으므로
   * 최신 값을 받아 다시 입력하는 수밖에 없고, 입력한 내용은 사라진다.
   */
  const handleReloadDetail = () => {
    write.reset();
    setLocalFieldErrors({});
    setFormState(null);
    void detail.refetch();
  };

  /**
   * 선택 목록이 잘리거나 실패했다는 사실을 폼 위에 낸다.
   * 알리지 않으면 선택칸이 이유 없이 비어 보이고 사용자는 값이 사라진 줄 안다.
   */
  const optionsNotice = (): ReactNode => {
    if (options.isError) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (options.truncated) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  };

  /*
   * 하위가 있는 코드에 상위를 지정하면 그 하위가 3계층이 된다(차단 R3).
   * 선택칸을 잠그고 사유를 붙이는 것이 1차 방어이고, validateCode가 2차 방어다.
   */
  const parentLockReason =
    selectedId !== null && hasChildren(options.items, selectedId)
      ? t.actionReasons.parentLockedByChildren
      : null;

  const parentOptions = selectableCategoryOptions(
    categoryOptionsFor(options.items, selectedId),
    formValues.parentId,
    options,
  );

  /*
   * 하위가 딸린 대분류를 중지하면 영향 범위가 넓다. 누르기 전에 그 건수를 보인다.
   * 표가 쪽으로 나뉘므로(#209) 쪽 목록이 아니라 미사용까지 받은 전체 목록에서 **사용 중인 하위만** 센다
   * (#209 버그 수정 — 이미 미사용인 하위는 중지 영향이 없다).
   */
  const selectedCode = selected ?? detail.data?.code ?? null;
  const activeChildCount =
    selectedCode !== null && isCategory(selectedCode)
      ? childCountOf(
          options.items.filter((item) => item.isActive),
          selectedCode.id,
        )
      : 0;
  const deactivateChildCount = activeChildCount > 0 ? activeChildCount : null;

  /* 「사용된 기록」 열 — 보이는 줄과 그 대분류 머리 줄, 고른 코드의 상세를 읽는다(#360). */
  const referenceIds = useMemo(
    () => [
      ...new Set([
        ...rows.flatMap((row) => (row.parentId === null ? [row.id] : [row.id, row.parentId])),
        ...(openId === null ? [] : [openId]),
      ]),
    ],
    [rows, openId],
  );
  const referenceCounts = useCodeReferenceCounts(adapter, referenceIds);

  /* 오른쪽 상세에 설 코드 — 목록 줄이 있으면 바로, 다른 쪽에 있으면 상세 응답으로 그린다. */
  const openCode = openId === null ? null : (byId.get(openId) ?? detail.data?.code ?? null);
  const openChildren = useMemo(
    () =>
      openCode === null || !isCategory(openCode)
        ? []
        : options.items
            .filter((item) => item.parentId === openCode.id && item.id !== openCode.id)
            .sort((left, right) => left.code.localeCompare(right.code)),
    [openCode, options.items],
  );

  /*
   * 「연결 공정」 — 보이는 상세 줄 · 고른 대분류의 하위 · 고른 상세 코드의 연결 공정(공정 연결 탭과 같은 캐시).
   * 대분류는 연결 대상이 아니라 읽지 않는다.
   */
  const linkedIds = useMemo(
    () => [
      ...new Set([
        ...rows.filter((row) => !isCategory(row)).map((row) => row.id),
        ...openChildren.map((child) => child.id),
        ...(openCode === null || isCategory(openCode) ? [] : [openCode.id]),
      ]),
    ],
    [rows, openChildren, openCode],
  );
  const linked = useLinkedProcesses(linkedIds);
  const linkedCountOf = (id: number): number | null => linked.get(id)?.length ?? null;
  const allProcesses = useAllProcesses();
  const processById = useMemo(
    () => new Map((allProcesses.data?.items ?? []).map((process) => [process.processId, process])),
    [allProcesses.data],
  );
  const openLinkedProcesses: LinkedProcess[] | null =
    openCode === null
      ? null
      : (linked.get(openCode.id)?.map((mapping) => {
          const process = processById.get(mapping.processId);
          return {
            processId: mapping.processId,
            processName: process?.processName ?? mapping.processName ?? String(mapping.processId),
            processCode: process?.processCode ?? '',
          };
        }) ?? null);

  /** 목록 줄을 고른다 — 열린 수정 창은 닫는다(다른 코드의 값이 남지 않게). */
  const pickCode = (id: number | null): void => {
    setIsEditOpen(false);
    write.reset();
    setLocalFieldErrors({});
    updateParams({ open: id === null ? null : String(id) });
  };

  /* 상세 위 [수정] · [사용 중지] — 상세 응답(잠금 토큰 · 사용 여부)을 받은 뒤에 누를 수 있다. */
  const actionsReady = openId !== null && detail.data?.code.id === openId;
  const openEditForm = (): void => {
    write.reset();
    setLocalFieldErrors({});
    setIsEditOpen(true);
  };
  const openStatusConfirm = (): void => {
    deactivateWrite.reset();
    setIsDeactivateOpen(true);
  };

  const listTotal = list.data?.page.total;
  const codeListPane = (
    <CodeListPane
      adapter={adapter}
      rows={rows}
      byId={byId}
      isLoading={list.isPending}
      appliedFilters={filters}
      onApplyFilters={handleApplyFilters}
      pageMeta={list.data?.page ?? { page: filters.page, size: filters.size, total: 0 }}
      onChangePage={(page) => updateParams({ page: page === 1 ? null : String(page) })}
      onChangePageSize={(size) =>
        updateParams({ page: null, size: size === 20 ? null : String(size) })
      }
      referenceCountOf={(id) => referenceCounts.get(id) ?? null}
      linkedProcessCountOf={linkedCountOf}
      selectedId={openId}
      onPick={(id) => pickCode(id)}
      onUnpick={() => pickCode(null)}
      loadError={
        list.isError ? (
          <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
        ) : null
      }
    />
  );

  const detailPane = (): ReactNode => {
    if (openId === null) return <CodeDetailEmpty />;
    if (openCode === null) {
      if (detail.isError)
        return <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />;
      return (
        <div role="status" aria-label={t.loading.codeDetail}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <>
        {/* 상세(잠금 토큰)를 못 받으면 [수정] · [사용 중지]를 누를 수 없다 — 까닭을 알린다. */}
        {detail.isError && (
          <div className="banner-slot">
            <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
          </div>
        )}
        <CodeDetailPane
          adapter={adapter}
          code={openCode}
          parent={openCode.parentId === null ? null : (byId.get(openCode.parentId) ?? null)}
          children={openChildren}
          referenceCountOf={(id) => referenceCounts.get(id) ?? null}
          linkedProcessCountOf={linkedCountOf}
          linkedProcesses={openLinkedProcesses}
          actionsReady={actionsReady}
          onEdit={openEditForm}
          onToggleActive={openStatusConfirm}
          onAddChild={() => openCreateForm({ parent: String(openCode.id) })}
          onPickChild={(id) => pickCode(id)}
          onGoMapping={() => void navigate(TAB_PATHS.mapping)}
        />
      </>
    );
  };

  const formTitle = (): string => {
    if (!isCreateMode) return t.dialog.editTitle(adapter.labels.tab);
    return createParentSeed === null
      ? t.dialog.createCategoryTitle(adapter.labels.tab)
      : t.dialog.createChildTitle(adapter.labels.tab);
  };

  const renderForm = (formMode: 'create' | 'edit'): ReactNode => (
    <CodeFormPane
      adapter={adapter}
      mode={formMode}
      title={formTitle()}
      values={formValues}
      onChange={changeFormValues}
      // 로컬 검증 결과가 서버 오류를 덮는다 — 지금 고칠 수 있는 것을 먼저 보인다.
      fieldErrors={{
        ...toFormFieldErrors(write.fieldErrors, adapter.serverFields),
        ...localFieldErrors,
      }}
      banner={
        <>
          {optionsNotice()}
          <SaveErrorBanner
            error={write.error}
            onReload={formMode === 'edit' ? handleReloadDetail : undefined}
          />
        </>
      }
      codeLockReason={
        formMode === 'edit' && detail.data !== undefined
          ? codeLockReasonOf(detail.data.editability)
          : null
      }
      parentOptions={parentOptions}
      parentLockReason={parentLockReason}
      /*
       * 상세를 추가할 때만 상위에 필수 표시를 붙인다 — 표시뿐, 저장 규칙은 그대로다.
       * 수정에서는 붙이지 않는다 — 상위를 비워 대분류로 되돌리는 것이 허용되므로 표시와 규칙이 어긋난다(#209 버그 수정).
       */
      parentRequired={formMode === 'create' && createParentSeed !== null}
      isDirty={isDirty}
      isSaving={write.isSaving}
      onSave={handleSave}
      onCancel={closeForm}
    />
  );

  /** 창은 열 때만 붙인다 — 닫힌 창을 남겨 두면 지난 값이 그대로 살아 있다. */
  const renderFormDialog = (): ReactNode => {
    if (isCreateMode) return formState === null ? null : renderForm('create');
    if (isEditOpen && detail.data !== undefined && formState !== null) return renderForm('edit');
    return null;
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:defect-cause-code:split"
        initialRatio={0.55}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.filters.label,
          content: (
            <div
              className="pane po-board-filter inspection-standard-search defect-cause-search"
              role="search"
            >
              <CodeFilterBar
                adapter={adapter}
                appliedFilters={filters}
                onApplyFilters={handleApplyFilters}
                processLabelOf={processLabelOf}
              />
            </div>
          ),
        }}
        list={{
          label: t.panes.list(adapter.labels.tab),
          count: listTotal,
          /* 대분류 추가는 제목 줄 맨 오른쪽 「+ 대분류」(사용자 결정 2026-12-05). 하위 코드 추가는 대분류 상세에서 한다. */
          action: (
            <ListAddButton
              label={t.actions.addCategoryTarget}
              onClick={() => openCreateForm({ as: 'category' })}
            />
          ),
          content: codeListPane,
        }}
        detail={{
          label: t.detail.title(adapter.labels.tab),
          content: detailPane(),
          openKey: openId === null ? null : String(openId),
        }}
      />

      {renderFormDialog()}

      <DeactivateConfirmDialog
        open={isDeactivateOpen}
        mode={statusMode}
        onClose={() => setIsDeactivateOpen(false)}
        onConfirm={() => deactivateWrite.write(undefined)}
        isSaving={deactivateWrite.isSaving}
        childCount={deactivateChildCount}
        target={
          detail.data === undefined
            ? undefined
            : { code: detail.data.code.code, name: detail.data.code.name }
        }
        // 충돌은 상세를 다시 받아 잠금 토큰을 갱신하면 풀린다. 버릴 입력이 없다.
        banner={<SaveErrorBanner error={deactivateWrite.error} onReload={handleReloadDetail} />}
      />
    </>
  );
};

type ScreenTab = 'defect' | 'mapping';

/** 하위 탭마다 고유 주소 — 「품질 코드 관리」 탭 막대 한 줄에 선다(사용자 지시 · #208). */
const TAB_PATHS: Record<ScreenTab, string> = {
  defect: '/master-data/defect-cause-code',
  mapping: '/master-data/defect-process-mapping',
};

interface DefectCauseCodeScreenProps {
  /** 보일 하위 탭. 주소가 정한다 — 종전 주소(불량코드)는 비워 둔다. */
  tab?: ScreenTab;
}

/**
 * W-06-03의 현상·공정 매핑 두 축(원인은 #239 에서 없앴다). 하위 탭은 셸 탭 막대(주소)로 고른다 — 화면 안 탭 줄은 두지 않는다(#208).
 * 다른 하위 탭 화면은 렌더하지 않아 숨은 요청을 만들지 않는다.
 */
export const DefectCauseCodeScreen = ({ tab }: DefectCauseCodeScreenProps) => {
  const hub = usePageHub();
  const [searchParams] = useSearchParams();

  /*
   * 종전 주소 `?tab=mapping` 은 새 주소로 옮긴다(다른 질의값은 그대로) — 북마크·다른 화면 연결이 산다.
   * 원인코드 탭은 없앴다(omf-all-around#239) — `?tab=cause` 는 불량코드로 떨어진다.
   */
  const legacyTab = searchParams.get('tab');
  if (tab === undefined && legacyTab === 'mapping') {
    const rest = new URLSearchParams(searchParams);
    rest.delete('tab');
    const search = rest.toString();
    return (
      <Navigate
        replace
        to={{ pathname: TAB_PATHS[legacyTab], search: search === '' ? '' : `?${search}` }}
      />
    );
  }

  const activeTab: ScreenTab = tab ?? 'defect';

  return (
    <>
      {/* 탭 묶음 안이면 탭 막대가 화면 이름을 말한다 — 경로·제목을 세우지 않는다(#208 · 검사 기준 탭과 같다). */}
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      {/* key — 하위 탭을 옮기면 폼·선택 상태를 새로 세운다. 탭끼리 상태가 섞이지 않는다. */}
      {activeTab === 'mapping' ? (
        <ProcessMappingPane key="mapping" />
      ) : (
        <CodeMasterWorkspace key={activeTab} kind={activeTab} />
      )}
    </>
  );
};
