import { AlertBanner, Breadcrumb, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { requireIfMatch, useMasterWrite } from '../../patterns/master';
import { ProductStockShortcut } from '../../patterns/product-stock-shortcut';
import { toApiError } from '../../patterns/request';
import { ScreenHeader } from '../../patterns/screen-header';
import { hasNormalDecision, toCheck, toDecisionTotals } from './check';
import { dispositionTypeLabel, stageOf } from './codes';
import { ConfirmDialog } from './confirm-dialog';
import { DetailPane } from './detail-pane';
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
  type NonconformanceFormValue,
} from './nonconformance-form';
import { toPageView } from './pagination';
import {
  nonconformanceDetailPath,
  requestKeys,
  useDecisions,
  useNonconformanceDetail,
  useTargetList,
} from './queries';
import {
  defaultRequestForm,
  hasRequestInput,
  toDispositionRequestBody,
  validateRequestForm,
  type RequestFormValue,
} from './request-form';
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

/**
 * 등록을 마친 뒤 이어서 부를 의뢰 — 부적합 상세(잠금 토큰)가 오면 보낸다.
 */
interface PendingRequest {
  nonconformanceId: number;
  body: DispositionRequest;
}

/**
 * 고른 대상의 열쇠 — **LOT 이 같으면 같은 대상이다.** 등록 직후 주소에 부적합 번호가 더해져도 대상은 그대로라
 * 적어 둔 의뢰 수량 · 비고를 비우지 않는다. LOT 을 특정할 수 없는 부적합(여러 LOT)은 부적합 번호로 가른다.
 */
