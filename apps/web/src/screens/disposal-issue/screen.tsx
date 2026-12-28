import {
  AlertBanner,
  Breadcrumb,
  Button,
  EmptyState,
  IconButton,
  PageHeader,
  SkeletonText,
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
import { splitCodeName } from '../../patterns/split-code-name';
import { isWarehouseChoice } from '../../patterns/warehouse-choice';
import { applyDisposalAutoFill, NO_DISPOSAL_AUTO_VALUES, onlyOptionValue } from './auto-fill';

import {
  hasPostedLine,
  isApprovalJudgePending,
  isReturnWithoutApproval,
  readPostApproval,
  readSubmission,
  toRequestProgressView,
  APPROVED_APPROVAL_STATUS_CODES,
  DISPOSAL_APPROVAL_TYPE_CODE,
  REJECTION_DECISION_CODES,
} from './approval-progress';
import { ApprovalProgressPane, type ApprovalProgressState } from './approval-progress-pane';
import {
  DEFECT_WAREHOUSE_TYPE_CODES,
  DISPOSAL_PARTNER_ROLE_CODE,
  isDisposalPartnerRolePending,
  isRequiredCodeListPending,
  narrowToDefectWarehouses,
  readDisposalPartnerCondition,
  toCodeNameOf,
  toCodeOptionSets,
  useDisposalCodeLists,
} from './code-options';
import { DiscardConfirmDialog } from './discard-confirm-dialog';
import { DisposalForm } from './disposal-form';
import { describeDisposalSelection, toDisposalLineRows } from './disposal-selection';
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
import { GiFilterBar } from './gi-filter-bar';
import { GiTable } from './gi-table';
import { GrFilterBar } from './gr-filter-bar';
import { GrLineTable } from './gr-line-table';
import { GrTable } from './gr-table';
import {
  clearIssueFilter,
  DEFAULT_ISSUE_FILTERS,
  HISTORY_SELECTION_KEYS,
  readIssueFilters,
  readIssuePage,
  readIssuePageSize,
  readSelectedIssueId,
  toHistorySearchParams,
  toIssueFilterQuery,
  type IssueFilters,
  type RemovableIssueChipKey,
} from './history-filters';
import { IssueDetailPane } from './issue-detail-pane';
import { IssueLineTable } from './issue-line-table';
import {
  describeDisposalDestination,
  readDisposalDestination,
  toBusinessDate,
  toDisposalLines,
  toGoodsIssueRequest,
  toIssuedLocal,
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
  useDisposalPartnerOptions,
  useItemNames,
  useLocationOptions,
  useLotOptions,
  usePartnerNames,
  useUomOptions,
  useWarehouseOptions,
} from './lookups';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { PostConfirmDialog, type PostReasonSummary } from './post-confirm-dialog';
import { describeIssueDestination, PostPane } from './post-pane';
import { toPostRequest } from './post-request';
import { PostResultPane } from './post-result-pane';
import {
  isIssueNotFound,
  isReceiptNotFound,
  useApprovalRequest,
  useCreateGoodsIssue,
  useGoodsIssueDetail,
  useGoodsIssues,
  useGoodsReceiptDetail,
  useGoodsReceipts,
  useIssueDetailFetcher,
  useOnHandBalances,
  usePostGoodsIssue,
  useRequestApproval,
} from './queries';
import { firstLineOf, readReason, toApprovalRequest } from './reason-draft';
import { ReceiptSummaryPane } from './receipt-summary-pane';
import { RegisterResultPane, type ResultLineSummary } from './register-result-pane';
import { RequestedIssuePane } from './requested-issue-pane';
import { isAlreadyRequested, useRequestedLots } from './requested-lots';
import { ResubmitConfirmDialog } from './resubmit-confirm-dialog';
import { ResubmitPane } from './resubmit-pane';
import { SubmitConfirmDialog, type SubmitLineSummary } from './submit-confirm-dialog';
import {
  DISPOSAL_ISSUE_TABS,
  readTab,
  TAB_KEY,
  tabLabel,
  toTabParam,
  type DisposalIssueTab,
} from './tabs';
import {
  EMPTY_DISPOSAL_DRAFT,
  formatDateTime,
  hasAnyDisposalDraftValue,
  withSelfDisposal,
  type DisposalCodeKey,
  type DisposalDraft,
  type IssueDetailResult,
  type IssueLineView,
  type IssueView,
  type ReceiptLineView,
  type ReceiptView,
  type SelectOption,
  type WarehouseEntry,
} from './types';
import {
  disposalBlockReason,
  postBlockReason,
  resubmitBlockReason,
  validateDisposalDraft,
} from './validation';
import { WriteErrorBanner } from './write-error-banner';

const t = messages.disposalIssue;

const EMPTY_ROWS: ReceiptView[] = [];
const EMPTY_LINES: ReceiptLineView[] = [];
const EMPTY_ISSUE_ROWS: IssueView[] = [];
const EMPTY_ISSUE_LINES: IssueLineView[] = [];
const NO_LOT_IDS: number[] = [];
const NO_FIELD_ERRORS: Record<string, string> = {};

const DISPOSAL_ISSUE_TYPE_CODE = 'OTHER';

type SubmitChain =
  | { kind: 'none' }
  | { kind: 'created'; issue: IssueDetailResult; reason: string; tokenSettled: boolean }
  | { kind: 'submitted'; issue: IssueDetailResult };

const NO_CHAIN: SubmitChain = { kind: 'none' };

const firstReasonLine = (lines: readonly string[]): string => {
  const [first] = lines;

  if (first === undefined) throw new Error('사유 전문은 늘 한 줄 이상이다.');

  return first;
};

const toSelectOptions = (entries: readonly WarehouseEntry[]): SelectOption[] =>
  entries.map((entry) => ({
    value: entry.value,
    label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
  }));

export const DisposalIssueScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = readTab(searchParams);
  const isDisposalTab = tab === 'disposal';
  const isHistoryTab = tab === 'history';

  const filters = useMemo<ReceiptFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedReceiptId = readSelectedReceiptId(searchParams);

  const historyFilters = useMemo<IssueFilters>(
    () => readIssueFilters(searchParams),
    [searchParams],
  );
  const historyPage = readIssuePage(searchParams);
  const historyPageSize = readIssuePageSize(searchParams);
  const selectedIssueId = readSelectedIssueId(searchParams);

  const listQuery = {
    ...toFilterQuery(filters),
    ...(page > 1 ? { page } : {}),
    size: pageSize,
  };

  const list = useGoodsReceipts(listQuery, isDisposalTab);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const warehouses = useWarehouseOptions();
  const inCurrentPlant = useCurrentPlantFilter();

  const detail = useGoodsReceiptDetail(selectedReceiptId, isDisposalTab);
  const detailData = detail.data;
  const lineRows = detailData?.lines ?? EMPTY_LINES;
  const isDetailNotFound = detail.isError && isReceiptNotFound(detail.error);

  const historyQuery = {
    ...toIssueFilterQuery(historyFilters),
    ...(historyPage > 1 ? { page: historyPage } : {}),
    size: historyPageSize,
  };

  const issueList = useGoodsIssues(historyQuery, isHistoryTab);
  const issueRows = issueList.data?.items ?? EMPTY_ISSUE_ROWS;
  const issuePageView = toPageView(
    issueList.data?.page ?? { page: historyPage, size: 0, total: 0 },
    issueRows.length,
  );

  const issueDetail = useGoodsIssueDetail(selectedIssueId, isHistoryTab);
  const issueDetailData = issueDetail.data;
  const issueLineRows = issueDetailData?.lines ?? EMPTY_ISSUE_LINES;
  const isIssueDetailNotFound = issueDetail.isError && isIssueNotFound(issueDetail.error);

  const submission = readSubmission(issueDetailData?.issue.approvalRequestId);
  const approvalRequest = useApprovalRequest(submission, isHistoryTab);

  const lineItemIds = isHistoryTab
    ? issueLineRows.map((line) => line.itemId)
    : lineRows.map((line) => line.itemId);
  const lineWarehouseId = isHistoryTab
    ? (issueDetailData?.issue.sourceWarehouseId ?? null)
    : (detailData?.receipt.warehouseId ?? null);
  const lineLotIds = (isHistoryTab ? issueLineRows : lineRows).map((line) => line.lotId);
  const hasLineSelection = isHistoryTab ? selectedIssueId !== null : selectedReceiptId !== null;

  const items = useItemNames(lineItemIds, hasLineSelection);
  const uoms = useUomOptions(hasLineSelection);

  const lots = useLotOptions(lineLotIds, hasLineSelection);

  const locations = useLocationOptions(lineWarehouseId);

  const disposalPartners = useDisposalPartnerOptions(
    DISPOSAL_PARTNER_ROLE_CODE,
    isDisposalTab && selectedReceiptId !== null,
  );

  const partnerNames = usePartnerNames(
    isHistoryTab && (issueDetailData?.issue.destinationId ?? null) !== null,
  );

  const balances = useOnHandBalances(
    isDisposalTab ? (detailData?.receipt.warehouseId ?? null) : null,
    isDisposalTab ? lineRows.map((line) => line.lotId) : NO_LOT_IDS,
  );

  const requestedLots = useRequestedLots(
    isDisposalTab ? (detailData?.receipt.goodsReceiptId ?? null) : null,
    lineRows.map((line) => line.lotId),
  );

  const [lineDraft, setLineDraft] = useState<LineDraft>(EMPTY_LINE_DRAFT);

  useEffect(() => {
    setLineDraft(EMPTY_LINE_DRAFT);
  }, [selectedReceiptId]);

  const [hasNotFoundNotice, setNotFoundNotice] = useState(false);

  const [hasIssueNotFoundNotice, setIssueNotFoundNotice] = useState(false);

  const toScreenParams = (next: {
    tab: DisposalIssueTab;
    filters: ReceiptFilters;
    page: number;
    pageSize: number;
    historyFilters: IssueFilters;
    historyPage: number;
    historyPageSize: number;
    goodsReceiptId: number | null;
    goodsIssueId: number | null;
  }): URLSearchParams => {
    const params = new URLSearchParams();
    const tabParam = toTabParam(next.tab);

    if (tabParam !== null) params.set(TAB_KEY, tabParam);

    for (const [key, value] of toSearchParams(next.filters, next.page, next.pageSize)) {
      params.set(key, value);
    }

    for (const [key, value] of toHistorySearchParams(
      next.historyFilters,
      next.historyPage,
      next.historyPageSize,
    )) {
      params.set(key, value);
    }

    if (next.goodsReceiptId !== null) {
      params.set(SELECTION_KEYS.goodsReceipt, String(next.goodsReceiptId));
    }

    if (next.goodsIssueId !== null) {
      params.set(HISTORY_SELECTION_KEYS.goodsIssue, String(next.goodsIssueId));
    }

    return params;
  };

  const currentAddress = {
    tab,
    filters,
    page,
    pageSize,
    historyFilters,
    historyPage,
    historyPageSize,
    goodsReceiptId: selectedReceiptId,
    goodsIssueId: selectedIssueId,
  };

  const addressRef = useRef(currentAddress);

  addressRef.current = currentAddress;

  const [disposalDraft, setDisposalDraft] = useState<DisposalDraft>(EMPTY_DISPOSAL_DRAFT);

  const [resubmitReason, setResubmitReason] = useState('');

  const [chain, setChain] = useState<SubmitChain>(NO_CHAIN);

  const [chainTargetKey, setChainTargetKey] = useState<string | null>(null);

  const [resubmitTargetKey, setResubmitTargetKey] = useState<string | null>(null);

  const [localFieldErrors, setLocalFieldErrors] = useState<Record<string, string>>(NO_FIELD_ERRORS);
  const [localResubmitError, setLocalResubmitError] = useState<string | undefined>(undefined);

  const [hasReloadFailure, setReloadFailure] = useState(false);

  const [isSubmitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [isResubmitConfirmOpen, setResubmitConfirmOpen] = useState(false);
  const [isPostConfirmOpen, setPostConfirmOpen] = useState(false);
  const [isDiscardOpen, setDiscardOpen] = useState(false);

  const [postResult, setPostResult] = useState<IssueView | null>(null);

  const [postTargetKey, setPostTargetKey] = useState<string | null>(null);

  const registerTargetKey = selectedReceiptId === null ? null : String(selectedReceiptId);
  const issueTargetKey = selectedIssueId === null ? null : String(selectedIssueId);

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const fetchIssueDetail = useIssueDetailFetcher();

  const createWrite = useCreateGoodsIssue({
    onSuccess: (created) => {
      setChain({
        kind: 'created',
        issue: created,
        reason: disposalDraft.reason,
        tokenSettled: false,
      });
      setLineDraft(EMPTY_LINE_DRAFT);

      const [date = '', time = ''] = plantNowLocal().split('T');
      const autoValues = { ...autoFilledRef.current, issuedDate: date, issuedTime: time };

      autoNowRef.current = { ...autoNowRef.current, date, time };
      autoFilledRef.current = autoValues;
      setDisposalDraft(
        applyDisposalAutoFill(EMPTY_DISPOSAL_DRAFT, NO_DISPOSAL_AUTO_VALUES, autoValues),
      );
      setLocalFieldErrors(NO_FIELD_ERRORS);
      setSearchParams(
        toScreenParams({ ...addressRef.current, goodsIssueId: created.issue.goodsIssueId }),
      );

      void fetchIssueDetail(created.issue.goodsIssueId)
        .catch(() => undefined)
        .finally(() => {
          setChain((prev) =>
            prev.kind === 'created' && prev.issue.issue.goodsIssueId === created.issue.goodsIssueId
              ? { ...prev, tokenSettled: true }
              : prev,
          );
        });
    },
  });

  const chainSubmitWrite = useRequestApproval({
    goodsIssueId: chain.kind === 'created' ? chain.issue.issue.goodsIssueId : null,
    onSuccess: () => {
      setChain((prev) =>
        prev.kind === 'created' ? { kind: 'submitted', issue: prev.issue } : prev,
      );
      setSubmitConfirmOpen(false);
    },
  });

  const resubmitWrite = useRequestApproval({
    goodsIssueId: selectedIssueId,
    onSuccess: () => {
      setResubmitReason('');
      setLocalResubmitError(undefined);
      setResubmitConfirmOpen(false);

      const isSameIssue =
        chain.kind === 'created' && chain.issue.issue.goodsIssueId === selectedIssueId;

      if (!isSameIssue) return;

      setChain((prev) =>
        prev.kind === 'created' ? { kind: 'submitted', issue: prev.issue } : prev,
      );

      resetIfIdle(chainSubmitWrite);
    },
  });

  const postWrite = usePostGoodsIssue({
    goodsIssueId: selectedIssueId,
    onSuccess: (posted) => {
      setPostResult(posted);
      setPostConfirmOpen(false);
    },
  });

  const isChainPending =
    createWrite.isSaving ||
    chainSubmitWrite.isSaving ||
    (chain.kind === 'created' && !chain.tokenSettled);
  const isLocked = isChainPending || resubmitWrite.isSaving || postWrite.isSaving;

  const applyUserNavigation = (next: Parameters<typeof toScreenParams>[0]): boolean => {
    if (isLocked) return false;

    setSearchParams(toScreenParams(next));

    return true;
  };

  const applyQuery = (nextFilters: ReceiptFilters, nextPage = 1, nextSize = pageSize): void => {
    const moved = applyUserNavigation({
      ...currentAddress,
      filters: nextFilters,
      page: nextPage,
      pageSize: nextSize,
      goodsReceiptId: null,
    });

    if (moved) setNotFoundNotice(false);
  };

  const deselectConfirm = useDeselectConfirm();

  const toggleSelectReceipt = (goodsReceiptId: number): void => {
    const apply = (): void => {
      const moved = applyUserNavigation({
        ...currentAddress,
        goodsReceiptId: goodsReceiptId === selectedReceiptId ? null : goodsReceiptId,
      });

      if (moved) setNotFoundNotice(false);
    };

    if (goodsReceiptId === selectedReceiptId)
      deselectConfirm.request(hasAnyLineDraftValue(lineDraft), apply);
    else apply();
  };

  const applyHistoryQuery = (
    nextFilters: IssueFilters,
    nextPage = 1,
    nextSize = historyPageSize,
  ): void => {
    const moved = applyUserNavigation({
      ...currentAddress,
      historyFilters: nextFilters,
      historyPage: nextPage,
      historyPageSize: nextSize,
      goodsIssueId: null,
    });

    if (moved) setIssueNotFoundNotice(false);
  };

  const toggleSelectIssue = (goodsIssueId: number): void => {
    const apply = (): void => {
      const moved = applyUserNavigation({
        ...currentAddress,
        goodsIssueId: goodsIssueId === selectedIssueId ? null : goodsIssueId,
      });

      if (moved) setIssueNotFoundNotice(false);
    };

    if (goodsIssueId === selectedIssueId)
      deselectConfirm.request(resubmitReason.trim() !== '', apply);
    else apply();
  };

  const changeTab = (nextTab: string): void => {
    const target = DISPOSAL_ISSUE_TABS.find((value) => value === nextTab);

    if (target === undefined || target === tab) return;

    applyUserNavigation({ ...currentAddress, tab: target });
  };

  const openCreatedIssue = (goodsIssueId: number): void => {
    applyUserNavigation({ ...currentAddress, tab: 'history', goodsIssueId });
  };

  const chainSubmitWriteRef = useRef(chainSubmitWrite);

  chainSubmitWriteRef.current = chainSubmitWrite;

  const dispatchedChainRef = useRef<SubmitChain | null>(null);

  useEffect(() => {
    if (chain.kind !== 'created') return;
    if (!chain.tokenSettled) return;
    if (dispatchedChainRef.current === chain) return;

    dispatchedChainRef.current = chain;

    const body = toApprovalRequest(chain.reason);

    if (body === null) return;

    chainSubmitWriteRef.current.write(body);
  }, [chain]);

  const collectRegisterRef = useRef((): void => {});

  collectRegisterRef.current = (): void => {
    setSubmitConfirmOpen(false);
    setDiscardOpen(false);
    setLocalFieldErrors(NO_FIELD_ERRORS);
    setReloadFailure(false);
    resetIfIdle(createWrite);
    resetIfIdle(chainSubmitWrite);

    if (!isChainPending) {
      setChain(NO_CHAIN);
      setChainTargetKey(null);
    }
  };

  useEffect(() => {
    collectRegisterRef.current();
  }, [registerTargetKey]);

  const collectResubmitRef = useRef((): void => {});

  collectResubmitRef.current = (): void => {
    setResubmitConfirmOpen(false);
    setResubmitReason('');
    setLocalResubmitError(undefined);
    resetIfIdle(resubmitWrite);

    setPostConfirmOpen(false);
    resetIfIdle(postWrite);

    if (!postWrite.isSaving) {
      setPostResult(null);
      setPostTargetKey(null);
    }
  };

  useEffect(() => {
    collectResubmitRef.current();
  }, [issueTargetKey]);

  const hasReceiptDetail = detailData !== undefined;
  const hasIssueDetail = issueDetailData !== undefined;

  useEffect(() => {
    if (isDisposalTab && hasReceiptDetail) return;

    setSubmitConfirmOpen(false);
    setDiscardOpen(false);
  }, [isDisposalTab, hasReceiptDetail]);

  useEffect(() => {
    if (isHistoryTab && hasIssueDetail) return;

    setResubmitConfirmOpen(false);
    setPostConfirmOpen(false);
  }, [isHistoryTab, hasIssueDetail]);

  useEffect(() => {
    if (selectedReceiptId === null) return;
    if (!isDetailNotFound) return;

    setNotFoundNotice(true);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);

        next.delete(SELECTION_KEYS.goodsReceipt);

        return next;
      },
      { replace: true },
    );
  }, [selectedReceiptId, isDetailNotFound, setSearchParams]);

  useEffect(() => {
    if (selectedReceiptId !== null) setNotFoundNotice(false);
  }, [selectedReceiptId]);

  useEffect(() => {
    if (selectedIssueId === null) return;
    if (!isIssueDetailNotFound) return;

    setIssueNotFoundNotice(true);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);

        next.delete(HISTORY_SELECTION_KEYS.goodsIssue);

        return next;
      },
      { replace: true },
    );
  }, [selectedIssueId, isIssueDetailNotFound, setSearchParams]);

  useEffect(() => {
    if (selectedIssueId !== null) setIssueNotFoundNotice(false);
  }, [selectedIssueId]);

  const refreshAll = (): void => {
    if (isDisposalTab) {
      void list.refetch();

      if (selectedReceiptId !== null) void detail.refetch();

      balances.refetch();
      requestedLots.refetch();

      return;
    }

    void issueList.refetch();

    if (selectedIssueId !== null) void issueDetail.refetch();

    if (submission.kind === 'submitted') void approvalRequest.refetch();
  };

  const retryReferences = (): void => {
    warehouses.refetch();
  };

  const retryLineReferences = (): void => {
    items.refetch();
    uoms.refetch();
    lots.refetch();
    locations.refetch();
  };

  const warehouseReference = toReference(
    warehouses,
    filters.warehouse === '' ? null : Number(filters.warehouse),
  );

  const warehouseOptions = toSelectOptions(
    narrowToDefectWarehouses(warehouses.entries, DEFECT_WAREHOUSE_TYPE_CODES).filter(
      (entry) => inCurrentPlant(entry.plantId) && isWarehouseChoice(entry, filters.warehouse),
    ),
  );

  const codeLists = useDisposalCodeLists();
  const codeOptions = toCodeOptionSets(codeLists.values, codeLists.names);
  const historyIssueTypeOptions = toCodeOptionSets(
    { ...codeLists.values, issueType: codeLists.historyIssueTypes },
    codeLists.names,
  ).issueType;
  const codeName = toCodeNameOf(codeLists.names);

  const disposalPartnerOptions = disposalPartners.entries;

  const disposalPartnerCondition = readDisposalPartnerCondition(
    disposalPartners,
    isDisposalPartnerRolePending(DISPOSAL_PARTNER_ROLE_CODE),
  );

  const autoIssueType = onlyOptionValue(codeOptions.issueType);
  const autoSourceDocumentType = onlyOptionValue(codeOptions.sourceDocumentType);
  const autoDisposalPartner =
    disposalPartnerCondition === 'ready' ? onlyOptionValue(disposalPartners.entries) : '';
  const autoFilledRef = useRef(NO_DISPOSAL_AUTO_VALUES);
  const autoNowRef = useRef<{ receiptId: number | null; date: string; time: string }>({
    receiptId: null,
    date: '',
    time: '',
  });

  useEffect(() => {
    if (!isDisposalTab || selectedReceiptId === null) return;

    if (autoNowRef.current.receiptId !== selectedReceiptId) {
      const [date = '', time = ''] = plantNowLocal().split('T');

      autoNowRef.current = { receiptId: selectedReceiptId, date, time };
    }

    const previous = autoFilledRef.current;
    const next = {
      issueType: autoIssueType,
      sourceDocumentType: autoSourceDocumentType,
      issuedDate: autoNowRef.current.date,
      issuedTime: autoNowRef.current.time,
      disposalPartnerId: autoDisposalPartner,
    };

    autoFilledRef.current = next;
    setDisposalDraft((prev) => applyDisposalAutoFill(prev, previous, next));
  }, [
    isDisposalTab,
    selectedReceiptId,
    autoIssueType,
    autoSourceDocumentType,
    autoDisposalPartner,
  ]);

  const lineTableRows = toDisposalLineRows(lineRows, lineDraft, balances, requestedLots.requestOf);

  const isRequestClosed =
    requestedLots.issues.length > 0 && lineTableRows.every((row) => row.select.kind === 'blocked');

  const selection = describeDisposalSelection(lineTableRows);

  const itemNameOf = (itemId: number): string => describeReference(items.of(itemId));
  const lotNameOf = (lotId: number): string => describeReference(toReference(lots, lotId));
  const qtyTextOf = (qty: number, uomId: number): string =>
    t.lineTable.receiptQtyPair(qty, describeReference(toReference(uoms, uomId)));

  const submitInputs = toDisposalLines(selection.selectedRows);

  const submitLines: SubmitLineSummary[] = submitInputs.map((line, index) => {
    const item = splitCodeName(itemNameOf(line.itemId), '');
    const uom = splitCodeName(describeReference(toReference(uoms, line.uomId)), '').code;

    return {
      ordinal: index + 1,
      itemName: item.name === '' ? item.code : item.name,
      itemCode: item.name === '' ? '' : item.code,
      lot: lotNameOf(line.lotId),
      qty: t.lineTable.receiptQtyPair(line.issueQty, uom),
    };
  });

  const toResultSummary = (created: IssueDetailResult) => ({
    goodsIssueNo: created.issue.goodsIssueNo,
    statusCode: codeName('issueStatus', created.issue.statusCode),
    lines: created.lines.map((line, index): ResultLineSummary => ({
      ordinal: index + 1,
      item: itemNameOf(line.itemId),
      lot: lotNameOf(line.lotId),
      qty: qtyTextOf(line.issueQty, line.uomId),
    })),
  });

  const isChainForCurrentTarget = chainTargetKey === registerTargetKey;
  const isResubmitForCurrentTarget = resubmitTargetKey === issueTargetKey;
  const isPostForCurrentTarget = postTargetKey === issueTargetKey;

  const issueUomIds = new Set(issueLineRows.map((line) => line.uomId));
  const [issueUomId] = [...issueUomIds];
  const issueTotalQtyText =
    issueUomIds.size === 1 && issueUomId !== undefined
      ? qtyTextOf(
          issueLineRows.reduce((sum, line) => sum + line.issueQty, 0),
          issueUomId,
        )
      : t.dialog.mixedUom;

  const resubmitFieldError = isResubmitForCurrentTarget
    ? resubmitWrite.fieldErrors.reason
    : undefined;

  const registerError = isChainForCurrentTarget
    ? (createWrite.error ?? chainSubmitWrite.error)
    : null;
  const resubmitError = isResubmitForCurrentTarget ? resubmitWrite.error : null;

  const postError = isPostForCurrentTarget ? postWrite.error : null;

  const hasSubmitFailure =
    registerError !== null || Object.keys(chainSubmitWrite.fieldErrors).length > 0;

  const formFieldErrors = isChainForCurrentTarget
    ? { ...createWrite.fieldErrors, ...chainSubmitWrite.fieldErrors, ...localFieldErrors }
    : localFieldErrors;

  const blockReason = disposalBlockReason({
    codeOptions,
    draft: disposalDraft,
    selection: selection.ready,
    disposalPartner: disposalPartnerCondition,
    requestedLots,
  });

  const disposalDestination = readDisposalDestination(disposalDraft);
  const disposalPartnerLabel =
    disposalPartnerOptions.find((option) => option.value === disposalDraft.disposalPartnerId)
      ?.label ?? null;

  const hasDraft = hasAnyLineDraftValue(lineDraft) || hasAnyDisposalDraftValue(disposalDraft);

  const actionReasonId = useId();
  const discardReasonId = `${actionReasonId}-discard`;

  const findRegisterBlocked = (): Record<string, string> | null => {
    const errors = validateDisposalDraft(disposalDraft);

    if (Object.keys(errors).length > 0) return errors;

    return blockReason === null ? null : {};
  };

  const openSubmitConfirm = (): void => {
    const blocked = findRegisterBlocked();

    setLocalFieldErrors(blocked ?? NO_FIELD_ERRORS);

    if (blocked !== null) return;

    setSubmitConfirmOpen(true);
  };

  const startSubmitChain = (receipt: ReceiptView): void => {
    setSubmitConfirmOpen(false);

    setChain(NO_CHAIN);
    setReloadFailure(false);
    resetIfIdle(createWrite);
    resetIfIdle(chainSubmitWrite);

    const blocked = findRegisterBlocked();

    if (blocked !== null) {
      setLocalFieldErrors(blocked);

      return;
    }

    const body = toGoodsIssueRequest({
      receipt,
      lines: submitInputs,
      draft: disposalDraft,
      now: new Date(),
    });

    if (body === null) return;

    setChainTargetKey(registerTargetKey);
    createWrite.write(body);
  };

  const discardDrafts = (): void => {
    setLineDraft(EMPTY_LINE_DRAFT);
    setDisposalDraft(EMPTY_DISPOSAL_DRAFT);
    setLocalFieldErrors(NO_FIELD_ERRORS);
    setDiscardOpen(false);
    setChain(NO_CHAIN);
    setChainTargetKey(null);
    setReloadFailure(false);
    resetIfIdle(createWrite);
    resetIfIdle(chainSubmitWrite);
  };

  const reloadRegisterTarget = (): void => {
    setReloadFailure(false);

    if (chain.kind === 'created') {
      void fetchIssueDetail(chain.issue.issue.goodsIssueId).catch(() => {
        setReloadFailure(true);
      });

      return;
    }

    if (isAlreadyRequested(createWrite.error)) resetIfIdle(createWrite);
    refreshAll();
  };

  const approvalState = ((): ApprovalProgressState => {
    if (submission.kind === 'notSubmitted') return { kind: 'notSubmitted' };
    if (submission.kind === 'unusable') return { kind: 'unusable' };
    if (approvalRequest.isError) return { kind: 'failed', error: approvalRequest.error };
    if (approvalRequest.data === undefined) return { kind: 'loading' };

    return {
      kind: 'ready',
      view: toRequestProgressView(
        approvalRequest.data,
        REJECTION_DECISION_CODES,
        APPROVED_APPROVAL_STATUS_CODES,
      ),
    };
  })();

  const postApproval = readPostApproval(
    APPROVED_APPROVAL_STATUS_CODES,
    approvalState.kind === 'ready' ? approvalState.view : null,
  );
  const isPosted = hasPostedLine(issueLineRows) || (postResult !== null && isPostForCurrentTarget);
  const isCancelled = issueDetailData?.issue.statusCode === 'CANCELLED';
  const isCancelRequested = issueDetailData?.issue.statusCode === 'CANCEL_REQUESTED';
  const isIssueClosed =
    isCancelled || isCancelRequested || issueDetailData?.issue.statusCode === 'POSTED';
  const isOpenReturn =
    issueDetailData !== undefined &&
    isReturnWithoutApproval(issueDetailData.issue) &&
    !isIssueClosed &&
    !isPosted;
  const disposalApprovalStatus =
    approvalState.kind === 'ready' &&
    approvalState.view.approvalTypeCode === DISPOSAL_APPROVAL_TYPE_CODE
      ? approvalState.view.statusCode
      : null;
  const isDisposalApproved = disposalApprovalStatus === 'APPROVED';
  const isDisposalRejected = disposalApprovalStatus === 'REJECTED' && !isPosted && !isIssueClosed;
  const isDisposalPosted =
    isPosted &&
    submission.kind === 'submitted' &&
    !isCancelled &&
    issueDetailData?.issue.issueTypeCode === DISPOSAL_ISSUE_TYPE_CODE;
  const resubmitBlock = resubmitBlockReason({
    submission: submission.kind,
    isRejected: isDisposalRejected,
    reason: resubmitReason,
  });

  const findResubmitBlocked = (): string | undefined => {
    if (readReason(resubmitReason).kind === 'empty') return t.errors.reasonRequired;

    return resubmitBlock === null ? undefined : t.errors.reasonRequired;
  };

  const openResubmitConfirm = (): void => {
    const blocked = findResubmitBlocked();

    setLocalResubmitError(blocked);

    if (blocked !== undefined) return;

    setResubmitConfirmOpen(true);
  };

  const sendResubmit = (): void => {
    setResubmitConfirmOpen(false);

    const blocked = findResubmitBlocked();

    if (blocked !== undefined) {
      setLocalResubmitError(blocked);

      return;
    }

    const body = toApprovalRequest(resubmitReason);

    if (body === null) return;

    setResubmitTargetKey(issueTargetKey);
    resubmitWrite.write(body);
  };

  const detailWarehouseName = describeReference(
    toReference(warehouses, detailData?.receipt.warehouseId ?? null),
  );

  const issueWarehouseName = describeReference(
    toReference(warehouses, issueDetailData?.issue.sourceWarehouseId ?? null),
  );

  const postBlock = postBlockReason({
    isCancelled,
    isCancelRequested,
    isPosted,
    submission: submission.kind,
    approval:
      approvalState.kind === 'ready' && disposalApprovalStatus === null
        ? { kind: 'notApproved' }
        : postApproval,
  });

  const postReasonSummary: PostReasonSummary =
    approvalState.kind === 'ready'
      ? { kind: 'known', firstLine: firstReasonLine(approvalState.view.reasonLines) }
      : { kind: 'unread' };

  const openPostConfirm = (): void => {
    if (postBlock !== null) return;

    setPostConfirmOpen(true);
  };

  const sendPost = (issue: IssueView): void => {
    setPostConfirmOpen(false);

    if (postBlock !== null) return;

    setPostResult(null);
    setPostTargetKey(issueTargetKey);
    postWrite.write(toPostRequest({ issue, now: new Date() }));
  };

  const hasLineReferenceError = items.isError || uoms.isError || lots.isError || locations.isError;

  const viewSwitch = (
    <div className="field-cell replenishment-view-switch">
      <span className="field-label" aria-hidden="true">
        {t.tabs.viewLabel}
      </span>
      <Segmented
        label={t.tabs.label}
        options={DISPOSAL_ISSUE_TABS.map((value) => ({
          value,
          label: tabLabel(value),
          disabled: isLocked && value !== tab,
        }))}
        value={tab}
        onChange={changeTab}
      />
    </div>
  );

  const disposalTabContent: ReactNode = (
    <>
      {list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:disposal-issue:disposal"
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
              isLocked={isLocked}
              warehouseOptions={warehouseOptions}
              receiptTypeOptions={codeOptions.receiptType}
              statusOptions={codeOptions.status}
              chipNames={{ warehouse: describeReference(warehouseReference) }}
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
                    rows={rows.map((row) => ({
                      ...row,
                      receiptTypeCode: codeName('receiptType', row.receiptTypeCode),
                      statusCode: codeName('status', row.statusCode),
                    }))}
                    isLoading={list.isPending}
                    isLocked={isLocked}
                    isBeyondLast={pageView.isBeyondLast}
                    selectedReceiptId={selectedReceiptId}
                    warehouseLookup={warehouses}
                    onFirstPage={() => {
                      applyQuery(filters);
                    }}
                    onToggleSelect={toggleSelectReceipt}
                    onRetryReferences={retryReferences}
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
                        applyQuery(filters, 1, nextSize);
                      }}
                    />
                  )}
                </>
              )}
            </>
          ),
        }}
        detail={{
          label: `${t.panes.lines} · ${t.result.label}`,
          bare: true,
          content: (
            <>
              <section className="pane outbound-detail" aria-label={t.panes.lines}>
                {hasNotFoundNotice && selectedReceiptId === null && (
                  <EmptyState
                    size="sm"
                    live
                    title={t.empty.notFoundTitle}
                    description={t.empty.notFoundDescription}
                  />
                )}

                {!hasNotFoundNotice && selectedReceiptId === null && (
                  <EmptyState
                    size="sm"
                    title={t.empty.noSelectionTitle}
                    description={t.empty.noSelectionDescription}
                  />
                )}

                {selectedReceiptId !== null && detailData === undefined && (
                  <div role="status" aria-label={t.loading.detail}>
                    <SkeletonText lines={3} />
                  </div>
                )}

                {detailData !== undefined && (
                  <>
                    <ReceiptSummaryPane
                      receipt={{
                        ...detailData.receipt,
                        receiptTypeCode: codeName(
                          'receiptType',
                          detailData.receipt.receiptTypeCode,
                        ),
                        statusCode: codeName('status', detailData.receipt.statusCode),
                      }}
                      warehouseName={detailWarehouseName}
                    />

                    <GrLineTable
                      rows={lineTableRows}
                      itemNames={items}
                      uomLookup={uoms}
                      lotLookup={lots}
                      locationLookup={locations}
                      hasBalanceError={balances.isError}
                      hasBalanceTruncated={balances.truncated}
                      isLocked={isLocked}
                      selection={selection}
                      onToggleSelect={(goodsReceiptLineId) => {
                        setLineDraft((prev) => toggleLineSelection(prev, goodsReceiptLineId));
                      }}
                      onChangeQty={(goodsReceiptLineId, text) => {
                        setLineDraft((prev) => setDraftQty(prev, goodsReceiptLineId, text));
                      }}
                      onRetryReferences={retryLineReferences}
                      onRetryBalances={() => {
                        balances.refetch();
                      }}
                    />

                    {requestedLots.issues.length > 0 && (
                      <AlertBanner
                        variant="info"
                        title={isRequestClosed ? t.requested.allTitle : t.requested.partialTitle}
                      >
                        {!isRequestClosed && (
                          <div className="form-actions">
                            {requestedLots.issues.map((issue) => (
                              <Button
                                key={issue.goodsIssueId}
                                variant="outlined"
                                size="sm"
                                disabled={isLocked}
                                onClick={() => {
                                  openCreatedIssue(issue.goodsIssueId);
                                }}
                              >
                                {t.requested.open(issue.goodsIssueNo)}
                              </Button>
                            ))}
                          </div>
                        )}
                      </AlertBanner>
                    )}

                    {requestedLots.isError && (
                      <div className="field-cell">
                        <span className="field-note">{t.actionReasons.requestedLotsFailed}</span>
                        <Button
                          variant="outlined"
                          size="sm"
                          disabled={isLocked}
                          onClick={requestedLots.refetch}
                        >
                          {messages.common.retry}
                        </Button>
                      </div>
                    )}

                    <h3 className="outbound-detail-title">
                      {isRequestClosed ? t.requested.listTitle : t.form.label}
                      {isRequestClosed && (
                        <span className="disposal-requested-count">
                          {t.requested.count(requestedLots.issues.length)}
                        </span>
                      )}
                    </h3>
                    {isRequestClosed ? (
                      requestedLots.issues.map((issue) => (
                        <RequestedIssuePane
                          key={issue.goodsIssueId}
                          requested={issue}
                          codeName={codeName}
                          describeLine={(line) => ({
                            ...splitCodeName(itemNameOf(line.itemId), ''),
                            lot: lotNameOf(line.lotId),
                            qty: qtyTextOf(line.issueQty, line.uomId),
                          })}
                          isLocked={isLocked}
                          onOpen={() => {
                            openCreatedIssue(issue.goodsIssueId);
                          }}
                        />
                      ))
                    ) : (
                      <DisposalForm
                        values={disposalDraft}
                        codeOptions={codeOptions}
                        disposalPartnerOptions={disposalPartnerOptions}
                        disposalPartnerCondition={disposalPartnerCondition}
                        fieldErrors={formFieldErrors}
                        isLocked={isLocked}
                        onChangeCode={(key: DisposalCodeKey, value) => {
                          setDisposalDraft((prev) => ({
                            ...prev,
                            codes: { ...prev.codes, [key]: value },
                          }));
                        }}
                        onChangeIssuedDate={(value) => {
                          setDisposalDraft((prev) => ({ ...prev, issuedDate: value }));
                        }}
                        onChangeIssuedTime={(value) => {
                          setDisposalDraft((prev) => ({ ...prev, issuedTime: value }));
                        }}
                        onChangeRemarks={(value) => {
                          setDisposalDraft((prev) => ({ ...prev, remarks: value }));
                        }}
                        onToggleSelfDisposal={(value) => {
                          setDisposalDraft((prev) => withSelfDisposal(prev, value));
                        }}
                        onChangeDisposalPartner={(value) => {
                          setDisposalDraft((prev) => ({ ...prev, disposalPartnerId: value }));
                        }}
                        onChangeReason={(value) => {
                          setDisposalDraft((prev) => ({ ...prev, reason: value }));
                        }}
                      />
                    )}

                    <WriteErrorBanner error={registerError} onReload={reloadRegisterTarget} />

                    {registerError?.kind === 'network' && (
                      <p className="field-error">{t.notes.submitRecheck}</p>
                    )}

                    {hasReloadFailure && <p className="field-error">{t.notes.reloadFailed}</p>}

                    {!isRequestClosed && (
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
                            aria-describedby={blockReason === null ? undefined : actionReasonId}
                            onClick={openSubmitConfirm}
                          >
                            {t.actions.submitDisposal}
                          </Button>
                          {blockReason !== null && (
                            <span
                              id={actionReasonId}
                              className={
                                isRequiredCodeListPending(codeOptions)
                                  ? 'field-note'
                                  : 'visually-hidden'
                              }
                            >
                              {blockReason}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {isSubmitConfirmOpen && (
                      <SubmitConfirmDialog
                        summary={{
                          goodsReceiptNo: detailData.receipt.goodsReceiptNo,
                          warehouseName: detailWarehouseName,
                          issueTypeName: codeName('issueType', disposalDraft.codes.issueType),
                          sourceDocumentTypeName:
                            t.codeNames.sourceDocumentType[
                              disposalDraft.codes.sourceDocumentType
                            ] ?? disposalDraft.codes.sourceDocumentType,
                          reasonName: codeName('reason', disposalDraft.codes.reason),
                          issuedAt: formatDateTime(toIssuedLocal(disposalDraft)),
                          businessDate: toBusinessDate(toIssuedLocal(disposalDraft)),
                          remarks: disposalDraft.remarks,
                          destination: describeDisposalDestination(
                            disposalDestination,
                            disposalPartnerLabel,
                          ),
                          lines: submitLines,
                          reason: disposalDraft.reason,
                          hasUnknownOnHand: selection.selectedRows.some(
                            (row) => row.onHand.kind !== 'known',
                          ),
                        }}
                        onConfirm={() => {
                          startSubmitChain(detailData.receipt);
                        }}
                        onClose={() => {
                          setSubmitConfirmOpen(false);
                        }}
                      />
                    )}

                    {isDiscardOpen && (
                      <DiscardConfirmDialog
                        onConfirm={discardDrafts}
                        onClose={() => {
                          setDiscardOpen(false);
                        }}
                      />
                    )}
                  </>
                )}
              </section>

              {chain.kind !== 'none' && isChainForCurrentTarget && (
                <RegisterResultPane
                  outcome={
                    chain.kind === 'submitted'
                      ? { kind: 'submitted', issue: toResultSummary(chain.issue) }
                      : {
                          kind: hasSubmitFailure ? 'partial' : 'submitting',
                          issue: toResultSummary(chain.issue),
                        }
                  }
                  isLocked={isLocked}
                  onOpenIssue={() => {
                    openCreatedIssue(chain.issue.issue.goodsIssueId);
                  }}
                />
              )}
            </>
          ),
        }}
      />
    </>
  );

  const historyTabContent: ReactNode = (
    <>
      {issueList.isError && (
        <LoadErrorBanner
          error={issueList.error}
          onRetry={() => {
            void issueList.refetch();
          }}
        />
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:disposal-issue:history"
        filter={{
          label: t.panes.filter,
          content: (
            <GiFilterBar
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
              appliedFilters={historyFilters}
              isLocked={isLocked}
              issueTypeOptions={historyIssueTypeOptions}
              reasonOptions={codeOptions.reason}
              statusOptions={codeOptions.issueStatus}
              onSearch={(nextFilters) => {
                applyHistoryQuery(nextFilters);
              }}
              onRemoveFilter={(key: RemovableIssueChipKey) => {
                applyHistoryQuery(clearIssueFilter(historyFilters, key));
              }}
              onReset={() => {
                applyHistoryQuery(DEFAULT_ISSUE_FILTERS);
              }}
            />
          ),
        }}
        list={{
          label: t.panes.historyList,
          title: t.panes.historyList,
          count: issueList.data?.page.total,
          content: (
            <>
              {!issueList.isError && (
                <>
                  <GiTable
                    rows={issueRows.map((row) => ({
                      ...row,
                      reasonCode:
                        row.reasonCode === null ? null : codeName('reason', row.reasonCode),
                      statusCode: codeName('issueStatus', row.statusCode),
                    }))}
                    isLoading={issueList.isPending}
                    isLocked={isLocked}
                    isBeyondLast={issuePageView.isBeyondLast}
                    selectedIssueId={selectedIssueId}
                    warehouseLookup={warehouses}
                    onFirstPage={() => {
                      applyHistoryQuery(historyFilters);
                    }}
                    onToggleSelect={toggleSelectIssue}
                    onRetryReferences={retryReferences}
                  />
                  {!issueList.isPending && (
                    <PageNav
                      view={issuePageView}
                      isLocked={isLocked}
                      onChange={(nextPage) => {
                        applyHistoryQuery(historyFilters, nextPage);
                      }}
                      sizes={LIST_PAGE_SIZES}
                      onChangeSize={(nextSize) => {
                        applyHistoryQuery(historyFilters, 1, nextSize);
                      }}
                    />
                  )}
                </>
              )}
            </>
          ),
        }}
        detail={{
          label: t.panes.historyDetail,
          className: 'outbound-detail',
          content: (
            <>
              {hasIssueNotFoundNotice && selectedIssueId === null && (
                <EmptyState
                  size="sm"
                  live
                  title={t.empty.issueNotFoundTitle}
                  description={t.empty.issueNotFoundDescription}
                />
              )}

              {!hasIssueNotFoundNotice && selectedIssueId === null && (
                <EmptyState
                  size="sm"
                  title={t.empty.historyNoSelectionTitle}
                  description={t.empty.historyNoSelectionDescription}
                />
              )}

              {selectedIssueId !== null && issueDetail.isError && !isIssueDetailNotFound && (
                <LoadErrorBanner
                  error={issueDetail.error}
                  onRetry={() => {
                    void issueDetail.refetch();
                  }}
                />
              )}

              {selectedIssueId !== null &&
                !issueDetail.isError &&
                issueDetailData === undefined && (
                  <div role="status" aria-label={t.loading.issueDetail}>
                    <SkeletonText lines={3} />
                  </div>
                )}

              {!issueDetail.isError && issueDetailData !== undefined && (
                <>
                  <IssueDetailPane
                    issue={{
                      ...issueDetailData.issue,
                      issueTypeCode: codeName('issueType', issueDetailData.issue.issueTypeCode),
                      reasonCode:
                        issueDetailData.issue.reasonCode === null
                          ? null
                          : codeName('reason', issueDetailData.issue.reasonCode),
                      statusCode: codeName('issueStatus', issueDetailData.issue.statusCode),
                    }}
                    warehouseName={issueWarehouseName}
                  />

                  <IssueLineTable
                    rows={issueLineRows}
                    itemNames={items}
                    uomLookup={uoms}
                    lotLookup={lots}
                    locationLookup={locations}
                    hasReferenceError={hasLineReferenceError}
                    onRetryReferences={retryLineReferences}
                  />

                  {isOpenReturn ? (
                    <p className="field-note">{t.notes.openReturn}</p>
                  ) : (
                    <ApprovalProgressPane
                      state={approvalState}
                      isJudgePending={isApprovalJudgePending(APPROVED_APPROVAL_STATUS_CODES)}
                      isIssueClosed={isIssueClosed || hasPostedLine(issueLineRows)}
                      onRetry={() => {
                        void approvalRequest.refetch();
                      }}
                    />
                  )}

                  {!isOpenReturn && !(isIssueClosed && submission.kind === 'notSubmitted') && (
                    <ResubmitPane
                      submission={submission.kind}
                      isApproved={isDisposalApproved}
                      isRejected={isDisposalRejected}
                      reason={resubmitReason}
                      reasonError={localResubmitError ?? resubmitFieldError}
                      blockReason={resubmitBlock}
                      isLocked={isLocked}
                      onChangeReason={(value) => {
                        setResubmitReason(value);
                      }}
                      onOpenConfirm={openResubmitConfirm}
                    />
                  )}

                  <WriteErrorBanner error={resubmitError} onReload={refreshAll} />

                  {resubmitError?.kind === 'network' && (
                    <p className="field-error">{t.notes.submitRecheck}</p>
                  )}

                  {!isOpenReturn && (
                    <PostPane
                      isDone={isDisposalPosted}
                      blockReason={postBlock}
                      destination={describeIssueDestination(issueDetailData.issue, partnerNames)}
                      isLocked={isLocked}
                      onOpenConfirm={openPostConfirm}
                    />
                  )}

                  <SaveErrorBanner error={postError} onReload={refreshAll} />

                  {postError?.kind === 'network' && (
                    <p className="field-error">{t.notes.postRecheck}</p>
                  )}

                  {isPostConfirmOpen && (
                    <PostConfirmDialog
                      summary={{
                        goodsIssueNo: issueDetailData.issue.goodsIssueNo,
                        lineCount: issueLineRows.length,
                        totalQtyText: issueTotalQtyText,
                        reason: postReasonSummary,
                        isJudgePending: isApprovalJudgePending(APPROVED_APPROVAL_STATUS_CODES),
                        hasPostedLine: hasPostedLine(issueLineRows),
                      }}
                      onConfirm={() => {
                        sendPost(issueDetailData.issue);
                      }}
                      onClose={() => {
                        setPostConfirmOpen(false);
                      }}
                    />
                  )}

                  {postResult !== null && isPostForCurrentTarget && (
                    <PostResultPane
                      issue={{
                        goodsIssueNo: postResult.goodsIssueNo,
                        statusCode: codeName('issueStatus', postResult.statusCode),
                        erpMessageQueued: postResult.erpMessageQueued,
                      }}
                    />
                  )}

                  {isResubmitConfirmOpen && (
                    <ResubmitConfirmDialog
                      summary={{
                        goodsIssueNo: issueDetailData.issue.goodsIssueNo,
                        lineCount: issueLineRows.length,
                        totalQtyText: issueTotalQtyText,
                        reason: resubmitReason,
                        reasonFirstLine: firstLineOf(resubmitReason),
                      }}
                      onConfirm={sendResubmit}
                      onClose={() => {
                        setResubmitConfirmOpen(false);
                      }}
                    />
                  )}
                </>
              )}
            </>
          ),
        }}
      />
    </>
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
      {isDisposalTab ? disposalTabContent : historyTabContent}
      {deselectConfirm.dialog}
    </>
  );
};
