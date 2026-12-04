import { AlertBanner, Breadcrumb, PageHeader, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { InfoTip } from '../../patterns/info-tip';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { requireIfMatch, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { ProductStockShortcut } from '../../patterns/product-stock-shortcut';
import { ScreenHeader } from '../../patterns/screen-header';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { stageOf } from './codes';
import { FilterBar } from './filter-bar';
import {
  EMPTY_FILTERS,
  hasSelection,
  isPeriodContractBlocked,
  LIST_PAGE_SIZES,
  readFilters,
  readPage,
  readPageSize,
  readSelection,
  toAppliedSearchParams,
  toListQuery,
  withSelection,
  type Selection,
  type TargetFilters,
} from './filters';
import { LoadErrorBanner } from './load-error';
import { toFollowUpStates, toRegisterLock, toRequestLock } from './lock';
import {
  useDefectWarehouseOptions,
  useDepartmentOptions,
  useSeverityOptions,
  useUomLookup,
} from './lookups';
import {
  descriptionWarning,
  EMPTY_NONCONFORMANCE_FORM,
  hasNonconformanceInput,
  toNonconformanceCreateBody,
  validateNonconformanceForm,
  type NonconformanceFormValue,
} from './nonconformance-form';
import { toPageView } from './pagination';
import { toProgressSteps } from './progress';
import { ProgressStepper } from './progress-stepper';
import {
  nonconformanceDetailPath,
  requestKeys,
  useDecisions,
  useNonconformanceDetail,
  useTargetList,
} from './queries';
import { RegisterPane } from './register-pane';
import {
  defaultRequestForm,
  hasRequestInput,
  toDispositionRequestBody,
  validateRequestForm,
  type RequestFormValue,
} from './request-form';
import { RequestPane } from './request-pane';
import { ResultPane } from './result-pane';
import { TargetHeader } from './target-header';
import { TargetList } from './target-list';
import {
  formatQty,
  toCandidateRow,
  toDecisionRow,
  toNonconformanceRow,
  type DispositionRequest,
  type Nonconformance,
  type NonconformanceCreate,
  type TargetRow,
} from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * 등록 쓰기 변수 — **대상 LOT을 함께 싣는다.** 멱등 키의 지문이 여기서 나오므로 본문만 두면 다른
 * LOT에 같은 내용을 등록할 때 같은 키가 나간다(공유계약 C-1).
 */
interface RegisterVariables {
  lotId: number;
  body: NonconformanceCreate;
}

interface RequestVariables {
  nonconformanceId: number;
  body: DispositionRequest;
}

const selectionKeyOf = (selection: Selection): string =>
  `${String(selection.lotId)}:${String(selection.nonconformanceId)}`;

/**
 * 목록 줄에 상세를 겹친다 — 등록 직후 목록이 아직 낡았을 때 상세가 이미 아는 부적합 번호·상태를
 * 화면이 먼저 따른다. 후보 줄의 입고 정보(반품 전표·거래처)는 상세에 없으므로 줄 쪽을 남긴다.
 */
const overlayDetail = (
  row: TargetRow | null,
  detail: Nonconformance | undefined,
): TargetRow | null => {
  if (detail === undefined) return row;
  const fromDetail = toNonconformanceRow(detail);
  if (row === null) return fromDetail;

  return {
    ...row,
    nonconformanceId: detail.nonconformanceId,
    nonconformanceNo: detail.nonconformanceNo,
    stage: stageOf(detail.statusCode),
    stageCodeText: detail.statusCode,
    quantity: row.quantity ?? fromDetail.quantity,
    qtyText: row.quantity === null ? fromDetail.qtyText : row.qtyText,
  };
};

export const DispositionRequestScreen = () => {
  const t = messages.dispositionRequest;
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selection = useMemo(() => readSelection(searchParams), [searchParams]);
  const listQuery = useMemo(() => toListQuery(filters, page, pageSize), [filters, page, pageSize]);

  const list = useTargetList(listQuery);
  const isListBlocked = isPeriodContractBlocked(listQuery);
  const rows = useMemo<TargetRow[]>(() => {
    if (list.data === undefined) return [];
    return list.data.source === 'candidates'
      ? list.data.data.items.map(toCandidateRow)
      : list.data.data.items.map(toNonconformanceRow);
  }, [list.data]);
  const pageView = toPageView(list.data?.data.page ?? { page, size: 0, total: 0 }, rows.length);

  /* 고른 줄 — 부적합이 있으면 그 번호로, 없으면 LOT으로 찾는다. 목록에 없어도 상세가 있으면 상세로 선다. */
  const matchedRow = useMemo(() => {
    if (!hasSelection(selection)) return null;
    return (
      rows.find(
        (row) =>
          (selection.nonconformanceId !== null &&
            row.nonconformanceId === selection.nonconformanceId) ||
          (selection.nonconformanceId === null &&
            selection.lotId !== null &&
            row.lotId === selection.lotId),
      ) ?? null
    );
  }, [rows, selection]);
  /*
   * 주소에 LOT만 있어도 그 줄이 이미 부적합을 가지면 그 번호를 따른다 — 상세(잠금 토큰)와 처분이 그
   * 번호로 서야 ②가 제대로 열린다. 다른 화면이 `?lot=`만 들고 진입하는 길이 있다.
   */
  const activeNonconformanceId = selection.nonconformanceId ?? matchedRow?.nonconformanceId ?? null;
  const detail = useNonconformanceDetail(activeNonconformanceId);
  const decisions = useDecisions(activeNonconformanceId);
  const uoms = useUomLookup();
  const severity = useSeverityOptions();
  const warehouses = useDefectWarehouseOptions();
  const departments = useDepartmentOptions();
  const activeRow = useMemo(
    () => overlayDetail(matchedRow, detail.data),
    [matchedRow, detail.data],
  );
  const activeRowKey = matchedRow?.key ?? null;

  const detailError = detail.isError ? toApiError(detail.error) : null;
  const isDetailNotFound = detailError?.kind === 'http' && detailError.status === 404;
  const decisionRows = useMemo(
    () => (decisions.data?.items ?? []).map(toDecisionRow),
    [decisions.data],
  );

  const [registerForm, setRegisterForm] =
    useState<NonconformanceFormValue>(EMPTY_NONCONFORMANCE_FORM);
  const [requestForm, setRequestForm] = useState<RequestFormValue>(defaultRequestForm(null));
  const [showRegisterErrors, setShowRegisterErrors] = useState(false);
  const [showRequestErrors, setShowRequestErrors] = useState(false);
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  /* 선택이 바뀌면 두 폼을 비운다 — 다른 대상의 입력이 따라오지 않게. 의뢰 수량은 대상 전량이 기본이다. */
  const selectionKey = selectionKeyOf(selection);
  const activeQuantity = activeRow?.quantity ?? null;
  useEffect(() => {
    setRegisterForm(EMPTY_NONCONFORMANCE_FORM);
    setShowRegisterErrors(false);
    setShowRequestErrors(false);
  }, [selectionKey]);
  useEffect(() => {
    setRequestForm(defaultRequestForm(activeQuantity));
  }, [selectionKey, activeQuantity]);

  /** ① 부적합 등록 — 신규라 낙관적 잠금이 없다. 등록은 되돌릴 수 없어 키를 적용될 때까지 지킨다. */
  const register = useMasterWrite<RegisterVariables, Nonconformance>({
    request: (variables, headers) =>
      client.POST('/quality/nonconformances', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: variables.body,
      }),
    etagPath: null,
    invalidateKeys: [requestKeys.all],
    knownFields: ['severityCode', 'description', 'responsibleDepartmentId', 'lots'],
    keyLifetime: 'until-applied',
    onSuccess: (created) => {
      toast.show({ variant: 'success', description: t.register.success });
      setRegisterForm(EMPTY_NONCONFORMANCE_FORM);
      setShowRegisterErrors(false);
      /*
       * ⭐ 주소에 부적합 번호를 심는다 — 그래야 상세가 서고(잠금 토큰이 여기서 온다) ②가 열린다.
       * 목록이 다시 오기 전에도 화면은 「등록됐다」를 안다.
       */
      setSearchParams((current) =>
        withSelection(current, {
          lotId: activeRow?.lotId ?? null,
          nonconformanceId: created.nonconformanceId,
        }),
      );
    },
  });

  /**
   * ② 판정 의뢰 — 토큰은 부적합 «상세»가 내린다(공유계약 B-1). 상태 전이라 되돌릴 수 없고, 서버가
   * 거절한 409는 구조화 코드로 되말한다(`message` 원문은 표시하지 않는다 · 공유계약 A-9 ⓑ).
   */
  const request = useMasterWrite<RequestVariables, Nonconformance>({
    request: async (variables, headers) => {
      const result = await client.POST(
        '/quality/nonconformances/{nonconformanceId}:request-disposition',
        {
          params: {
            path: { nonconformanceId: variables.nonconformanceId },
            header: {
              'Idempotency-Key': headers['Idempotency-Key'],
              'If-Match': requireIfMatch(headers),
            },
          },
          body: variables.body,
        },
      );

      if (result.response.status !== 409 || !isRecord(result.error)) return result;

      const raw = result.error as Record<string, unknown>;
      if (raw.code === 'INVALID_STATE') {
        return { ...result, error: { ...raw, message: t.request.conflict.invalidState } };
      }
      if (raw.code === 'REQUESTED_QTY_EXCEEDED' || raw.code === 'DISPOSITION_QTY_EXCEEDED') {
        return { ...result, error: { ...raw, message: t.request.conflict.qtyExceeded } };
      }

      return result;
    },
    etagPath:
      activeNonconformanceId === null ? null : nonconformanceDetailPath(activeNonconformanceId),
    invalidateKeys: [requestKeys.all],
    knownFields: ['requestedQty', 'uomId', 'remarks'],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.request.success });
      setShowRequestErrors(false);
    },
  });

  const registerErrors = { ...validateNonconformanceForm(registerForm), ...register.fieldErrors };
  const requestErrors = {
    ...validateRequestForm(requestForm, activeQuantity),
    ...request.fieldErrors,
  };
  const registerLock = toRegisterLock({
    row: activeRow,
    severityReady: severity.options.length > 0,
    isSaving: register.isSaving,
    writeError: register.error,
  });
  const requestLock = toRequestLock({
    row: activeRow,
    detail: {
      isPending: detail.isPending && activeNonconformanceId !== null,
      isError: detail.isError,
    },
    isSaving: request.isSaving,
    writeError: request.error,
  });
  const uomLabel = activeRow === null ? '' : lookupDisplayLabel(uoms, activeRow.uomId);

  const apply = (next: TargetFilters, nextPage = 1): void => {
    setSearchParams((current) => toAppliedSearchParams(current, next, nextPage));
  };

  /* 고른 줄을 다시 눌러 풀 때 적던 ①·② 입력이 사라지는가 — 있으면 먼저 묻는다(#360). */
  const deselectConfirm = useDeselectConfirm();
  const hasFormInput =
    hasNonconformanceInput(registerForm) || hasRequestInput(requestForm, activeQuantity);

  const select = (row: TargetRow): void => {
    const same = row.key === activeRowKey;
    const apply = (): void =>
      setSearchParams((current) =>
        withSelection(
          current,
          same
            ? { lotId: null, nonconformanceId: null }
            : { lotId: row.lotId, nonconformanceId: row.nonconformanceId },
        ),
      );
    if (same) deselectConfirm.request(hasFormInput, apply);
    else apply();
  };

  const saveRegister = (): void => {
    setShowRegisterErrors(true);
    if (activeRow === null || activeRow.lotId === null) return;
    const body = toNonconformanceCreateBody(registerForm, activeRow);
    if (body === undefined) return;
    register.write({ lotId: activeRow.lotId, body });
  };

  const saveRequest = (): void => {
    setShowRequestErrors(true);
    if (activeRow === null || activeRow.nonconformanceId === null) return;
    const body = toDispositionRequestBody(requestForm, activeQuantity, activeRow.uomId);
    if (body === undefined) return;
    request.write({ nonconformanceId: activeRow.nonconformanceId, body });
  };

  /**
   * 적용 여부를 모르는 저장에서 빠져나가는 길 — 서버 상태를 다시 읽고 오류 표시를 지운다.
   * **멱등 키는 버리지 않는다**(훅이 그렇게 둔다).
   */
  const checkOutcome = (): void => {
    void queryClient.invalidateQueries({ queryKey: requestKeys.all });
    register.reset();
    request.reset();
  };

  const steps = toProgressSteps(activeRow?.stage ?? null, activeRow !== null);
  /* 대상 수량 전량을 부적합으로 등록한다는 안내 — 대상이 있고 아직 등록 전일 때만. */
  const registerQtyNote =
    activeRow === null || activeRow.quantity === null || activeRow.nonconformanceId !== null
      ? undefined
      : t.register.qtyNote(formatQty(activeRow.quantity), uomLabel);
  const followUp = toFollowUpStates(decisionRows);

  return (
    <>
      <ProductStockShortcut />
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      {/*
       * 상단 설명 띠(판정은 품질 화면에서 · 여기서는 등록과 의뢰)는 걷었다 — 화면 설명이고, 판정이 품질 화면
       * 몫이라는 것은 진행 단계 「판정 (품질 화면)」과 「② 판정 의뢰」 제목 옆 ⓘ 가 말한다(관리웹 정리 시안 A).
       */}
      {/*
       * 목록 | 상세 — 공용 분할(가운데 폭 막대 · 상하 배치의 높이 막대 · [좌우 | 상하] 배치 단추 · 목록 접기 · #360).
       * 상자 안 조회 · 목록 · 등록 · 의뢰 · 결과는 그대로 옮겼다.
       */}
      <ListDetailWorkspace
        storageKey="omf-mes:disposition-request"
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.data.page.total,
          className: 'disposition-request-list-pane',
          content: (
            <>
              <FilterBar
                applied={filters}
                warehouses={warehouses}
                onApply={(next) => apply(next)}
                onRemoveFilter={(key) => apply({ ...filters, [key]: '' })}
                onReset={() => apply(EMPTY_FILTERS)}
              />
              {/*
            ⛔ **부를 수 없는 조건임을 목록 «위»에 세운다** — 통보 186 · 공유계약 L-3-2 ⑷
            (`filters.ts`의 `NonconformanceListQuery` 주석에 사유 전문이 있다).

            빈 목록으로 두면 적체 관리 화면에서 「부적합이 없다」로 읽힌다 — 미처리 건이 있는데
            없는 것으로 보이는 것이 이 화면에서 가장 나쁜 오독이다.
          */}
              {isListBlocked ? (
                <AlertBanner variant="warning">{t.periodContractBlocked}</AlertBanner>
              ) : null}
              <TargetList
                rows={rows}
                isLoading={list.isPending && !isListBlocked}
                error={
                  list.isError ? (
                    <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
                  ) : null
                }
                page={pageView}
                selectedKey={activeRowKey}
                onSelect={select}
                onChangePage={(nextPage) => apply(filters, nextPage)}
                pageSizes={LIST_PAGE_SIZES}
                /* 쪽 이동과 같다 — 첫 쪽부터 그 크기로 다시 받는다. */
                onChangePageSize={(nextSize) =>
                  setSearchParams((current) => toAppliedSearchParams(current, filters, 1, nextSize))
                }
              />
            </>
          ),
        }}
        detail={{
          /* 상세 묶음(선택한 대상 → ① 등록 → ② 의뢰 → ③ 결과)의 이름 — 안 상자 이름과 겹치지 않게 등록 · 의뢰로 부른다. */
          label: `${t.panes.register} · ${t.panes.request}`,
          bare: true,
          className: 'disposition-request-side',
          content: (
            <>
              <section className="pane disposition-request-pane" aria-label={t.panes.target}>
                <h2 className="pane-title">{t.panes.target}</h2>
                <TargetHeader
                  row={activeRow}
                  detail={{
                    isPending: detail.isPending && activeNonconformanceId !== null,
                    isError: detail.isError,
                    isNotFound: isDetailNotFound,
                    error: detail.error,
                    view: detail.data ?? null,
                  }}
                  uoms={uoms}
                  onRetry={() => void detail.refetch()}
                />
                <ProgressStepper steps={steps} />
              </section>
              <section className="pane disposition-request-pane" aria-label={t.panes.register}>
                {/* 대상 수량 전량을 등록한다는 사실은 제목 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */}
                <h2 className="pane-title">
                  <span className="info-label">
                    {t.panes.register}
                    {registerQtyNote !== undefined && <InfoTip text={registerQtyNote} />}
                  </span>
                </h2>
                <RegisterPane
                  value={registerForm}
                  errors={showRegisterErrors ? registerErrors : register.fieldErrors}
                  warning={descriptionWarning(registerForm)}
                  severity={severity}
                  departments={departments}
                  lock={registerLock}
                  onCheckOutcome={checkOutcome}
                  writeError={register.error}
                  isSaving={register.isSaving}
                  canCancel={hasNonconformanceInput(registerForm)}
                  onChange={(next) => {
                    if (next.severityCode !== registerForm.severityCode)
                      register.clearFieldError('severityCode');
                    if (next.description !== registerForm.description)
                      register.clearFieldError('description');
                    setRegisterForm(next);
                  }}
                  onSave={saveRegister}
                  onCancel={() => {
                    setRegisterForm(EMPTY_NONCONFORMANCE_FORM);
                    setShowRegisterErrors(false);
                    register.reset();
                  }}
                  onReload={checkOutcome}
                />
              </section>
              <section className="pane disposition-request-pane" aria-label={t.panes.request}>
                {/* 의뢰하면 무엇이 일어나는지 — 품질 화면으로 넘어가고 결과가 돌아온다(스펙 §3 ②) · 제목 옆 ⓘ. */}
                <h2 className="pane-title">
                  <span className="info-label">
                    {t.panes.request}
                    <InfoTip text={t.request.afterNote} />
                  </span>
                </h2>
                <RequestPane
                  value={requestForm}
                  errors={showRequestErrors ? requestErrors : request.fieldErrors}
                  maxQtyText={formatQty(activeQuantity)}
                  uomLabel={uomLabel}
                  lock={requestLock}
                  onCheckOutcome={checkOutcome}
                  writeError={request.error}
                  isSaving={request.isSaving}
                  canCancel={hasRequestInput(requestForm, activeQuantity)}
                  onChange={(next) => {
                    if (next.qty !== requestForm.qty) request.clearFieldError('requestedQty');
                    setRequestForm(next);
                  }}
                  onSave={saveRequest}
                  onCancel={() => {
                    setRequestForm(defaultRequestForm(activeQuantity));
                    setShowRequestErrors(false);
                    request.reset();
                  }}
                  onReload={checkOutcome}
                />
              </section>
              <section className="pane disposition-request-pane" aria-label={t.panes.result}>
                {/* 부분 처분이 정상이다(§5-5) — 처분이 여러 건일 수 있다는 사실은 제목 옆 ⓘ 로 둔다. */}
                <h2 className="pane-title">
                  <span className="info-label">
                    {t.panes.result}
                    <InfoTip text={t.result.partialNote} />
                  </span>
                </h2>
                <ResultPane
                  nonconformanceId={activeRow?.nonconformanceId ?? null}
                  stage={activeRow?.stage ?? null}
                  decisions={{
                    rows: decisionRows,
                    isLoading: decisions.isPending && activeNonconformanceId !== null,
                    isError: decisions.isError,
                    error: decisions.error,
                  }}
                  followUp={followUp}
                  uoms={uoms}
                  onRetry={() => void decisions.refetch()}
                />
              </section>
            </>
          ),
        }}
      />
      {deselectConfirm.dialog}
    </>
  );
};
