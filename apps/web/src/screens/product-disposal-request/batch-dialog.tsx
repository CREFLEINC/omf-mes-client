import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { HistoryPane } from './history-pane';
import { ISSUE_STATUS_POSTED } from './issue-state';
import { useIssueReasonCodes } from './lookups';
import {
  DEFAULT_HISTORY_VIEW,
  EMPTY_HISTORY_SEARCH,
  useApprovalStatuses,
  useDisposalTargets,
  useIssueHistory,
  type IssueHistorySearch,
  type IssueHistoryView,
} from './queries';
import { DisposalRequestDialog } from './request-dialog';

const t = messages.productDisposalRequest;

export interface DisposalBatchDialogProps {
  scope: StockScope;
  onClose: () => void;
  onChanged: () => void;
}

export const DisposalBatchDialog = ({ scope, onClose, onChanged }: DisposalBatchDialogProps) => {
  const itemTypeCodes = STOCK_SCOPE_ITEM_TYPES[scope];
  const [isRequesting, setIsRequesting] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState<IssueHistorySearch>(EMPTY_HISTORY_SEARCH);
  const [view, setView] = useState<IssueHistoryView>(DEFAULT_HISTORY_VIEW);
  const [selectedIssueIds, setSelectedIssueIds] = useState<number[]>([]);
  const issueReasons = useIssueReasonCodes();
  const [headRow, setHeadRow] = useState<HTMLDivElement | null>(null);

  const history = useIssueHistory(page, itemTypeCodes, search, view);
  const targets = useDisposalTargets(1, itemTypeCodes, null, true);
  const canRequest = targets.isError || (targets.data?.items.length ?? 0) > 0;
  const { refetch: refetchTargets } = targets;
  useEffect(() => {
    void refetchTargets();
  }, [refetchTargets]);
  const rows = useMemo(() => history.data?.items ?? [], [history.data]);
  const approvals = useApprovalStatuses(
    rows.map((row) => row.approvalRequestId).filter((id): id is number => id !== null),
  );

  useEffect(() => {
    if (history.data === undefined) return;
    const present = new Set(rows.map((row) => row.goodsIssueId));
    setSelectedIssueIds((current) => {
      const posted = new Set(
        rows.filter((row) => row.statusCode === ISSUE_STATUS_POSTED).map((row) => row.goodsIssueId),
      );
      const kept = current.filter(
        (id) => present.has(id) && (current.length === 1 || !posted.has(id)),
      );
      return kept.length === current.length ? current : kept;
    });
  }, [rows, history.data]);

  const changed = (): void => {
    void history.refetch();
    onChanged();
  };

  return (
    <>
      <Dialog
        className="disposal-batch-dialog dialog-icon-delete-sweep"
        open={!isRequesting}
        size="lg"
        onClose={onClose}
        closeOnBackdropClick={false}
        title={t.batch.title}
        footer={
          <Button variant="outlined" onClick={onClose}>
            {t.request.close}
          </Button>
        }
      >
        <div ref={setHeadRow} className="disposal-batch-head">
          {canRequest && (
            <Button
              size="sm"
              leadingIcon={<Icon name="delete_sweep" size={18} />}
              onClick={() => setIsRequesting(true)}
            >
              {t.request.open}
            </Button>
          )}
        </div>
        <HistoryPane
          scope={scope}
          rows={rows}
          page={history.data?.page ?? { page, size: view.size, total: 0 }}
          onChangePage={(next) => {
            setPage(next);
            setSelectedIssueIds([]);
          }}
          view={view}
          onChangeView={(next) => {
            setView(next);
            setPage(1);
            setSelectedIssueIds([]);
          }}
          layoutTarget={headRow}
          search={search}
          onSearch={(next) => {
            setSearch(next);
            setPage(1);
            setSelectedIssueIds([]);
          }}
          selectedIds={selectedIssueIds}
          isLoading={history.isPending}
          error={
            history.isError ? (
              <AlertBanner
                variant="error"
                action={
                  <Button variant="outlined" size="sm" onClick={() => void history.refetch()}>
                    {messages.common.retry}
                  </Button>
                }
              >
                {t.history.loadFailed}
              </AlertBanner>
            ) : null
          }
          reasons={issueReasons}
          onSelect={setSelectedIssueIds}
          approvalOf={(row) =>
            row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId)
          }
          onChanged={changed}
        />
      </Dialog>
      {isRequesting && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          onClose={() => setIsRequesting(false)}
          onChanged={changed}
          onDone={() => {
            setIsRequesting(false);
            changed();
          }}
        />
      )}
    </>
  );
};
