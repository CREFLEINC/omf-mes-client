import { AlertBanner, EmptyState, SkeletonText, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import {
  APPROVED_APPROVAL_STATUS_CODES,
  hasCancelRequest,
  isCancelRequested,
  readSubmission,
  REJECTION_DECISION_CODES,
  toRequestProgressView,
} from './approval-progress';
import { ApprovalProgressPane, type ApprovalProgressState } from './approval-progress-pane';
import { BlockedExecutionPane } from './blocked-execution-pane';
import { readCancelAvailability } from './cancel-availability';
import { isSuccessorBlocked } from './cancel-error';
import { CancelPane, type CancelLock } from './cancel-pane';
import { CANCEL_REASON_FIELD, readCancelReason, toCancelRequest } from './cancel-reason-draft';
import { DetailPane } from './detail-pane';
import {
  readSelectedDocumentId,
  toDetailSelection,
  withoutSelection,
  withSelection,
} from './detail-selection';
import {
  cancelTargetOf,
  DOCUMENT_TYPES,
  documentTypeName,
  isDocumentTypeListPending,
  subTypeGroupOf,
  toDocumentTypeOptions,
} from './document-types';
import { fetchDocumentLines, LINE_LIMIT, toLineQuery, TooManyLinesError } from './document-lines';
import { ExecuteCancelDialog } from './execute-cancel-dialog';
import { ExecuteCancelPane } from './execute-cancel-pane';
import {
  DEFAULT_PROGRESS_FILTERS,
  readFilters,
  readPage,
  toListQuery,
  toSearchParams,
  type ProgressFilters,
} from './filters';
import { fillLineExport, lineExportFileName } from './line-export';
import { LoadErrorBanner } from './load-error-banner';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { ProgressFilterBar } from './progress-filter-bar';
import { ProgressTable } from './progress-table';
import {
  documentProgressKeys,
  isDocumentProgressNotFound,
  useCancelApprovalRequest,
  useCancelResourceLock,
  useCodeNames,
  useCodeOptions,
  useDocumentProgressDetail,
  useDocumentProgressList,
  useExecuteDocumentCancel,
  useRequestDocumentCancel,
  useWarehouseOptions,
  useWithdrawDocumentCancel,
  type CancelTarget,
} from './queries';
import { RequestCancelDialog } from './request-cancel-dialog';
import { SCREEN_ROUTES } from './screen-routes';
import type { CancelExecutionView } from './types';
import { WithdrawCancelDialog } from './withdraw-cancel-dialog';
import { useApiClient } from '../../patterns/api-context';
import { newWorkbook } from '../../patterns/xlsx-cell';
import { ExportButton } from '../stock-status/export-button';
import { dateStamp, saveWorkbook } from '../stock-status/xlsx-download';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner } from '../../patterns/master';

const t = messages.documentProgress;

const LIST_PAGE_SIZE = 100;

type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];

interface CancelExecutionState {
  targetKey: string;
  view: CancelExecutionView;
}

interface CancelDialogState {
  documentNo: string;
  documentTypeName: string | null;
  body: ApprovalRequestCreate;
}

