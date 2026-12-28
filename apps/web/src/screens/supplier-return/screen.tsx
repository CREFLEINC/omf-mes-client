import {
  Breadcrumb,
  Button,
  EmptyState,
  IconButton,
  PageHeader,
  SkeletonText,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner } from '../../patterns/master';
import { plantNowLocal } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import { Segmented } from '../../patterns/segmented';
import { isWarehouseChoice } from '../../patterns/warehouse-choice';
import {
  applyReturnAutoFill,
  NO_RETURN_AUTO_VALUES,
  onlyOptionValue,
  SUPPLIER_RETURN_ISSUE_TYPE_CODE,
} from './auto-fill';
import {
  SUPPLIER_RETURN_CODE_GROUPS,
  codeNameOf,
  isRequiredCodeListPending,
  toCodeOptionSets,
  toSupplierReturnCodeNames,
  withRuntimeSupplierReturnCodes,
} from './code-options';
import { DiscardConfirmDialog } from './discard-confirm-dialog';
import {
  clearFilter,
  DEFAULT_FILTERS,
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  readFilters,
  readPage,
  readPageSize,
  readSelectedReceiptId,
  SELECTION_KEYS,
  toFilterQuery,
  toSearchParams,
  type ReceiptFilters,
  type RemovableChipKey,
} from './filters';
import { GrFilterBar } from './gr-filter-bar';
import { GrLineTable } from './gr-line-table';
import { GrTable } from './gr-table';
import { historyParamsOf } from './history-filters';
import {
  toBusinessDate,
  toGoodsIssueRequest,
  toIssuedLocal,
  toResendable,
  toReturnLines,
} from './issue-request';
import {
  EMPTY_LINE_DRAFT,
  hasAnyLineDraftValue,
  setDraftQty,
  toggleLineSelection,
  type LineDraft,
} from './line-draft';
import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  toReference,
  useItemNames,
  useLocationOptions,
  useLotOptions,
  useInboundReceiptSupplier,
  usePartnerOptions,
  useUomOptions,
  useWarehouseOptions,
  type LookupResult,
} from './lookups';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { pendingInWarehouse } from './pending-returns';
import {
  isReceiptNotFound,
  useGoodsReceiptDetail,
  useGoodsReceipts,
  useLotReturnDispositions,
  useOnHandBalances,
  usePendingReturns,
  useSupplierReturnCodeValues,
  useSupplierReturnPost,
} from './queries';
import { returnPlanLabel } from '../disposition-decision/disposition-codes';
import { ReceiptSummaryPane } from './receipt-summary-pane';
import { ResultPane, type ResultLineSummary } from './result-pane';
import { ReturnForm } from './return-form';
import { ReturnHistory } from './return-history';
import { describeReturnSelection, toReturnLineRows } from './return-selection';
import {
  DISPOSITION_DECISION_SOURCE,
  describeReturnSource,
  plannedReplacementOf,
  remainingReturnQty,
  returnSourceBlockReason,
} from './return-source';
import { SubmitConfirmDialog, type SubmitLineSummary } from './submit-confirm-dialog';
import { readTab, SUPPLIER_RETURN_TABS, tabLabel, withTab } from './tabs';
import {
  EMPTY_RETURN_DRAFT,
  formatDateTime,
  hasAnyReturnDraftValue,
  toReturnResultView,
  type ReceiptLineView,
  type ReceiptView,
  type ReturnCodeKey,
  type ReturnDraft,
  type ReturnResultView,
  type SelectOption,
} from './types';
import { returnBlockReason, validateReturnDraft } from './validation';

const t = messages.supplierReturn;

const EMPTY_ROWS: ReceiptView[] = [];
const EMPTY_LINES: ReceiptLineView[] = [];
const NO_FIELD_ERRORS: Record<string, string> = {};

const toSelectOptions = (
  lookup: LookupResult,
  keep: (entry: LookupResult['entries'][number]) => boolean = () => true,
): SelectOption[] =>
  lookup.entries.filter(keep).map((entry) => ({
    value: entry.value,
    label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
  }));

