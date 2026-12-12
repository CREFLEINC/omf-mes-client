import { Button, Dialog, EmptyState, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { useMasterWrite } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import { ErpSendState } from '../erp-outbound/send-chips';
import { ERP_LINK_ORIENTATION_KEY } from './erp-link-layout';
import { toBatchResultView, type BatchResultView, type RequestedMessage } from './batch-result';
import { BatchRetryDialog } from './batch-retry-dialog';
import {
  PLACEHOLDER_DIRECTION_CODES,
  PLACEHOLDER_INTERFACE_CODES,
  PLACEHOLDER_STATUS_CODES,
  toCodeOptions,
} from './filter-options';
import {
  EMPTY_FILTERS,
  hasAnyFilter,
  readFilters,
  readPage,
  readSize,
  toFilterQuery,
  toSearchParams,
  type MessageFilters,
} from './filters';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { MessageDetailPane } from './message-detail-pane';
import { MessageFilterBar } from './message-filter-bar';
import { MessageTable } from './message-table';
import { toPageView } from './pagination';
import { defaultPeriod, toPeriodQuery, validatePeriod, type PeriodInput } from './period';
import { documentNoOf, messageTitleOf } from './message-labels';
import { messageKeys, useFilterOptions, useMessageDetail, useMessageList } from './queries';
import { retryMessage, retryMessagesBatch } from './requests';
import { RetryErrorBanner } from './retry-error-banner';
import type { BatchResult, IntegrationMessageRow } from './types';

const t = messages.integrationSync;

interface RetryConfirmDialogProps {
  target: IntegrationMessageRow | null;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
}

const RetryConfirmDialog = ({
  target,
  onClose,
  onConfirm,
  isSaving,
  banner,
}: RetryConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-refresh"
    open={target !== null}
    onClose={onClose}
    showCloseButton={false}
    title={t.retry.confirmTitle}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} onClick={onConfirm}>
          {t.actions.retry}
        </Button>
      </>
    }
  >
    {banner}
    {target !== null && (
      <p className="integration-sync-confirm-target">
        <strong>{t.retry.targetLabel}</strong>
        <span className="integration-sync-confirm-chip">{documentNoOf(target)}</span>
      </p>
    )}
    <p>{t.retry.confirmDescription}</p>
  </Dialog>
);

