import {
  Badge,
  Button,
  EmptyState,
  Icon,
  SkeletonText,
  Tabs,
  useToast,
  type TabItem,
} from '@crefle/web-ui';
import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import type { PageSize } from '../../patterns/page-nav';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { ApproveDialog } from './approve-dialog';
import { PLACEHOLDER_APPROVAL_TYPE_CODES, toApprovalTypeOptions } from './code-options';
import {
  DECISION_COMMENT_FIELD,
  DECISION_KNOWN_FIELDS,
  toApproveBody,
  toRejectBody,
  type DecisionKind,
} from './decision-draft';
import { DecisionPane } from './decision-pane';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  readSize,
  readSelectedRequestId,
  readTabParam,
  toRequestListQuery,
  toSearchParams,
  toSelectionSearchParams,
  withoutSelection,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { toPageView } from './pagination';
import { REJECTION_DECISION_CODES, toRequestProgressView } from './progress';
import { ProgressPane } from './progress-pane';
import {
  inboxKeys,
  requestDetailPath,
  useRequestDetail,
  useRequestList,
  usePendingCount,
} from './queries';
import { RejectDialog } from './reject-dialog';
import { RequestDetailPane } from './request-detail-pane';
import { RequestFilterBar } from './request-filter-bar';
import { RequestListPane } from './request-list-pane';
import { SCREEN_ROUTES } from './screen-routes';
import { canSeeAllRequests, readTab, tabLabel, visibleTabs, type InboxTab } from './tabs';
import { describeTargetName, judgeTargetOpen } from './target';
import { TargetPane } from './target-pane';
import {
  toRequestDetailView,
  toRequestRow,
  type ApprovalDecision,
  type ApprovalRejection,
  type ApprovalRequest,
  type ApprovalRequestDetail,
  type InboxFilters,
} from './types';
import './layout.css';

const t = messages.approvalInbox;

const EMPTY_ITEMS: ApprovalRequest[] = [];

