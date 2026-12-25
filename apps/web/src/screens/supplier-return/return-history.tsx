import { Button, EmptyState, IconButton, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { LIST_PAGE_SIZES } from './filters';
import { HistoryFilterBar } from './history-filter-bar';
import {
  readHistoryFilters,
  readHistoryPage,
  readHistoryPageSize,
  readSelectedIssueId,
  toHistoryQuery,
  withHistoryQuery,
  withSelectedIssue,
} from './history-filters';
import { HistoryTable } from './history-table';
import { LoadErrorBanner } from './load-error-banner';
import { describeReference, toReference, type LookupResult } from './lookups';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { isReceiptNotFound, useReturnIssueDetail, useReturnIssues } from './queries';
import { ReturnIssueDetail } from './return-issue-detail';
import type { SelectOption } from './types';

const t = messages.supplierReturn.history;

export interface ReturnHistoryProps {
  viewSwitch: ReactNode;
  warehouses: LookupResult;
  warehouseOptions: SelectOption[];
  supplierOptions: SelectOption[];
  statusOptions: SelectOption[];
  statusName: (code: string) => string;
  reasonName: (code: string) => string;
}

export const ReturnHistory = ({
  viewSwitch,
  warehouses,
  warehouseOptions,
  supplierOptions,
  statusOptions,
  statusName,
  reasonName,
}: ReturnHistoryProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readHistoryFilters(searchParams);
  const page = readHistoryPage(searchParams);
  const pageSize = readHistoryPageSize(searchParams);
  const selectedIssueId = readSelectedIssueId(searchParams);

  const list = useReturnIssues(toHistoryQuery(filters, page, pageSize));
  const rows = list.data?.items ?? [];
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);
  const detail = useReturnIssueDetail(selectedIssueId);

  const warehouseNameOf = (warehouseId: number | null): string =>
    describeReference(toReference(warehouses, warehouseId));

  const search = (nextFilters: typeof filters, nextPage = 1, nextSize: number = pageSize): void => {
    setSearchParams(withHistoryQuery(searchParams, nextFilters, nextPage, nextSize));
  };

  const refresh = (): void => {
    void list.refetch();
    if (selectedIssueId !== null) void detail.refetch();
  };

  const emptyList = pageView.isBeyondLast ? (
    <EmptyState
      size="sm"
      live
      title={messages.supplierReturn.empty.beyondLastTitle}
      description={messages.supplierReturn.empty.beyondLastDescription}
      action={
        <Button
          variant="outlined"
          onClick={() => {
            search(filters);
          }}
        >
          {messages.supplierReturn.actions.goFirstPage}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.noResultTitle}
      description={t.empty.noResultDescription}
    />
  );

  const detailContent = (): ReactNode => {
    if (selectedIssueId === null) {
      return (
        <EmptyState
          size="sm"
          title={t.empty.noSelectionTitle}
          description={t.empty.noSelectionDescription}
        />
      );
    }

    if (detail.isError) {
      return isReceiptNotFound(detail.error) ? (
        <EmptyState
          size="sm"
          live
          title={t.empty.notFoundTitle}
          description={t.empty.notFoundDescription}
        />
      ) : (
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
          <SkeletonText lines={3} />
        </div>
      );
    }

    const { issue, lines } = detail.data;

    return (
      <ReturnIssueDetail
        key={issue.goodsIssueId}
        issue={issue}
        lines={lines}
        statusName={statusName(issue.statusCode)}
        warehouseName={warehouseNameOf(issue.sourceWarehouseId)}
        reasonName={issue.reasonCode === null ? '' : reasonName(issue.reasonCode)}
        onRejected={refresh}
      />
    );
  };

  return (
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
        storageKey="omf-mes:supplier-return:history"
        filter={{
          label: messages.supplierReturn.panes.filter,
          content: (
            <HistoryFilterBar
              viewSwitch={viewSwitch}
              refreshSlot={
                <IconButton
                  icon="refresh"
                  aria-label={messages.supplierReturn.actions.refresh}
                  title={messages.supplierReturn.actions.refresh}
                  className="stock-status-refresh-button is-plain"
                  onClick={refresh}
                />
              }
              appliedFilters={filters}
              supplierOptions={supplierOptions}
              warehouseOptions={warehouseOptions}
              statusOptions={statusOptions}
              warehouseName={warehouseNameOf(
                filters.warehouse === '' ? null : Number(filters.warehouse),
              )}
              onSearch={(nextFilters) => {
                search(nextFilters);
              }}
            />
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          content: list.isError ? null : (
            <>
              <HistoryTable
                rows={rows}
                isLoading={list.isPending}
                selectedIssueId={selectedIssueId}
                statusName={statusName}
                empty={emptyList}
                onSelect={(goodsIssueId) => {
                  setSearchParams(withSelectedIssue(searchParams, goodsIssueId));
                }}
              />
              {!list.isPending && (
                <PageNav
                  view={pageView}
                  isLocked={false}
                  onChange={(nextPage) => {
                    search(filters, nextPage);
                  }}
                  sizes={LIST_PAGE_SIZES}
                  onChangeSize={(nextSize) => {
                    search(filters, 1, nextSize);
                  }}
                />
              )}
            </>
          ),
        }}
        detail={{
          label: t.panes.detail,
          className: 'outbound-detail',
          content: detailContent(),
        }}
      />
    </>
  );
};