export const SupplierReturnScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = readTab(searchParams);
  const isHistory = tab === 'history';

  const filters = useMemo<ReceiptFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedReceiptId = readSelectedReceiptId(searchParams);

  const listQuery = {
    ...toFilterQuery(filters),
    ...(page > 1 ? { page } : {}),
    size: pageSize,
  };

  const list = useGoodsReceipts(listQuery, !isHistory);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const warehouses = useWarehouseOptions();
  const inCurrentPlant = useCurrentPlantFilter();

  const detail = useGoodsReceiptDetail(isHistory ? null : selectedReceiptId);
  const detailData = detail.data;
  const lineRows = detailData?.lines ?? EMPTY_LINES;
  const isDetailNotFound = detail.isError && isReceiptNotFound(detail.error);

  const hasSelection = selectedReceiptId !== null;
  const items = useItemNames(
    lineRows.map((line) => line.itemId),
    hasSelection,
  );
  const uoms = useUomOptions(hasSelection);

  const lots = useLotOptions(
    lineRows.map((line) => line.lotId),
    hasSelection,
  );

  const locations = useLocationOptions(detailData?.receipt.warehouseId ?? null);

  const balances = useOnHandBalances(
    detailData?.receipt.warehouseId ?? null,
    lineRows.map((line) => line.lotId),
  );

  const partners = usePartnerOptions(hasSelection || isHistory);

  const [lineDraft, setLineDraft] = useState<LineDraft>(EMPTY_LINE_DRAFT);

  useEffect(() => {
    setLineDraft(EMPTY_LINE_DRAFT);
  }, [selectedReceiptId]);

  const [returnDraft, setReturnDraft] = useState<ReturnDraft>(EMPTY_RETURN_DRAFT);

  const [result, setResult] = useState<ReturnResultView | null>(null);

  const [localFieldErrors, setLocalFieldErrors] = useState<Record<string, string>>(NO_FIELD_ERRORS);

  const [isConfirmOpen, setConfirmOpen] = useState(false);

  const [isDiscardOpen, setDiscardOpen] = useState(false);

  const [submittedReceiptId, setSubmittedReceiptId] = useState<number | null>(null);

  const lastBodyRef = useRef<ReturnType<typeof toGoodsIssueRequest>>(null);

  const selectedReceiptIdRef = useRef(selectedReceiptId);

  useEffect(() => {
    selectedReceiptIdRef.current = selectedReceiptId;
  }, [selectedReceiptId]);

  const toast = useToast();

  const post = useSupplierReturnPost({
    goodsReceiptId: selectedReceiptId,
    onSuccess: (data) => {
      toast.show({ variant: 'success', description: t.result.done(data.goodsIssue.goodsIssueNo) });

      if (selectedReceiptIdRef.current !== selectedReceiptId) return;

      lastBodyRef.current = null;
      setResult(toReturnResultView(data.goodsIssue, data.lines));
      setLineDraft(EMPTY_LINE_DRAFT);
      setReturnDraft(EMPTY_RETURN_DRAFT);
      setLocalFieldErrors(NO_FIELD_ERRORS);
    },
  });

  const isLocked = post.isSaving;

  const isFeedbackForCurrentTarget = submittedReceiptId === selectedReceiptId;

  const currentError = isFeedbackForCurrentTarget ? post.error : null;

  const currentFieldErrors = isFeedbackForCurrentTarget ? post.fieldErrors : NO_FIELD_ERRORS;

  const hasSaveFeedback = post.error !== null || Object.keys(post.fieldErrors).length > 0;

  useEffect(() => {
    setResult(null);
    setConfirmOpen(false);
    setDiscardOpen(false);
  }, [selectedReceiptId]);

  useEffect(() => {
    if (!hasSaveFeedback) return;

    post.reset();
  }, [selectedReceiptId]);

  const lotIds = lineRows.map((line) => line.lotId);
  const pendingReturns = usePendingReturns(lotIds);

  const lineTableRows = toReturnLineRows(
    lineRows,
    lineDraft,
    balances,
    pendingInWarehouse(pendingReturns.lines, detailData?.receipt.warehouseId ?? null),
  );

  const selection = describeReturnSelection(lineTableRows);

  const returnDispositions = useLotReturnDispositions(lotIds, pendingReturns.lines);
  const selectedLotIds = selection.selectedRows.map((row) => row.line.lotId);
  const returnSource = describeReturnSource(
    selectedLotIds.length > 0 ? selectedLotIds : lineRows.map((line) => line.lotId),
    returnDispositions.byLot,
  );

  const [hasNotFoundNotice, setHasNotFoundNotice] = useState(false);

  useEffect(() => {
    if (selectedReceiptId === null) return;
    if (!isDetailNotFound) return;

    setHasNotFoundNotice(true);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(SELECTION_KEYS.goodsReceipt);

        return next;
      },
      { replace: true },
    );
  }, [selectedReceiptId, isDetailNotFound, setSearchParams]);

  useEffect(() => {
    if (selectedReceiptId !== null) setHasNotFoundNotice(false);
  }, [selectedReceiptId]);

  const applyQuery = (nextFilters: ReceiptFilters, nextPage = 1): void => {
    if (isLocked) return;

    setHasNotFoundNotice(false);
    setSearchParams(toSearchParams(nextFilters, nextPage, pageSize));
  };

  const deselectConfirm = useDeselectConfirm();

  const toggleSelectReceipt = (goodsReceiptId: number): void => {
    const apply = (): void => {
      setHasNotFoundNotice(false);

      const next = toSearchParams(filters, page, pageSize);

      if (goodsReceiptId !== selectedReceiptId) {
        next.set(SELECTION_KEYS.goodsReceipt, String(goodsReceiptId));
      }

      setSearchParams(next);
    };

    if (goodsReceiptId === selectedReceiptId)
      deselectConfirm.request(hasAnyLineDraftValue(lineDraft), apply);
    else apply();
  };

  const refreshAll = (): void => {
    void list.refetch();

    if (selectedReceiptId !== null) void detail.refetch();

    balances.refetch();
    returnDispositions.refetch();
    pendingReturns.refetch();
  };

  const retryTopReferences = (): void => {
    warehouses.refetch();
  };

  const retryLineReferences = (): void => {
    items.refetch();
    uoms.refetch();
    lots.refetch();
    locations.refetch();
  };

  const retryPartners = (): void => {
    partners.refetch();
  };

  const retryBalances = (): void => {
    balances.refetch();
  };

  const warehouseReference = toReference(
    warehouses,
    filters.warehouse === '' ? null : Number(filters.warehouse),
  );

  const issueTypes = useSupplierReturnCodeValues(SUPPLIER_RETURN_CODE_GROUPS.issueType);
  const reasons = useSupplierReturnCodeValues(SUPPLIER_RETURN_CODE_GROUPS.reason);
  const receiptTypes = useSupplierReturnCodeValues(SUPPLIER_RETURN_CODE_GROUPS.receiptType);
  const statuses = useSupplierReturnCodeValues(SUPPLIER_RETURN_CODE_GROUPS.status);
  const codeLookupError = [issueTypes, reasons].find((lookup) => lookup.isError);
  const runtimeCodeValues = {
    issueType: issueTypes.data,
    reason: reasons.data,
    receiptType: receiptTypes.data,
    status: statuses.data,
  };
  const codeNames = toSupplierReturnCodeNames(runtimeCodeValues);
  const runtimeCodes = withRuntimeSupplierReturnCodes(runtimeCodeValues);
  const codeOptions = toCodeOptionSets(
    selectedLotIds.length > 0 && returnSource.kind === 'disposition'
      ? { ...runtimeCodes, sourceDocumentType: [DISPOSITION_DECISION_SOURCE] }
      : runtimeCodes,
    codeNames,
  );
  const receiptTypeName = (code: string): string => codeNameOf(codeNames.receiptType, code);
  const statusName = (code: string): string => codeNameOf(codeNames.status, code);
  const reasonName = (code: string): string => codeNameOf(codeNames.reason, code);
  const warehouseOptions = toSelectOptions(
    warehouses,
    (entry) => inCurrentPlant(entry.plantId) && isWarehouseChoice(entry, filters.warehouse),
  );

  const inboundSupplierId = useInboundReceiptSupplier(detailData?.inboundReceiptId ?? null);
  const supplierOptions = toSelectOptions(partners);
  const autoSupplier =
    inboundSupplierId !== null &&
    supplierOptions.some((option) => option.value === String(inboundSupplierId))
      ? String(inboundSupplierId)
      : '';
  const autoIssueType = codeOptions.issueType.some(
    (option) => option.value === SUPPLIER_RETURN_ISSUE_TYPE_CODE,
  )
    ? SUPPLIER_RETURN_ISSUE_TYPE_CODE
    : onlyOptionValue(codeOptions.issueType);
  const autoSourceDocumentType = onlyOptionValue(codeOptions.sourceDocumentType);
  const autoDestinationType = onlyOptionValue(codeOptions.destinationType);
  const autoFilledRef = useRef(NO_RETURN_AUTO_VALUES);
  const autoNowRef = useRef<{ receiptId: number | null; date: string; time: string }>({
    receiptId: null,
    date: '',
    time: '',
  });

  useEffect(() => {
    if (selectedReceiptId === null) return;

    if (autoNowRef.current.receiptId !== selectedReceiptId) {
      const [date = '', time = ''] = plantNowLocal().split('T');

      autoNowRef.current = { receiptId: selectedReceiptId, date, time };
    }

    const previous = autoFilledRef.current;
    const next = {
      supplier: autoSupplier,
      issueType: autoIssueType,
      sourceDocumentType: autoSourceDocumentType,
      destinationType: autoDestinationType,
      issuedDate: autoNowRef.current.date,
      issuedTime: autoNowRef.current.time,
    };

    autoFilledRef.current = next;
    setReturnDraft((prev) => applyReturnAutoFill(prev, previous, next));
  }, [selectedReceiptId, autoSupplier, autoIssueType, autoSourceDocumentType, autoDestinationType]);

  const blockReasonId = useId();
  const discardReasonId = `${blockReasonId}-discard`;

  const hasDraft = hasAnyLineDraftValue(lineDraft) || hasAnyReturnDraftValue(returnDraft);

  const discardDrafts = (): void => {
    setLineDraft(EMPTY_LINE_DRAFT);
    setReturnDraft(EMPTY_RETURN_DRAFT);
    setLocalFieldErrors(NO_FIELD_ERRORS);
    setResult(null);
    post.reset();
  };

  const itemNameOf = (itemId: number): string => describeReference(items.of(itemId));
  const lotNameOf = (lotId: number): string => describeReference(toReference(lots, lotId));
  const qtyTextOf = (qty: number, uomId: number): string =>
    t.lineTable.returnQtyPair(qty, describeReference(toReference(uoms, uomId)));

  const submitInputs = toReturnLines(selection.selectedRows);

  const submitLines: SubmitLineSummary[] = submitInputs.map((line, index) => ({
    ordinal: index + 1,
    item: itemNameOf(line.itemId),
    lot: lotNameOf(line.lotId),
    qty: qtyTextOf(line.issueQty, line.uomId),
  }));

  const resultLines: ResultLineSummary[] =
    result?.lines.map((line, index) => ({
      ordinal: index + 1,
      item: itemNameOf(line.itemId),
      lot: lotNameOf(line.lotId),
      qty: qtyTextOf(line.issueQty, line.uomId),
    })) ?? [];

  const pendingBlockReason = pendingReturns.isError
    ? t.pending.failed
    : pendingReturns.isLoading
      ? t.pending.loading
      : null;

  const returnPane = (receipt: ReceiptView): ReactNode => {
    const fieldErrors = { ...currentFieldErrors, ...localFieldErrors };
    const sourceBlockReason =
      selection.count === 0
        ? null
        : returnSourceBlockReason({
            source: returnSource,
            isLoading: returnDispositions.isLoading,
            totalQty: submitInputs.reduce((sum, line) => sum + line.issueQty, 0),
          });
    const blockReason =
      returnBlockReason({
        isCodeListPending: isRequiredCodeListPending(codeOptions),
        draft: returnDraft,
        selection: selection.ready,
      }) ??
      pendingBlockReason ??
      sourceBlockReason;
    const chosenDisposition =
      selection.count > 0 && returnSource.kind === 'disposition'
        ? returnSource.disposition
        : undefined;
    const plannedReplacement = plannedReplacementOf(chosenDisposition);
    const planName = returnPlanLabel(chosenDisposition?.returnPlanCode);
    const sourceNote =
      sourceBlockReason !== null || selection.count === 0 || returnSource.kind !== 'disposition'
        ? null
        : t.returnSource.remaining(remainingReturnQty(returnSource.disposition));

    const findBlocked = (): Record<string, string> | null => {
      const errors = validateReturnDraft(returnDraft);

      if (Object.keys(errors).length > 0) return errors;

      return blockReason === null ? null : {};
    };

    const openConfirm = (): void => {
      const blocked = findBlocked();

      setLocalFieldErrors(blocked ?? NO_FIELD_ERRORS);

      if (blocked !== null) return;

      setConfirmOpen(true);
    };

    const submit = (): void => {
      setConfirmOpen(false);

      const blocked = findBlocked();

      if (blocked !== null) {
        setLocalFieldErrors(blocked);

        return;
      }

      const request = toGoodsIssueRequest({
        receipt,
        lines: submitInputs,
        draft: returnDraft,
        now: new Date(),
        ...(returnSource.kind === 'disposition' ? { disposition: returnSource.disposition } : {}),
      });

      if (request === null) return;

      const body = toResendable(lastBodyRef.current, request);

      lastBodyRef.current = body;
      setResult(null);
      setSubmittedReceiptId(receipt.goodsReceiptId);
      post.write(body);
    };

    const changeCode = (key: ReturnCodeKey, value: string): void => {
      setReturnDraft((prev) => ({ ...prev, codes: { ...prev.codes, [key]: value } }));
    };

    return (
      <>
        <ReturnForm
          values={returnDraft}
          supplierOptions={supplierOptions}
          supplierNote={partners.truncated ? t.reasons.partnersTruncated : undefined}
          hasSupplierError={partners.isError}
          codeOptions={codeOptions}
          fieldErrors={fieldErrors}
          isLocked={isLocked}
          plannedReplacement={plannedReplacement}
          onChangeSupplier={(value) => {
            setReturnDraft((prev) => ({ ...prev, supplier: value }));
          }}
          onChangeCode={changeCode}
          onChangeIssuedDate={(value) => {
            setReturnDraft((prev) => ({ ...prev, issuedDate: value }));
          }}
          onChangeIssuedTime={(value) => {
            setReturnDraft((prev) => ({ ...prev, issuedTime: value }));
          }}
          onChangeReplacementExpected={(value) => {
            setReturnDraft((prev) => ({ ...prev, replacementExpected: value }));
          }}
          onChangeSendToErp={(value) => {
            setReturnDraft((prev) => ({ ...prev, sendToErp: value }));
          }}
          onChangeRemarks={(value) => {
            setReturnDraft((prev) => ({ ...prev, remarks: value }));
          }}
          onRetrySupplierOptions={retryPartners}
        />

        <SaveErrorBanner error={currentError} onReload={refreshAll} />

        {currentError?.kind === 'network' && <p className="field-error">{t.notes.submitRecheck}</p>}

        {sourceBlockReason !== null && (
          <p className="field-error" role="status">
            {sourceBlockReason}
          </p>
        )}
        {sourceNote !== null && <p className="field-note">{sourceNote}</p>}
        {planName !== null && <p className="field-note">{t.returnSource.plan(planName)}</p>}

        <div className="form-actions">
          <div className="field-cell">
            <Button
              variant="text"
              disabled={!hasDraft || isLocked}
              aria-describedby={hasDraft ? undefined : discardReasonId}
              onClick={() => {
                setDiscardOpen(true);
              }}
            >
              {t.actions.discardDrafts}
            </Button>
            {!hasDraft && (
              <span id={discardReasonId} className="visually-hidden">
                {t.actionReasons.nothingToDiscard}
              </span>
            )}
          </div>

          <div className="field-cell">
            <Button
              disabled={blockReason !== null || isLocked}
              loading={isLocked}
              aria-describedby={blockReason === null ? undefined : blockReasonId}
              onClick={openConfirm}
            >
              {t.actions.submit}
            </Button>
            {blockReason !== null && (
              <span
                id={blockReasonId}
                className={
                  isRequiredCodeListPending(codeOptions) ? 'field-note' : 'visually-hidden'
                }
              >
                {blockReason}
              </span>
            )}
          </div>
        </div>

        {isConfirmOpen && (
          <SubmitConfirmDialog
            summary={{
              supplierName: describeReference(
                toReference(
                  partners,
                  returnDraft.supplier === '' ? null : Number(returnDraft.supplier),
                ),
              ),
              issueTypeName: codeNameOf(codeNames.issueType, returnDraft.codes.issueType),
              sourceDocumentTypeName: codeNameOf(
                codeNames.sourceDocumentType,
                returnSource.kind === 'disposition'
                  ? DISPOSITION_DECISION_SOURCE
                  : returnDraft.codes.sourceDocumentType,
              ),
              destinationTypeName: codeNameOf(
                codeNames.destinationType,
                returnDraft.codes.destinationType,
              ),
              reasonName: codeNameOf(codeNames.reason, returnDraft.codes.reason),
              issuedAt: formatDateTime(toIssuedLocal(returnDraft)),
              businessDate: toBusinessDate(toIssuedLocal(returnDraft)),
              replacementExpected: plannedReplacement ?? returnDraft.replacementExpected,
              sendToErp: returnDraft.sendToErp,
              remarks: returnDraft.remarks,
              lines: submitLines,
              hasUnknownOnHand: selection.selectedRows.some((row) => row.onHand.kind !== 'known'),
            }}
            onConfirm={submit}
            onClose={() => {
              setConfirmOpen(false);
            }}
          />
        )}
      </>
    );
  };

  const detailPane = (): ReactNode => {
    if (hasNotFoundNotice || isDetailNotFound) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.notFoundTitle}
          description={t.empty.notFoundDescription}
        />
      );
    }

    if (selectedReceiptId === null) {
      return (
        <EmptyState
          size="sm"
          title={t.empty.noSelectionTitle}
          description={t.empty.noSelectionDescription}
        />
      );
    }

    if (detail.isError) {
      return (
        <LoadErrorBanner
          error={detail.error}
          onRetry={() => {
            void detail.refetch();
          }}
        />
      );
    }

    if (detailData === undefined) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    return (
      <>
        <ReceiptSummaryPane
          receipt={detailData.receipt}
          warehouseName={describeReference(toReference(warehouses, detailData.receipt.warehouseId))}
          receiptTypeName={receiptTypeName(detailData.receipt.receiptTypeCode)}
          statusName={statusName(detailData.receipt.statusCode)}
        />

        <GrLineTable
          rows={lineTableRows}
          itemNames={items}
          uomLookup={uoms}
          lotLookup={lots}
          locationLookup={locations}
          hasBalanceError={balances.isError}
          hasBalanceTruncated={balances.truncated}
          hasPendingError={pendingReturns.isError}
          isLocked={isLocked}
          selection={selection}
          onToggleSelect={(goodsReceiptLineId) => {
            setLineDraft((prev) => toggleLineSelection(prev, goodsReceiptLineId));
          }}
          onChangeQty={(goodsReceiptLineId, text) => {
            setLineDraft((prev) => setDraftQty(prev, goodsReceiptLineId, text));
          }}
          onRetryReferences={retryLineReferences}
          onRetryBalances={retryBalances}
          onRetryPending={pendingReturns.refetch}
        />
      </>
    );
  };

  const returnTarget =
    selectedReceiptId !== null &&
    !hasNotFoundNotice &&
    !isDetailNotFound &&
    !detail.isError &&
    detailData !== undefined
      ? detailData.receipt
      : null;

  const viewSwitch = (
    <div className="field-cell replenishment-view-switch">
      <span className="field-label" aria-hidden="true">
        {t.tabs.viewLabel}
      </span>
      <Segmented
        label={t.tabs.label}
        options={SUPPLIER_RETURN_TABS.map((value) => ({
          value,
          label: tabLabel(value),
          disabled: isLocked && value !== tab,
        }))}
        value={tab}
        onChange={(nextTab) => {
          setSearchParams(withTab(searchParams, nextTab));
        }}
      />
    </div>
  );

  const registerContent = (
    <ListDetailWorkspace
      storageKey="omf-mes:supplier-return"
      filter={{
        label: t.panes.filter,
        content: (
          <GrFilterBar
            viewSwitch={viewSwitch}
            refreshSlot={
              <IconButton
                icon="refresh"
                aria-label={t.actions.refresh}
                title={t.actions.refresh}
                className="stock-status-refresh-button is-plain"
                disabled={isLocked}
                onClick={refreshAll}
              />
            }
            appliedFilters={filters}
            warehouseOptions={warehouseOptions}
            receiptTypeOptions={codeOptions.receiptType}
            statusOptions={codeOptions.status}
            chipNames={{
              warehouse: describeReference(warehouseReference),
              receiptTypeName,
              statusName,
            }}
            isLocked={isLocked}
            onSearch={(nextFilters) => {
              applyQuery(nextFilters);
            }}
            onRemoveFilter={(key: RemovableChipKey) => {
              applyQuery(clearFilter(filters, key));
            }}
            onReset={() => {
              applyQuery(DEFAULT_FILTERS);
            }}
          />
        ),
      }}
      list={{
        label: t.panes.list,
        title: t.panes.list,
        count: list.data?.page.total,
        content: (
          <>
            {!list.isError && (
              <>
                <GrTable
                  rows={rows}
                  isLoading={list.isPending}
                  isBeyondLast={pageView.isBeyondLast}
                  selectedReceiptId={selectedReceiptId}
                  warehouseLookup={warehouses}
                  receiptTypeName={receiptTypeName}
                  statusName={statusName}
                  isLocked={isLocked}
                  onFirstPage={() => {
                    applyQuery(filters);
                  }}
                  onToggleSelect={toggleSelectReceipt}
                  onRetryReferences={retryTopReferences}
                />
                {!list.isPending && (
                  <PageNav
                    view={pageView}
                    isLocked={isLocked}
                    onChange={(nextPage) => {
                      applyQuery(filters, nextPage);
                    }}
                    sizes={LIST_PAGE_SIZES}
                    onChangeSize={(nextSize) => {
                      if (isLocked) return;
                      setSearchParams(toSearchParams(filters, 1, nextSize));
                    }}
                  />
                )}
              </>
            )}
          </>
        ),
      }}
      detail={{
        label: `${t.panes.lines} · ${t.panes.form}`,
        bare: true,
        content: (
          <section className="pane outbound-detail">
            <section aria-label={t.panes.lines}>{detailPane()}</section>

            {returnTarget !== null && (
              <section className="outbound-detail-part" aria-label={t.panes.form}>
                <h3 className="outbound-detail-title">{t.panes.form}</h3>
                {returnPane(returnTarget)}
              </section>
            )}

            {result !== null && (
              <section className="outbound-detail-part">
                <ResultPane
                  result={result}
                  lines={resultLines}
                  statusName={statusName(result.statusCode)}
                  onOpenHistory={() => {
                    setSearchParams(historyParamsOf(result.goodsIssueId));
                  }}
                />
              </section>
            )}
          </section>
        ),
      }}
    />
  );

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />

      {!isHistory && list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}
      {codeLookupError !== undefined && (
        <LoadErrorBanner
          error={codeLookupError.error}
          onRetry={() => {
            void issueTypes.refetch();
            void reasons.refetch();
          }}
        />
      )}

      {isHistory ? (
        <ReturnHistory
          viewSwitch={viewSwitch}
          warehouses={warehouses}
          warehouseOptions={warehouseOptions}
          supplierOptions={supplierOptions}
          statusOptions={codeOptions.status}
          statusName={statusName}
          reasonName={reasonName}
        />
      ) : (
        registerContent
      )}

      {isDiscardOpen && (
        <DiscardConfirmDialog
          onConfirm={() => {
            discardDrafts();
            setDiscardOpen(false);
          }}
          onClose={() => {
            setDiscardOpen(false);
          }}
        />
      )}
      {deselectConfirm.dialog}
    </>
  );
};
