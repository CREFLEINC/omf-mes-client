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

interface RegisterVariables {
  lotId: number;
  body: NonconformanceCreate;
}

interface RequestVariables {
  nonconformanceId: number;
  body: DispositionRequest;
}

interface PendingRequest {
  nonconformanceId: number;
  body: DispositionRequest;
}

const targetKeyOf = (selection: Selection): string | null => {
  if (selection.lotId !== null) return `lot:${String(selection.lotId)}`;
  if (selection.nonconformanceId !== null) return `nc:${String(selection.nonconformanceId)}`;
  return null;
};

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

  const matchedRow = useMemo(() => {
    if (!hasSelection(selection)) return null;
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
  const [pendingRequest, setPendingRequest] = useState<PendingRequest | null>(null);
  const [registeredId, setRegisteredId] = useState<number | null>(null);
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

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
      setSearchParams((current) =>
        withSelection(current, {
          lotId: activeRow?.lotId ?? null,
          nonconformanceId: created.nonconformanceId,
        }),
      );
    },
  });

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

  const checkOutcome = (): void => {
    void queryClient.invalidateQueries({ queryKey: requestKeys.all });
    register.reset();
    request.reset();
  };

  const clear = (): void => {
    setForm(EMPTY_NONCONFORMANCE_FORM);
    setRequestForm(defaultRequestForm(activeQuantity));
    register.reset();
    request.reset();
  };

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
      <BoardFrame
        splitKey="omf-mes:disposition-request:split"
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
