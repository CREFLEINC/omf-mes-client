import { Button, Checkbox, Dialog, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { PostConfirmDialog } from '../product-disposal-request/issue-panel';
import { BatchPostPanel } from '../product-disposal-request/issue-selection-panel';
import { issueStateOf } from '../product-disposal-request/issue-state';
import { useDisposalPostMutation } from '../product-disposal-request/mutations';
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

/** 전표 하나 — 「폐기 이력」에서 하던 그대로: 잠금 토큰을 읽고 확인 창을 거쳐 출고한다. */
const SinglePost = ({
  issue,
  onClose,
  onChanged,
  onPendingChange,
}: {
  issue: IssueRow;
  onClose: () => void;
  onChanged: () => void;
  /** 출고 요청이 나가 있는 동안 [기타출고 처리] 단추를 진행 중으로 둔다(PR #1881 리뷰). */
  onPendingChange: (isPending: boolean) => void;
}) => {
  const toast = useToast();
  const detail = useIssueDetail(issue.goodsIssueId);
  /* 확인 뒤에도 출고가 끝날 때까지 이 부품을 남긴다 — 실패는 정보 탭에 배너로 낸다. */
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
        /* 시각은 보내는 순간 얹는다 — 넘기는 것은 «어느 전표인가»뿐이다. */
        post.write({ goodsIssueId: issue.goodsIssueId });
      }}
    />
  );
};

/** 전표 여럿 — 고르는 창(체크)에서 고르면 한꺼번에 기타출고(「폐기 이력」의 여럿 고름과 같은 확인 · 결과). */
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

/**
 * 정보 탭의 [기타출고 처리](사용자 지시 2026-12-03 — 「폐기 이력」 체크 · 처리 단추를 옮겼다). 고른 줄의 폐기 전표 중
 * 승인이 끝난 출고 전 전표가 대상이다 — 하나면 확인 창, 여럿이면 고르는 창, 없으면 단추를 세우지 않는다.
 */
export const DisposalPostAction = ({ target, scope, onChanged }: DisposalPostActionProps) => {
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
