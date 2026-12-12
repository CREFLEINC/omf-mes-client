import { Button, Checkbox, Dialog, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { PostConfirmDialog } from '../product-disposal-request/issue-panel';
import { BatchPostPanel } from '../product-disposal-request/issue-selection-panel';
import { issueStateOf } from '../product-disposal-request/issue-state';
import { useDisposalPostMutation } from '../product-disposal-request/mutations';
import {
  useApprovalStatuses,
  useIssueDetail,
  useOpenDisposalIssues,
} from '../product-disposal-request/queries';
import type { IssueRow } from '../product-disposal-request/types';
import type { DisposalTabTarget } from './disposal-tab';

const t = messages.productDisposalRequest;
const ts = messages.stockStatus;

const SinglePost = ({
  issue,
  onClose,
  onChanged,
  onPendingChange,
}: {
  issue: IssueRow;
  onClose: () => void;
  onChanged: () => void;
  onPendingChange: (isPending: boolean) => void;
}) => {
  const toast = useToast();
  const detail = useIssueDetail(issue.goodsIssueId);
  const [isConfirming, setConfirming] = useState(true);
  const post = useDisposalPostMutation({
    goodsIssueId: issue.goodsIssueId,
    onSuccess: () => {
      onPendingChange(false);
      toast.show({ variant: 'success', description: t.issue.posted });
      onChanged();
      onClose();
    },
  });

  useEffect(() => {
    if (post.error !== null) onPendingChange(false);
  }, [post.error, onPendingChange]);

  if (!isConfirming) {
    return (
      <SaveErrorBanner
        error={post.error}
        onReload={() => {
          void detail.refetch();
          onClose();
        }}
        onDismiss={onClose}
      />
    );
  }

  return (
    <PostConfirmDialog
      issueNo={issue.goodsIssueNo}
      lines={detail.data?.lines ?? null}
      isError={detail.isError}
      onRetry={() => void detail.refetch()}
      onClose={onClose}
      onConfirm={() => {
        setConfirming(false);
        onPendingChange(true);
        post.write({ goodsIssueId: issue.goodsIssueId });
      }}
    />
  );
};

const PickPost = ({
  issues,
  approvalOf,
  onClose,
  onChanged,
}: {
  issues: readonly IssueRow[];
  approvalOf: Parameters<typeof BatchPostPanel>[0]['approvalOf'];
  onClose: () => void;
  onChanged: () => void;
}) => {
  const [checked, setChecked] = useState<number[]>([]);
  const picked = issues.filter((issue) => checked.includes(issue.goodsIssueId));

  return (
    <Dialog
      open
      size="md"
      className="stock-status-pick-dialog"
      onClose={onClose}
      title={ts.pick.postTitle}
      closeOnBackdropClick={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {ts.pick.close}
        </Button>
      }
    >
      <div className="check-group" role="group" aria-label={ts.pick.postTitle}>
        {issues.map((issue) => (
          <Checkbox
            key={issue.goodsIssueId}
            checked={checked.includes(issue.goodsIssueId)}
            onChange={() => {
              setChecked((prev) =>
                prev.includes(issue.goodsIssueId)
                  ? prev.filter((id) => id !== issue.goodsIssueId)
                  : [...prev, issue.goodsIssueId],
              );
            }}
          >
            {issue.goodsIssueNo}
          </Checkbox>
        ))}
      </div>
      {picked.length > 0 && (
        <BatchPostPanel issues={picked} approvalOf={approvalOf} onChanged={onChanged} />
      )}
    </Dialog>
  );
};

export interface DisposalPostActionProps {
  target: DisposalTabTarget;
  scope: StockScope;
  onChanged: () => void;
}

export const DisposalPostAction = ({ target, scope, onChanged }: DisposalPostActionProps) => {
  const itemTypeCodes = STOCK_SCOPE_ITEM_TYPES[scope];
  const issues = useOpenDisposalIssues(
    target.kind === 'lot'
      ? { kind: 'lot', lotId: target.lotId }
      : { kind: 'row', warehouseId: target.warehouseId, itemId: target.itemId },
    itemTypeCodes,
  );
  const approvals = useApprovalStatuses(
    issues.rows.map((row) => row.approvalRequestId).filter((id): id is number => id !== null),
  );
  const approvalOf = (row: IssueRow) =>
    row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId);
  const postable = issues.rows.filter((row) => issueStateOf(row, approvalOf(row)) === 'approved');
  const [isOpen, setOpen] = useState(false);
  const [isPosting, setPosting] = useState(false);

  const [only] = postable;

  if (only === undefined) return null;

  const close = (): void => {
    setOpen(false);
    setPosting(false);
  };

  return (
    <>
      <Button
        size="sm"
        variant="outlined"
        leadingIcon={<Icon name="local_shipping" size={18} aria-hidden="true" />}
        loading={isPosting}
        disabled={isPosting}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t.issue.submit}
      </Button>
      {isOpen &&
        (postable.length === 1 ? (
          <SinglePost
            issue={only}
            onClose={close}
            onChanged={onChanged}
            onPendingChange={setPosting}
          />
        ) : (
          <PickPost
            issues={postable}
            approvalOf={approvalOf}
            onClose={close}
            onChanged={onChanged}
          />
        ))}
    </>
  );
};