export const DocumentProgressScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const filters = useMemo<ProgressFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);

  const documentTypes = DOCUMENT_TYPES;
  const documentTypeOptions = toDocumentTypeOptions(documentTypes);
  const statusOptions = useCodeOptions('LOGISTICS_DOCUMENT_STATUS');

  const baseListQuery = toListQuery(filters, documentTypes, page);
  const listQuery =
    baseListQuery === null
      ? null
      : {
          ...baseListQuery,
          size: pageSize,
        };
  const warehouseOptions = useWarehouseOptions(filters.warehouseId);
  const list = useDocumentProgressList(listQuery);
  const statusName = useCodeNames(listQuery === null ? null : 'LOGISTICS_DOCUMENT_STATUS');
  const subTypeName = useCodeNames(
    listQuery === null ? null : subTypeGroupOf(listQuery.documentTypeCode),
  );

  const rows = list.data?.items ?? [];
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const { client } = useApiClient();
  const lineQuery = toLineQuery(listQuery);
  const exportWarehouse = warehouseOptions.find((option) => option.value === filters.warehouseId);

  const exportLines = async (): Promise<void> => {
    if (lineQuery === null || exportWarehouse === undefined) return;

    const documentType = lineQuery.documentTypeCode;
    const lines = await fetchDocumentLines(client, lineQuery);
    const workbook = fillLineExport(await newWorkbook(), documentType, lines, {
      statusName,
      subTypeName,
    });
    const period = { from: lineQuery.documentDateFrom, to: lineQuery.documentDateTo };

    await saveWorkbook(
      workbook,
      lineExportFileName(documentType, exportWarehouse.code, period, dateStamp(new Date())),
    );
  };

  const selection = toDetailSelection(filters, documentTypes, searchParams);
  const detail = useDocumentProgressDetail(selection);

  const cancelDescriptor =
    selection === null ? null : cancelTargetOf(selection.documentTypeCode, documentTypes);
  const cancelResource = cancelDescriptor?.resource ?? null;

  const cancelTarget: CancelTarget | null =
    cancelDescriptor === null || selection === null
      ? null
      : { ...cancelDescriptor, documentId: selection.documentId };

  const cancelLockQuery = useCancelResourceLock(cancelTarget);

  const submission = readSubmission(detail.data?.cancelApprovalRequestId);
  const approvalRequest = useCancelApprovalRequest(submission);

  const cancelTargetKey =
    cancelTarget === null
      ? ''
      : `${cancelTarget.documentTypeCode}:${cancelTarget.resource}:${String(cancelTarget.documentId)}`;

  const sentCancelTargetKeyRef = useRef<string | null>(null);

  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);
  const [cancelDialog, setCancelDialog] = useState<CancelDialogState | null>(null);

  const cancelWrite = useRequestDocumentCancel({
    target: cancelTarget,
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.cancelRequest.submitted });

      setCancelDialog(null);
      setCancelReason('');
      setCancelReasonError(null);
    },
  });

  const sentExecuteTargetKeyRef = useRef<string | null>(null);

  const [executeDialogDocumentNo, setExecuteDialogDocumentNo] = useState<string | null>(null);
  const [executionState, setExecutionState] = useState<CancelExecutionState | null>(null);

  const executeWrite = useExecuteDocumentCancel({
    target: cancelTarget,
    onSuccess: (view) => {
      toast.show({ variant: 'success', description: t.executeCancel.executed });

      setExecutionState({ targetKey: sentExecuteTargetKeyRef.current ?? '', view });
      setExecuteDialogDocumentNo(null);
    },
  });

  const sentWithdrawTargetKeyRef = useRef<string | null>(null);

  const [withdrawDialogDocumentNo, setWithdrawDialogDocumentNo] = useState<string | null>(null);

  const withdrawWrite = useWithdrawDocumentCancel({
    target: cancelTarget,
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.withdrawCancel.withdrawn });

      setWithdrawDialogDocumentNo(null);
    },
  });

  const isCancelLocked = cancelWrite.isSaving || executeWrite.isSaving || withdrawWrite.isSaving;

  const isCancelResultMine = sentCancelTargetKeyRef.current === cancelTargetKey;

  const isExecuteResultMine = sentExecuteTargetKeyRef.current === cancelTargetKey;

  const isExecuteSavingMine = executeWrite.isSaving && isExecuteResultMine;

  const executionResult =
    executionState !== null && executionState.targetKey === cancelTargetKey
      ? executionState.view
      : null;

  const isCancelSavingMine = cancelWrite.isSaving && isCancelResultMine;

  const isWithdrawResultMine = sentWithdrawTargetKeyRef.current === cancelTargetKey;

  const isWithdrawSavingMine = withdrawWrite.isSaving && isWithdrawResultMine;

  const cancelReasonFieldError =
    cancelReasonError ??
    (isCancelResultMine && readCancelReason(cancelReason).kind === 'ready'
      ? cancelWrite.fieldErrors[CANCEL_REASON_FIELD]
      : undefined);

  const listContextKey = toSearchParams(filters, page).toString();
  const [missingContextKey, setMissingContextKey] = useState<string | null>(null);

  const isDetailNotFound = detail.isError && isDocumentProgressNotFound(detail.error);

  useEffect(() => {
    if (!isDetailNotFound) return;

    setMissingContextKey(listContextKey);
    setSearchParams((prev) => withoutSelection(prev), { replace: true });
  }, [isDetailNotFound, listContextKey, setSearchParams]);

  const isDetailMissing =
    readSelectedDocumentId(searchParams) === null &&
    missingContextKey !== null &&
    missingContextKey === listContextKey;

  const applySearchParams = (next: URLSearchParams): void => {
    if (isCancelLocked) return;

    setMissingContextKey(null);
    setSearchParams(next);
  };

  const applyQuery = (nextFilters: ProgressFilters, nextPage = 1): void => {
    applySearchParams(toSearchParams(nextFilters, nextPage));
  };

  const selectDocument = (documentId: number): void => {
    if (documentId === selection?.documentId) {
      applySearchParams(withoutSelection(toSearchParams(filters, page)));
      return;
    }

    applySearchParams(withSelection(toSearchParams(filters, page), documentId));
  };

  const openScreen = (path: string): void => {
    void navigate(path);
  };

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const resetCancelEditing = (): void => {
    resetIfIdle(cancelWrite);
    resetIfIdle(executeWrite);
    resetIfIdle(withdrawWrite);
    setCancelDialog(null);
    setCancelReason('');
    setCancelReasonError(null);
    setExecuteDialogDocumentNo(null);
    setWithdrawDialogDocumentNo(null);
    setExecutionState(null);
  };

  const resetCancelEditingRef = useRef(resetCancelEditing);
  resetCancelEditingRef.current = resetCancelEditing;

  useEffect(() => {
    resetCancelEditingRef.current();
  }, [cancelTargetKey]);

  useEffect(() => {
    const error = cancelWrite.error;

    if (error === null || !isSuccessorBlocked(error)) return;

    void queryClient.invalidateQueries({ queryKey: documentProgressKeys.all });
  }, [cancelWrite.error, queryClient]);

  useEffect(() => {
    const error = executeWrite.error;

    if (error === null || !isSuccessorBlocked(error)) return;

    void queryClient.invalidateQueries({ queryKey: documentProgressKeys.all });
  }, [executeWrite.error, queryClient]);

  const openCancelDialog = (documentNo: string, documentTypeCode: string): void => {
    if (isCancelLocked) return;

    const body = toCancelRequest(cancelReason);

    if (body === null) {
      setCancelReasonError(t.cancelRequest.reasonRequired);

      return;
    }

    setCancelReasonError(null);
    const typeName = documentTypeName(documentTypeCode);

    setCancelDialog({
      documentNo,
      documentTypeName: typeName === documentTypeCode ? null : typeName,
      body,
    });
  };

  const closeCancelDialog = (): void => {
    resetIfIdle(cancelWrite);
    setCancelDialog(null);
  };

  const submitCancelRequest = (body: ApprovalRequestCreate): void => {
    sentCancelTargetKeyRef.current = cancelTargetKey;
    cancelWrite.write(body);
  };

  const openExecuteDialog = (documentNo: string): void => {
    if (isCancelLocked) return;

    setExecutionState(null);
    setExecuteDialogDocumentNo(documentNo);
  };

  const closeExecuteDialog = (): void => {
    resetIfIdle(executeWrite);
    setExecuteDialogDocumentNo(null);
  };

  const submitExecuteCancel = (): void => {
    sentExecuteTargetKeyRef.current = cancelTargetKey;
    executeWrite.write();
  };

  const openWithdrawDialog = (documentNo: string): void => {
    if (isCancelLocked) return;

    resetIfIdle(withdrawWrite);
    setWithdrawDialogDocumentNo(documentNo);
  };

  const closeWithdrawDialog = (): void => {
    resetIfIdle(withdrawWrite);
    setWithdrawDialogDocumentNo(null);
  };

  const submitWithdrawCancel = (): void => {
    sentWithdrawTargetKeyRef.current = cancelTargetKey;
    withdrawWrite.write();
  };

  const withdrawFailureSlot = (): ReactNode => {
    const error = isWithdrawResultMine ? withdrawWrite.error : null;

    if (error === null) return null;

    return (
      <SaveErrorBanner
        error={error}
        onReload={() => {
          void cancelLockQuery.refetch();
        }}
      />
    );
  };

  const cancelFailureSlot = (): ReactNode => {
    const error = isCancelResultMine ? cancelWrite.error : null;

    if (error === null) return null;

    if (isSuccessorBlocked(error)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.cancelRequest.successorBlocked}</AlertBanner>
        </div>
      );
    }

    return (
      <SaveErrorBanner
        error={error}
        onReload={() => {
          void cancelLockQuery.refetch();
        }}
      />
    );
  };

  const executeFailureSlot = (): ReactNode => {
    const error = isExecuteResultMine ? executeWrite.error : null;

    if (error === null) return null;

    if (isSuccessorBlocked(error)) {
      return <BlockedExecutionPane successors={detail.data?.successors ?? []} />;
    }

    return (
      <SaveErrorBanner
        error={error}
        onReload={() => {
          void cancelLockQuery.refetch();
        }}
      />
    );
  };

  const cancelLock = ((): CancelLock => {
    if (cancelLockQuery.isError) return { kind: 'failed', error: cancelLockQuery.error };

    return cancelLockQuery.data === undefined ? { kind: 'preparing' } : { kind: 'ready' };
  })();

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

  const detailSlot = (): ReactNode => {
    if (listQuery === null) return null;

    if (isDetailNotFound || isDetailMissing) {
      return <EmptyState size="sm" live title={t.empty.detailNotFoundTitle} />;
    }

    if (selection === null) {
      return <EmptyState size="sm" title={t.empty.noSelectionTitle} />;
    }

    if (detail.isError) {
      return <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />;
    }

    if (detail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    const { progress } = detail.data;

    const isApproved = approvalState.kind === 'ready' && approvalState.view.isApproved;

    return (
      <DetailPane
        detail={detail.data}
        routes={SCREEN_ROUTES}
        onOpen={openScreen}
        statusName={statusName}
        subTypeName={subTypeName}
        supplierReturn={cancelLockQuery.data?.supplierReturn}
      >
        <CancelPane
          hasCancelResource={cancelResource !== null}
          isReplaced={(cancelLockQuery.data?.supplierReturn?.replacedQty ?? 0) > 0}
          availability={readCancelAvailability(progress)}
          lock={cancelLock}
          reason={cancelReason}
          reasonError={cancelReasonFieldError}
          isSaving={isCancelSavingMine}
          isLocked={isCancelLocked}
          banner={cancelDialog === null ? cancelFailureSlot() : null}
          withdraw={
            isCancelRequested(progress.statusCode)
              ? {
                  isSaving: isWithdrawSavingMine,
                  banner: withdrawDialogDocumentNo === null ? withdrawFailureSlot() : null,
                  onOpenConfirm: () => {
                    openWithdrawDialog(progress.documentNo);
                  },
                }
              : null
          }
          onChangeReason={(value) => {
            setCancelReason(value);
            setCancelReasonError(null);
          }}
          onOpenConfirm={() => {
            openCancelDialog(progress.documentNo, progress.documentTypeCode);
          }}
          onRetryLock={() => {
            void cancelLockQuery.refetch();
          }}
        />

        {cancelResource !== null && (
          <>
            {submission.kind !== 'notSubmitted' && (
              <ApprovalProgressPane
                state={approvalState}
                onRetry={() => {
                  void approvalRequest.refetch();
                }}
              />
            )}

            <ExecuteCancelPane
              hasCancelRequest={hasCancelRequest(submission)}
              isApproved={isApproved}
              lock={cancelLock}
              isSaving={isExecuteSavingMine}
              isLocked={isCancelLocked}
              banner={executeDialogDocumentNo === null ? executeFailureSlot() : null}
              result={executionResult}
              statusName={statusName}
              onOpenConfirm={() => {
                openExecuteDialog(progress.documentNo);
              }}
            />
          </>
        )}
      </DetailPane>
    );
  };

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:document-progress"
        filter={{
          label: t.panes.filters,
          content: (
            <>
              {list.isError && (
                <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
              )}
              <ProgressFilterBar
                appliedFilters={filters}
                documentTypeOptions={documentTypeOptions}
                warehouseOptions={warehouseOptions}
                statusOptions={statusOptions}
                onSearch={(nextFilters) => {
                  applyQuery(nextFilters);
                }}
                onRemoveFilter={(key) => {
                  applyQuery({ ...filters, [key]: DEFAULT_PROGRESS_FILTERS[key] });
                }}
                onReset={() => {
                  applyQuery(DEFAULT_PROGRESS_FILTERS);
                }}
              />
            </>
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          className: 'po-board-pane',
          count: list.data?.page.total,
          actions: (
            <span title={lineQuery === null ? t.excel.chooseFirst : undefined}>
              <ExportButton
                disabled={exportWarehouse === undefined || lineQuery === null || rows.length === 0}
                onExport={exportLines}
                describeError={(error) =>
                  error instanceof TooManyLinesError
                    ? t.excel.tooMany(LINE_LIMIT.toLocaleString('en-US'))
                    : null
                }
              />
            </span>
          ),
          content: list.isError ? null : (
            <>
              <ProgressTable
                rows={rows}
                isLoading={listQuery !== null && list.isPending}
                isTypeListPending={isDocumentTypeListPending(documentTypes)}
                hasDocumentType={listQuery !== null}
                isBeyondLast={pageView.isBeyondLast}
                onFirstPage={() => {
                  applyQuery(filters);
                }}
                selectedDocumentId={selection?.documentId ?? null}
                isLocked={isCancelLocked}
                onSelect={selectDocument}
                statusName={statusName}
                subTypeName={subTypeName}
              />
              {listQuery !== null && !list.isPending && (
                <PageNav
                  view={pageView}
                  onChange={(nextPage) => {
                    applyQuery(filters, nextPage);
                  }}
                  sizes={PAGE_SIZES}
                  onChangeSize={changePageSize}
                />
              )}
            </>
          ),
        }}
        detail={{ label: t.panes.detail, content: detailSlot() }}
      />

      {cancelDialog !== null && (
        <RequestCancelDialog
          documentNo={cancelDialog.documentNo}
          documentTypeName={cancelDialog.documentTypeName}
          isSaving={isCancelSavingMine}
          banner={cancelFailureSlot()}
          onClose={closeCancelDialog}
          onConfirm={() => {
            submitCancelRequest(cancelDialog.body);
          }}
        />
      )}

      {withdrawDialogDocumentNo !== null && (
        <WithdrawCancelDialog
          documentNo={withdrawDialogDocumentNo}
          isSaving={isWithdrawSavingMine}
          banner={withdrawFailureSlot()}
          onClose={closeWithdrawDialog}
          onConfirm={submitWithdrawCancel}
        />
      )}

      {executeDialogDocumentNo !== null && (
        <ExecuteCancelDialog
          documentNo={executeDialogDocumentNo}
          isSaving={isExecuteSavingMine}
          banner={executeFailureSlot()}
          onClose={closeExecuteDialog}
          onConfirm={submitExecuteCancel}
        />
      )}
    </>
  );
};