const targetKeyOf = (selection: Selection): string | null => {
  if (selection.lotId !== null) return `lot:${String(selection.lotId)}`;
  if (selection.nonconformanceId !== null) return `nc:${String(selection.nonconformanceId)}`;
  return null;
};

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
  const pageView = toPageView(list.data?.data.page ?? { page, size: 0, total: 0 });

  /* 고른 줄 — 부적합이 있으면 그 번호로, 없으면 LOT으로 찾는다. 목록에 없어도 상세가 있으면 상세로 보인다. */
  const matchedRow = useMemo(() => {
    if (!hasSelection(selection)) return null;
    /* 등록 직후에는 목록 줄이 아직 부적합 번호를 모른다 — 번호로 못 찾으면 같은 LOT 의 줄을 쓴다. */
    return (
      rows.find(
        (row) =>
          selection.nonconformanceId !== null &&
          row.nonconformanceId === selection.nonconformanceId,
      ) ??
      rows.find((row) => selection.lotId !== null && row.lotId === selection.lotId) ??
      null
    );
  }, [rows, selection]);
  /*
   * 주소에 LOT만 있어도 그 줄이 이미 부적합을 가지면 그 번호를 따른다 — 상세(잠금 토큰)와 처분이 그
   * 번호로 와야 의뢰할 수 있다. 다른 화면이 `?lot=`만 들고 진입하는 길이 있다.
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

  const [form, setForm] = useState<NonconformanceFormValue>(EMPTY_NONCONFORMANCE_FORM);
  const [requestForm, setRequestForm] = useState<RequestFormValue>(defaultRequestForm(null));
  const [confirmOpen, setConfirmOpen] = useState(false);
  /* 등록을 마치고 의뢰를 기다리는 건 — 부적합 상세가 오면 이어서 보낸다. */
  const [pendingRequest, setPendingRequest] = useState<PendingRequest | null>(null);
  /* 이 화면에서 방금 등록했는데 의뢰가 아직 안 끝난 부적합 — 의뢰가 실패하면 남은 일을 알린다. */
  const [registeredId, setRegisteredId] = useState<number | null>(null);
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  /* 대상이 바뀌면 적던 것을 비운다 — 다른 대상의 입력이 따라오지 않게. 의뢰 수량은 대상 전량이 기본이다. */
  const targetKey = targetKeyOf(selection);
  const activeQuantity = activeRow?.quantity ?? null;
  useEffect(() => {
    setForm(EMPTY_NONCONFORMANCE_FORM);
    setConfirmOpen(false);
    setPendingRequest(null);
    setRegisteredId(null);
  }, [targetKey]);
  useEffect(() => {
    setRequestForm(defaultRequestForm(activeQuantity));
  }, [targetKey, activeQuantity]);

  /**
   * 부적합 등록 — 신규라 낙관적 잠금이 없다. 등록은 되돌릴 수 없어 키를 적용될 때까지 지킨다.
   * **성공하면 곧바로 의뢰를 잇는다**(사용자 결정 2026-12-09 안 A) — 그때 적혀 있던 의뢰 수량 · 비고로.
   */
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
      const body =
        activeRow === null
          ? undefined
          : toDispositionRequestBody(requestForm, activeQuantity, activeRow.uomId);
      setForm(EMPTY_NONCONFORMANCE_FORM);
      setRegisteredId(created.nonconformanceId);
      if (body !== undefined) {
        setPendingRequest({ nonconformanceId: created.nonconformanceId, body });
      }
      /*
       * ⭐ 주소에 부적합 번호를 심는다 — 그래야 상세가 오고(잠금 토큰이 여기서 온다) 의뢰를 보낼 수 있다.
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
   * 판정 의뢰 — 토큰은 부적합 «상세»가 내린다(공유계약 B-1). 상태 전이라 되돌릴 수 없고, 서버가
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
        return { ...result, error: { ...raw, message: t.form.conflict.invalidState } };
      }
      if (raw.code === 'REQUESTED_QTY_EXCEEDED' || raw.code === 'DISPOSITION_QTY_EXCEEDED') {
        return { ...result, error: { ...raw, message: t.form.conflict.qtyExceeded } };
      }

      return result;
    },
    etagPath:
      activeNonconformanceId === null ? null : nonconformanceDetailPath(activeNonconformanceId),
    invalidateKeys: [requestKeys.all],
    knownFields: ['requestedQty', 'uomId', 'remarks'],
    keyLifetime: 'until-applied',
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.form.success });
      setRegisteredId(null);
    },
  });

  /*
   * 등록 뒤 의뢰 잇기 — 방금 만든 부적합의 상세가 오면(잠금 토큰이 함께 온다) 의뢰를 보낸다. 상세를 못 읽으면 잇기를
   * 그만둔다 — 그 줄은 「의뢰 전」으로 남고 [판정 의뢰]를 다시 누르면 된다.
   */
  useEffect(() => {
    if (pendingRequest === null) return;
    if (activeNonconformanceId !== pendingRequest.nonconformanceId) return;
    if (detail.isError) {
      setPendingRequest(null);
      return;
    }
    if (detail.data?.nonconformanceId !== pendingRequest.nonconformanceId || detail.isFetching) {
      return;
    }
    setPendingRequest(null);
    request.write(pendingRequest);
    // `write` 는 렌더마다 새로 만들어진다 — 잇기 조건이 바뀔 때만 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRequest, activeNonconformanceId, detail.data, detail.isError, detail.isFetching]);

  const isSaving = register.isSaving || pendingRequest !== null || request.isSaving;
  const writeError = request.error ?? register.error;
  const uomLabel = activeRow === null ? '' : lookupDisplayLabel(uoms, activeRow.uomId);
  const requestErrors = validateRequestForm(requestForm, activeQuantity);
  const isQtyEmpty = requestForm.qty.trim() === '';
  const severityName =
    severity.options.find((option) => option.value === form.severityCode)?.label ?? null;

  const check =
    activeRow === null
      ? null
      : toCheck({
          row: activeRow,
          detail: {
            isPending: detail.isPending && activeNonconformanceId !== null,
            isError: detail.isError,
          },
          severityReady: severity.options.length > 0,
          severityName,
          hasDescription: form.description.trim() !== '',
          isDescriptionShort: descriptionWarning(form) !== undefined,
          isQtyEmpty,
          qtyError: requestErrors.requestedQty,
          qtyText: formatQty(Number(requestForm.qty.trim())),
          uomLabel,
          decisionTotals: toDecisionTotals(
            decisionRows,
            dispositionTypeLabel,
            (uomId) => lookupDisplayLabel(uoms, uomId),
            formatQty,
          ),
          isSaving,
          writeError,
        });

  const apply = (next: TargetFilters, nextPage = 1): void => {
    setSearchParams((current) => toAppliedSearchParams(current, next, nextPage));
  };

  /* 고른 줄을 다시 눌러 풀 때 적던 입력이 사라지는가 — 있으면 먼저 묻는다(#360). */
  const deselectConfirm = useDeselectConfirm();
  const isNew = activeRow !== null && activeRow.nonconformanceId === null;
  const hasInput =
    (isNew && hasNonconformanceInput(form)) || hasRequestInput(requestForm, activeQuantity);

  const select = (row: TargetRow): void => {
    setSearchParams((current) =>
      withSelection(current, { lotId: row.lotId, nonconformanceId: row.nonconformanceId }),
    );
  };

  const unselect = (): void => {
    deselectConfirm.request(hasInput, () =>
      setSearchParams((current) => withSelection(current, { lotId: null, nonconformanceId: null })),
    );
  };

  /* [판정 의뢰] — 되돌릴 수 없는 쓰기라 확인 창이 한 번 묻는다. */
  const askSubmit = (): void => {
    if (check?.canSubmit === true) setConfirmOpen(true);
  };

  const submit = (): void => {
    setConfirmOpen(false);
    if (check?.canSubmit !== true || activeRow === null) return;
    const requestBody = toDispositionRequestBody(requestForm, activeQuantity, activeRow.uomId);
    if (requestBody === undefined) return;

    if (activeRow.nonconformanceId !== null) {
      request.write({ nonconformanceId: activeRow.nonconformanceId, body: requestBody });
      return;
    }
    if (activeRow.lotId === null) return;
    const body = toNonconformanceCreateBody(form, activeRow);
    if (body === undefined) return;
    register.write({ lotId: activeRow.lotId, body });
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

  /** [입력 지우기] — 적은 값을 처음으로 되돌린다. 의뢰 수량은 대상 전량으로. */
  const clear = (): void => {
    setForm(EMPTY_NONCONFORMANCE_FORM);
    setRequestForm(defaultRequestForm(activeQuantity));
    register.reset();
    request.reset();
  };

  /* 부적합은 등록됐는데 의뢰가 실패했다 — 다시 누를 것은 [판정 의뢰]뿐임을 알린다. */
  const registeredOnlyNote =
    registeredId !== null &&
    registeredId === activeRow?.nonconformanceId &&
    request.error !== null &&
    activeRow.stage === 'NOT_REQUESTED'
      ? t.form.registeredOnly(activeRow.nonconformanceNo ?? String(registeredId))
      : null;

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
       * 입고 관리와 같은 짜임(사용자 결정 2026-12-09 안 A) — 위 조회 상자, 왼쪽 판정 대상 목록, 오른쪽 판정 의뢰.
       * 가운데 막대로 폭을 바꾸고, 제목 줄 단추로 배치([좌우 | 상하]) · 접기를 바꾼다.
       */}
      <BoardFrame
        splitKey="omf-mes:disposition-request:split"
        /* 목록 7열(LOT 끝 번호 포함)이 잘리지 않고, 상세의 처분 목록 7열도 들어가는 몫(1728 폭). */
        initialRatio={0.54}
        splitter={{
          label: t.board.splitter,
          collapseLabel: t.board.listCollapse,
          expandLabel: t.board.listExpand,
        }}
        above={{
          label: t.panes.filters,
          content: (
            <FilterBar
              applied={filters}
              warehouses={warehouses}
              onApply={(next) => apply(next)}
              onReset={() => apply(EMPTY_FILTERS)}
            />
          ),
        }}
        list={{
          label: t.panes.list,
          count: list.data?.data.page.total,
          content: (
            <TargetList
              rows={rows}
              isLoading={list.isPending && !isListBlocked}
              error={
                list.isError ? (
                  <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
                ) : null
              }
              /*
               * ⛔ **부를 수 없는 조건임을 목록 «위»에 알린다** — 통보 186 · 공유계약 L-3-2 ⑷
               * (`filters.ts`의 `NonconformanceListQuery` 주석에 사유 전문이 있다). 빈 목록으로 두면 적체 관리
               * 화면에서 「부적합이 없다」로 읽힌다 — 미처리 건이 있는데 없는 것으로 보이는 것이 가장 나쁜 오독이다.
               */
              notice={
                isListBlocked ? (
                  <AlertBanner variant="warning">{t.periodContractBlocked}</AlertBanner>
                ) : null
              }
              page={pageView}
              selectedKey={activeRowKey}
              onSelect={select}
              onUnselect={unselect}
              onChangePage={(nextPage) => apply(filters, nextPage)}
              pageSizes={LIST_PAGE_SIZES}
              /* 쪽 이동과 같다 — 첫 쪽부터 그 크기로 다시 받는다. */
              onChangePageSize={(nextSize) =>
                setSearchParams((current) => toAppliedSearchParams(current, filters, 1, nextSize))
              }
            />
          ),
        }}
        detail={{
          label: t.panes.detail,
          scroll: false,
          openKey: targetKey,
          content: (
            <DetailPane
              row={activeRow}
              nonconformance={{
                isPending: detail.isPending && activeNonconformanceId !== null,
                isError: detail.isError,
                isNotFound: isDetailNotFound,
                error: detail.error,
                view: detail.data ?? null,
                onRetry: () => void detail.refetch(),
              }}
              decisions={{
                rows: decisionRows,
                isLoading: decisions.isPending && activeNonconformanceId !== null,
                isError: decisions.isError,
                error: decisions.error,
                onRetry: () => void decisions.refetch(),
              }}
              canReinstate={hasNormalDecision(decisionRows)}
              form={form}
              requestForm={requestForm}
              errors={{
                severityCode: register.fieldErrors.severityCode,
                description: register.fieldErrors.description,
                /* 틀린 수량은 적는 대로 칸 아래에 알린다 — 빈 칸은 바닥 점검 줄이 말한다. */
                requestedQty:
                  request.fieldErrors.requestedQty ??
                  (isQtyEmpty ? undefined : requestErrors.requestedQty),
              }}
              severity={severity}
              departments={departments}
              uoms={uoms}
              maxQtyText={formatQty(activeQuantity)}
              uomLabel={uomLabel}
              check={
                check ?? { tone: 'idle', text: '', items: [], canSubmit: false, isUncertain: false }
              }
              writeError={writeError}
              registeredOnlyNote={registeredOnlyNote}
              isSaving={isSaving}
              canClear={hasInput}
              onChangeForm={(next) => {
                if (next.severityCode !== form.severityCode)
                  register.clearFieldError('severityCode');
                if (next.description !== form.description) register.clearFieldError('description');
                setForm(next);
              }}
              onChangeRequestForm={(next) => {
                if (next.qty !== requestForm.qty) request.clearFieldError('requestedQty');
                setRequestForm(next);
              }}
              onSubmit={askSubmit}
              onClear={clear}
              onCheckOutcome={checkOutcome}
            />
          ),
        }}
      />
      {confirmOpen && check?.canSubmit === true && activeRow !== null && (
        <ConfirmDialog
          summary={{
            lotNo: activeRow.lotNo,
            item: activeRow.itemText,
            qty: `${formatQty(Number(requestForm.qty.trim()))} ${uomLabel}`.trim(),
            nonconformanceNo:
              activeRow.nonconformanceId === null ? null : activeRow.nonconformanceNo,
            severity: activeRow.nonconformanceId === null ? severityName : null,
            description: activeRow.nonconformanceId === null ? form.description.trim() : null,
          }}
          onConfirm={submit}
          onClose={() => setConfirmOpen(false)}
        />
      )}
      {deselectConfirm.dialog}
    </>
  );
};