export const IntegrationSyncScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client } = useApiClient();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const period: PeriodInput = {
    from: searchParams.get('from') ?? '',
    to: searchParams.get('to') ?? '',
  };
  const hasPeriodParams = searchParams.has('from') || searchParams.has('to');
  const filters = readFilters(searchParams);
  const page = readPage(searchParams);
  const size = readSize(searchParams);
  const selectedId = Number(searchParams.get('sel') ?? '') || null;

  useEffect(() => {
    if (hasPeriodParams) return;

    const seeded = defaultPeriod(new Date());
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('from', seeded.from);
        next.set('to', seeded.to);

        return next;
      },
      { replace: true },
    );
  }, [hasPeriodParams, setSearchParams]);

  const offsetMinutes = -new Date().getTimezoneOffset();
  const now = new Date();

  const periodReason = validatePeriod(period);
  const periodQuery = periodReason === null ? toPeriodQuery(period, offsetMinutes) : null;
  const listQuery =
    periodQuery === null
      ? null
      : {
          ...periodQuery,
          ...toFilterQuery(filters),
          ...(page > 1 ? { page } : {}),
          ...(size === null ? {} : { size }),
        };

  const list = useMessageList(listQuery);
  const rows = list.data?.items ?? [];
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const needsOptionQuery = hasAnyFilter(filters) || page > 1;
  const options = useFilterOptions(needsOptionQuery ? periodQuery : null);
  const optionRows = needsOptionQuery ? options.rows : rows;

  const applyQuery = (
    nextPeriod: PeriodInput,
    nextFilters: MessageFilters,
    nextPage = 1,
    nextSize = size,
  ) => {
    setSelectedIds([]);
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextPage, nextSize));
  };

  const detail = useMessageDetail(selectedId);

  const openDetail = (id: number) => {
    const key = String(id);
    setSelectedIds((prev) => (prev.includes(key) ? prev : [...prev, key]));
    const next = toSearchParams(period, filters, page, size);
    next.set('sel', String(id));
    setSearchParams(next);
  };

  const closeDetail = () => {
    const opened = searchParams.get('sel');
    if (opened !== null) setSelectedIds((prev) => prev.filter((id) => id !== opened));
    setSearchParams(toSearchParams(period, filters, page, size));
  };

  if (list.data !== undefined && selectedIds.length > 0) {
    const visibleIds = new Set(rows.map((row) => String(row.integrationMessageId)));
    const remaining = selectedIds.filter((id) => visibleIds.has(id));

    if (remaining.length !== selectedIds.length) setSelectedIds(remaining);
  }

  const [retryTarget, setRetryTarget] = useState<IntegrationMessageRow | null>(null);

  const retryWrite = useMasterWrite<number, IntegrationMessageRow>({
    request: (id, headers) => retryMessage(client, id, headers),
    etagPath: null,
    invalidateKeys: [messageKeys.all],
    knownFields: [],
    onSuccess: () => {
      setRetryTarget(null);
      toast.show({ variant: 'success', description: t.retry.requested });
    },
  });

  const reloadList = () => {
    retryWrite.reset();
    setSelectedIds([]);
    void list.refetch();
  };

  const [isBatchOpen, setIsBatchOpen] = useState(false);
  const [batchResult, setBatchResult] = useState<BatchResultView | null>(null);
  const [requested, setRequested] = useState<RequestedMessage[]>([]);

  const batchWrite = useMasterWrite<RequestedMessage[], BatchResult>({
    request: (targets, headers) =>
      retryMessagesBatch(
        client,
        targets.map((target) => target.id),
        headers,
      ),
    etagPath: null,
    invalidateKeys: [messageKeys.all],
    knownFields: [],
    onSuccess: (result) => {
      const view = toBatchResultView(result, requested);

      if (view.isAllSucceeded) {
        setIsBatchOpen(false);
        toast.show({ variant: 'success', description: view.summary ?? t.retry.requested });
        return;
      }

      setBatchResult(view);
    },
  });

  const openBatch = () => {
    batchWrite.reset();
    setBatchResult(null);
    setRequested(
      rows
        .filter((row) => selectedIds.includes(String(row.integrationMessageId)))
        .map((row) => ({ id: row.integrationMessageId, label: messageTitleOf(row) })),
    );
    setIsBatchOpen(true);
  };

  const cancelBatch = () => {
    batchWrite.reset();
    setIsBatchOpen(false);
  };

  const closeBatchResult = () => {
    batchWrite.reset();
    setIsBatchOpen(false);
    setBatchResult(null);
  };

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:integration-sync"
        orientationKey={ERP_LINK_ORIENTATION_KEY}
        initialRatio={0.65}
        toolbar={
          <ErpSendState />
        }
        filter={{
          label: t.panes.filter,
          content: (
            <MessageFilterBar
              appliedPeriod={period}
              appliedFilters={filters}
              statusOptions={toCodeOptions(
                PLACEHOLDER_STATUS_CODES,
                optionRows,
                (row) => row.statusCode,
                filters.status,
              )}
              interfaceOptions={toCodeOptions(
                PLACEHOLDER_INTERFACE_CODES,
                optionRows,
                (row) => row.interfaceCode,
                filters.iface,
              )}
              directionOptions={toCodeOptions(
                PLACEHOLDER_DIRECTION_CODES,
                optionRows,
                (row) => row.directionCode,
                filters.direction,
              )}
              onSearch={(nextPeriod, nextFilters) => {
                applyQuery(nextPeriod, nextFilters);
              }}
              onRemoveFilter={(key) => {
                applyQuery(period, { ...filters, [key]: '' });
              }}
              onReset={() => {
                applyQuery(defaultPeriod(new Date()), EMPTY_FILTERS);
              }}
            />
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          className: 'integration-sync-list',
          actions: list.isError ? undefined : (
            <>
              <span className="list-detail-list-selection">
                {t.batch.selectionCount(selectedIds.length)}
              </span>
              <Button
                variant="outlined"
                size="sm"
                disabled={selectedIds.length === 0}
                onClick={openBatch}
              >
                {t.actions.batchRetry}
              </Button>
            </>
          ),
          content: list.isError ? (
            <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
          ) : (
            <>
              <div className="erp-link-list-body">
                <MessageTable
                  rows={rows}
                  isLoading={listQuery !== null && list.isPending}
                  hasPeriod={listQuery !== null}
                  isBeyondLast={pageView.isBeyondLast}
                  onFirstPage={() => {
                    applyQuery(period, filters);
                  }}
                  onOpenDetail={openDetail}
                  onCloseDetail={closeDetail}
                  openedId={selectedId}
                  onRetry={(row) => {
                    retryWrite.reset();
                    setRetryTarget(row);
                  }}
                  retryingId={
                    retryWrite.isSaving ? (retryTarget?.integrationMessageId ?? null) : null
                  }
                  selectedIds={selectedIds}
                  onSelectionChange={setSelectedIds}
                  now={now}
                />
              </div>
              {listQuery !== null && list.data !== undefined && (
                <PageNav
                  meta={list.data.page}
                  buttonSize="md"
                  onChangePage={(nextPage) => {
                    applyQuery(period, filters, nextPage);
                  }}
                  onChangeSize={(nextSize) => {
                    applyQuery(period, filters, 1, nextSize);
                  }}
                />
              )}
            </>
          ),
        }}
        detail={{
          label: t.panes.detail,
          content:
            selectedId === null ? (
              <EmptyState
                size="sm"
                className="users-roles-pick-empty"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="swap_horiz" size={20} />
                  </span>
                }
                title={t.detail.pick}
                description={t.detail.pickDescription}
              />
            ) : (
              <MessageDetailPane
                view={detail.data}
                isLoading={detail.isPending}
                loadError={
                  detail.isError ? (
                    <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
                  ) : null
                }
                now={now}
              />
            ),
        }}
      />

      <RetryConfirmDialog
        target={retryTarget}
        onClose={() => {
          retryWrite.reset();
          setRetryTarget(null);
        }}
        onConfirm={() => {
          if (retryTarget !== null) retryWrite.write(retryTarget.integrationMessageId);
        }}
        isSaving={retryWrite.isSaving}
        banner={
          <RetryErrorBanner
            error={retryWrite.error}
            onReload={reloadList}
            lockedAt={retryTarget?.lockedAt}
          />
        }
      />

      <BatchRetryDialog
        open={isBatchOpen}
        onClose={batchResult === null ? cancelBatch : closeBatchResult}
        onConfirm={() => {
          batchWrite.write(requested);
        }}
        selectedCount={requested.length}
        isSaving={batchWrite.isSaving}
        result={batchResult}
        banner={<RetryErrorBanner error={batchWrite.error} />}
      />
    </>
  );
};
