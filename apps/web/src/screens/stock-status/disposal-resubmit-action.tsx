import { Button, Dialog, Icon, Radio, RadioGroup, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { ResubmitDialog } from '../product-disposal-request/issue-panel';
import { issueStateOf } from '../product-disposal-request/issue-state';
import { useDisposalResubmitMutation } from '../product-disposal-request/mutations';
import {
  useApprovalStatuses,
  useIssueDetail,
  useLotIssues,
  useScrapDecisionLots,
} from '../product-disposal-request/queries';
import type { IssueRow } from '../product-disposal-request/types';
import type { DisposalTabTarget } from './disposal-tab';

const t = messages.productDisposalRequest;
const ts = messages.stockStatus;

/** 전표 하나 — 「폐기 이력」에서 하던 그대로: 사유를 받아 같은 전표로 결재를 다시 올린다. */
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
  /* 잠금 토큰을 전표 상세 경로에 앉힌다 — 재상신은 그 토큰(`If-Match`)으로 보낸다(「폐기 이력」과 같다). */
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

/** 전표가 여럿이면 어느 전표인지 먼저 고른다(재등록 · 폐기 요청의 고르는 창과 같은 모양). */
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

/**
 * 정보 탭의 [재상신](omf-all-around#405 — 「폐기 이력」 탭의 단추를 옮겼다). 고른 줄의 폐기 전표 중 결재를 올리지 못한
 * 전표(「상신 안 됨」 — 옛 탭에서 [재상신]이 서던 그 상태)가 대상이다. 하나면 바로 사유 창, 여럿이면 고르는 창, 없으면 세우지 않는다.
 */
export const DisposalResubmitAction = ({
  target,
  scope,
  onChanged,
}: DisposalResubmitActionProps) => {
  const itemTypeCodes = STOCK_SCOPE_ITEM_TYPES[scope];
  const decisionLots = useScrapDecisionLots(
    target.kind === 'row' ? { warehouseId: target.warehouseId, itemId: target.itemId } : null,
    itemTypeCodes,
  );
  const lotIds = useMemo(
    () => (target.kind === 'lot' ? [target.lotId] : (decisionLots.data ?? [])),
    [target, decisionLots.data],
  );
  const issues = useLotIssues(lotIds, itemTypeCodes);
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