export const ApprovalInboxScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const filters = useMemo<InboxFilters>(() => readFilters(searchParams), [searchParams]);

  const tab = readTab(readTabParam(searchParams), canSeeAllRequests);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const selectedRequestId = readSelectedRequestId(searchParams);

  const listQuery = toRequestListQuery(filters, tab, page, size);
  const list = useRequestList(listQuery);

  const items = list.data?.items ?? EMPTY_ITEMS;
  const rows = useMemo(() => items.map(toRequestRow), [items]);
  const pageMeta = list.data?.page ?? { page, size: 0, total: 0 };
  const pageView = toPageView(pageMeta);

  const pendingCount = usePendingCount();
  const pendingTotal = pendingCount.data?.page.total;
  const requestedPendingCount = useRequestList({
    requestedByMe: true,
    statusCode: 'PENDING',
    size: 1,
  });
  const requestedPendingTotal = requestedPendingCount.data?.page.total;

  const detail = useRequestDetail(selectedRequestId);
  const detailError = detail.isError ? toApiError(detail.error) : null;
  const isRequestNotFound =
    detailError !== null && detailError.kind === 'http' && detailError.status === 404;
  const isRequestForbidden = detailError !== null && isForbidden(detailError);

  const listContextKey = toSearchParams(filters, tab, page, size).toString();
  const [missingContextKey, setMissingContextKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isRequestNotFound) return;

    setMissingContextKey(listContextKey);
    setSearchParams((prev) => withoutSelection(prev), { replace: true });
  }, [isRequestNotFound, listContextKey, setSearchParams]);

  const isRequestMissing =
    selectedRequestId === null &&
    missingContextKey !== null &&
    missingContextKey === listContextKey;

  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  const decisionTargetKey: string | null =
    selectedRequestId === null ? null : String(selectedRequestId);

  const [comment, setComment] = useState('');
  const [localCommentError, setLocalCommentError] = useState<string | null>(null);
  const [dialogKind, setDialogKind] = useState<DecisionKind | null>(null);
  const [sentKind, setSentKind] = useState<DecisionKind | null>(null);
  const [writeTargetKey, setWriteTargetKey] = useState<string | null>(null);

  const finishDecision = (
    kind: DecisionKind,
    saved: ApprovalRequestDetail,
    sentRequestId: number,
  ): void => {
    toast.show({
      variant: 'success',
      description: kind === 'approve' ? t.toast.approved : t.toast.rejected,
    });
    setDialogKind(null);
    setComment('');
    setLocalCommentError(null);
    queryClient.setQueryData(inboxKeys.detail(sentRequestId), saved);
  };

  const approveWrite = useMasterWrite<ApprovalDecision, ApprovalRequestDetail>({
    request: (body, headers) =>
      client.POST('/app/approval-requests/{approvalRequestId}:approve', {
        params: {
          path: { approvalRequestId: selectedRequestId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      }),
    etagPath: selectedRequestId === null ? null : requestDetailPath(selectedRequestId),
    invalidateKeys: [inboxKeys.all],
    knownFields: DECISION_KNOWN_FIELDS,
    onSuccess: (saved) => {
      finishDecision('approve', saved, selectedRequestId ?? 0);
    },
  });

  const rejectWrite = useMasterWrite<ApprovalRejection, ApprovalRequestDetail>({
    request: (body, headers) =>
      client.POST('/app/approval-requests/{approvalRequestId}:reject', {
        params: {
          path: { approvalRequestId: selectedRequestId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      }),
    etagPath: selectedRequestId === null ? null : requestDetailPath(selectedRequestId),
    invalidateKeys: [inboxKeys.all],
    knownFields: DECISION_KNOWN_FIELDS,
    onSuccess: (saved) => {
      finishDecision('reject', saved, selectedRequestId ?? 0);
    },
  });

  const isLocked = approveWrite.isSaving || rejectWrite.isSaving;

  const activeWrite = sentKind === 'reject' ? rejectWrite : approveWrite;
  const isWriteResultMine = writeTargetKey === decisionTargetKey;
  const decisionError = isWriteResultMine ? activeWrite.error : null;
  const serverCommentError = isWriteResultMine
    ? activeWrite.fieldErrors[DECISION_COMMENT_FIELD]
    : undefined;

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const resetDecision = (): void => {
    resetIfIdle(approveWrite);
    resetIfIdle(rejectWrite);
    setComment('');
    setLocalCommentError(null);
    setDialogKind(null);
  };

  const resetDecisionRef = useRef(resetDecision);
  resetDecisionRef.current = resetDecision;

  useEffect(() => {
    resetDecisionRef.current();
  }, [decisionTargetKey]);

  useEffect(() => {
    if (decisionError === null && serverCommentError === undefined) return;

    setDialogKind(null);
  }, [decisionError, serverCommentError]);

  useEffect(() => {
    if (!detail.isError) return;

    setDialogKind(null);
  }, [detail.isError]);

  const applySearchParams = (next: URLSearchParams): void => {
    setMissingContextKey(null);
    setSearchParams(next);
  };

  const applyUserNavigation = (next: URLSearchParams): void => {
    if (isLocked) return;

    applySearchParams(next);
  };

  const apply = (
    nextFilters: InboxFilters,
    nextTab: InboxTab,
    nextPage = 1,
    nextSize: PageSize | null = size,
  ): void => {
    applyUserNavigation(toSearchParams(nextFilters, nextTab, nextPage, nextSize));
  };

  const changeTab = (nextValue: string): void => {
    const nextTab = readTab(nextValue, canSeeAllRequests);

    if (nextTab === tab) return;

    apply(filters, nextTab);
  };

  const toggleSelect = (approvalRequestId: number): void => {
    applyUserNavigation(
      toSelectionSearchParams(
        filters,
        tab,
        page,
        approvalRequestId === selectedRequestId ? null : approvalRequestId,
        size,
      ),
    );
  };

  const pendingBadge: ReactNode =
    pendingTotal === undefined ? undefined : (
      <Badge count={pendingTotal} aria-label={t.tabs.pendingBadge(pendingTotal)} />
    );
  const requestedBadge: ReactNode =
    requestedPendingTotal === undefined ? undefined : (
      <Badge
        count={requestedPendingTotal}
        aria-label={t.tabs.pendingBadge(requestedPendingTotal)}
      />
    );

  const handleReload = (): void => {
    void list.refetch();
    void pendingCount.refetch();
    void requestedPendingCount.refetch();

    if (selectedRequestId !== null) void detail.refetch();
  };

  const reloadDetail = (): void => {
    void detail.refetch();
  };

  const changeComment = (value: string): void => {
    setComment(value);
    setLocalCommentError(null);
    activeWrite.clearFieldError(DECISION_COMMENT_FIELD);
  };

  const closeDecisionDialog = (): void => {
    setDialogKind(null);
  };

  const confirmDecision = (kind: DecisionKind): void => {
    if (isLocked) return;

    const data = detail.data;

    if (
      data === undefined ||
      detail.isError ||
      selectedRequestId === null ||
      !data.request.isMyTurn
    ) {
      setDialogKind(null);

      return;
    }

    if (kind === 'reject') {
      const body = toRejectBody(comment);

      if (body === null) {
        setLocalCommentError(t.decision.commentRequired);
        setDialogKind(null);

        return;
      }

      setSentKind('reject');
      setWriteTargetKey(decisionTargetKey);
      setLocalCommentError(null);
      rejectWrite.write(body);

      return;
    }

    setSentKind('approve');
    setWriteTargetKey(decisionTargetKey);
    setLocalCommentError(null);
    approveWrite.write(toApproveBody(comment));
  };

  const isApproveRejectedByContent =
    sentKind === 'approve' &&
    decisionError !== null &&
    (decisionError.kind === 'stateLocked' || decisionError.kind === 'validation') &&
    !isForbidden(decisionError);

  const decisionBanner: ReactNode =
    decisionError === null ? null : (
      <>
        <SaveErrorBanner error={decisionError} onReload={reloadDetail} />
        {decisionError.kind === 'network' && (
          <p className="field-note">{t.decision.deliveryUnknown}</p>
        )}
        {isApproveRejectedByContent && (
          <p className="field-note">{t.decision.approveRejectedHint}</p>
        )}
      </>
    );

  const listPane: ReactNode = (
    <RequestListPane
      rows={rows}
      isLoading={list.isPending}
      pageView={pageView}
      pageMeta={pageMeta}
      onChangePage={(nextPage) => {
        apply(filters, tab, nextPage);
      }}
      onChangeSize={(nextSize) => {
        apply(filters, tab, 1, nextSize);
      }}
      selectedRequestId={selectedRequestId}
      onSelect={toggleSelect}
      loadError={
        list.isError ? (
          <LoadErrorBanner
            error={list.error}
            onRetry={() => {
              void list.refetch();
            }}
          />
        ) : null
      }
    />
  );

  const tabItems: TabItem[] = visibleTabs(canSeeAllRequests).map((value) => ({
    value,
    label: tabLabel(value),
    badge: value === 'pending' ? pendingBadge : value === 'requested' ? requestedBadge : undefined,
    content: value === tab ? listPane : null,
  }));

  const detailSlot = (): ReactNode => {
    if (isRequestNotFound || isRequestMissing) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.notFoundTitle}
          description={t.empty.notFoundDescription}
        />
      );
    }

    if (selectedRequestId === null) {
      return (
        <EmptyState
          size="sm"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="layers" size={20} />
            </span>
          }
          title={t.empty.noSelectionTitle}
          description={t.empty.noSelectionDescription}
        />
      );
    }

    if (isRequestForbidden) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.forbiddenTitle}
          description={t.empty.forbiddenDescription}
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

    if (detail.data === undefined) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={5} />
        </div>
      );
    }

    const { request } = detail.data;

    return (
      <>
        <RequestDetailPane
          view={toRequestDetailView(request)}
          target={
            <TargetPane
              name={describeTargetName(request.target)}
              openState={judgeTargetOpen(request.target, request.approvalRequestId, SCREEN_ROUTES)}
              onOpen={(path) => {
                void navigate(path);
              }}
            />
          }
        />
        <ProgressPane
          view={toRequestProgressView(detail.data, REJECTION_DECISION_CODES)}
          isMyTurn={request.isMyTurn}
        />
        {request.isMyTurn ? (
          <DecisionPane
            isMyTurn={request.isMyTurn}
            comment={comment}
            onChangeComment={changeComment}
            commentError={localCommentError ?? serverCommentError}
            isLocked={isLocked}
            onApprove={() => {
              setDialogKind('approve');
            }}
            onReject={() => {
              setDialogKind('reject');
            }}
            banner={decisionBanner}
          />
        ) : (
          decisionBanner
        )}
      </>
    );
  };

  const decisionDialog = (): ReactNode => {
    if (dialogKind === null || detail.isError || detail.data === undefined) return null;

    const { approvalRequestNo } = detail.data.request;

    if (dialogKind === 'approve') {
      return (
        <ApproveDialog
          approvalRequestNo={approvalRequestNo}
          comment={toApproveBody(comment).comment}
          isSaving={isLocked}
          onClose={closeDecisionDialog}
          onConfirm={() => {
            confirmDecision('approve');
          }}
        />
      );
    }

    return (
      <RejectDialog
        approvalRequestNo={approvalRequestNo}
        comment={toRejectBody(comment)?.comment ?? ''}
        isSaving={isLocked}
        onClose={closeDecisionDialog}
        onConfirm={() => {
          confirmDecision('reject');
        }}
      />
    );
  };

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:approval-inbox"
        initialRatio={0.45}
        filter={{
          label: messages.common.paneList.filter,
          content: (
            <RequestFilterBar
              appliedFilters={filters}
              approvalTypeOptions={toApprovalTypeOptions(PLACEHOLDER_APPROVAL_TYPE_CODES)}
              onSearch={(nextFilters) => {
                if (
                  toSearchParams(nextFilters, tab, page, size).toString() ===
                  toSearchParams(filters, tab, page, size).toString()
                ) {
                  if (!isLocked) handleReload();
                  return;
                }
                apply(nextFilters, tab);
              }}
              onReset={() => {
                apply({ ...EMPTY_FILTERS, statusCode: filters.statusCode }, tab);
              }}
            />
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          className: 'approval-inbox-pane',
          content: (
            <Tabs aria-label={t.tabs.label} items={tabItems} value={tab} onChange={changeTab} />
          ),
        }}
        detail={{
          label: t.panes.detail,
          className: 'approval-inbox-pane',
          content: detailSlot(),
        }}
      />

      {decisionDialog()}
    </>
  );
};
