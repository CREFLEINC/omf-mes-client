import { Button, Dialog, Icon, Radio, RadioGroup, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { ResubmitDialog } from '../product-disposal-request/issue-panel';
import { issueStateOf } from '../product-disposal-request/issue-state';
import { useDisposalResubmitMutation } from '../product-disposal-request/mutations';
import {
  useApprovalStatuses,
  useIssueDetail,
  useOpenDisposalIssues,
} from '../product-disposal-request/queries';
import type { IssueRow } from '../product-disposal-request/types';
import type { DisposalTabTarget } from './disposal-tab';

const t = messages.productDisposalRequest;
const ts = messages.stockStatus;

const SingleResubmit = ({
  issue,
  onClose,
  onChanged,
}: {
  issue: IssueRow;
  onClose: () => void;
  onChanged: () => void;
}) => {
  const toast = useToast();
  const detail = useIssueDetail(issue.goodsIssueId);
  const resubmit = useDisposalResubmitMutation({
    goodsIssueId: issue.goodsIssueId,
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.resubmit.done });
      onChanged();
      onClose();
    },
  });

  return (
    <ResubmitDialog
      issueNo={issue.goodsIssueNo}
      isSaving={resubmit.isSaving || detail.isPending}
      error={resubmit.error}
      reasonFieldError={resubmit.fieldErrors.reason}
      lockNote={detail.isError ? t.issue.tokenFailed : undefined}
      onClose={() => {
        resubmit.reset();
        onClose();
      }}
      onConfirm={(reason) => {
        resubmit.write({ goodsIssueId: issue.goodsIssueId, approval: { reason } });
      }}
    />
  );
};

const PickIssue = ({
  issues,
  onClose,
  onPick,
}: {
  issues: readonly IssueRow[];
  onClose: () => void;
  onPick: (issue: IssueRow) => void;
}) => {
  const [value, setValue] = useState(String(issues[0]?.goodsIssueId ?? ''));
  const picked = issues.find((issue) => String(issue.goodsIssueId) === value);

  return (
    <Dialog
      open
      size="md"
      className="stock-status-pick-dialog"
      onClose={onClose}
      title={ts.pick.resubmitTitle}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {ts.pick.close}
          </Button>
          <Button
            disabled={picked === undefined}
            onClick={() => {
              if (picked !== undefined) onPick(picked);
            }}
          >
            {ts.pick.next}
          </Button>
        </>
      }
    >
      <RadioGroup
        name="stock-status-pick-resubmit"
        value={value}
        aria-label={ts.pick.resubmitTitle}
        onChange={setValue}
      >
        {issues.map((issue) => (
          <Radio key={issue.goodsIssueId} value={String(issue.goodsIssueId)}>
            {issue.goodsIssueNo}
          </Radio>
        ))}
      </RadioGroup>
    </Dialog>
  );
};

export interface DisposalResubmitActionProps {
  target: DisposalTabTarget;
  scope: StockScope;
  onChanged: () => void;
}

export const DisposalResubmitAction = ({
  target,
  scope,
  onChanged,
}: DisposalResubmitActionProps) => {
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
  const resubmittable = issues.rows.filter(
    (row) =>
      issueStateOf(
        row,
        row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId),
      ) === 'notSubmitted',
  );
  const [isPicking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<IssueRow | null>(null);

  const [only] = resubmittable;

  if (only === undefined && chosen === null) return null;

  const close = (): void => {
    setPicking(false);
    setChosen(null);
  };

  return (
    <>
      {only !== undefined && (
        <Button
          size="sm"
          variant="outlined"
          leadingIcon={<Icon name="send" size={18} aria-hidden="true" />}
          onClick={() => {
            if (resubmittable.length === 1) setChosen(only);
            else setPicking(true);
          }}
        >
          {t.resubmit.open}
        </Button>
      )}
      {isPicking && chosen === null && (
        <PickIssue
          issues={resubmittable}
          onClose={close}
          onPick={(issue) => {
            setPicking(false);
            setChosen(issue);
          }}
        />
      )}
      {chosen !== null && <SingleResubmit issue={chosen} onClose={close} onChanged={onChanged} />}
    </>
  );
};
