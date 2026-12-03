import {
  AlertBanner,
  Button,
  Chip,
  type ChipStatus,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  TextArea,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { SaveErrorBanner } from '../../patterns/master';
import { toProgressRows, type ProgressRow } from './approval-progress';
import {
  ISSUE_STATUS_POSTED,
  issueStateOf,
  type ApprovalStatusQuery,
  type IssueState,
} from './issue-state';
import { useUomLookup } from './lookups';
import { useDisposalPostMutation, useDisposalResubmitMutation } from './mutations';
import {
  useApprovalDetail,
  useDisposalTargets,
  useIssueDetail,
  type GoodsIssueLine,
} from './queries';
import { REASON_MAX, reasonError } from './request-draft';
import type { IssueRow } from './types';

const t = messages.productDisposalRequest;

/** 표에 보이는 결재 칸 글 — 「폐기」 탭과 팝업 처리 이력이 같은 말을 쓴다(명세 5장). */
export const approvalLabelOf = (state: IssueState): string => {
  switch (state) {
    case 'posted':
      /* 출고가 끝났으면 결재는 승인으로 끝난 것이다 — 서버가 승인 전 출고를 거절한다. */
      return t.state.approved;
    default:
      return t.state[state];
  }
};

/** 처리 상태 라벨 색 — 승인은 초록, 대기는 노랑, 반려 · 못 읽음은 빨강, 출고 완료 · 나머지는 회색. */
const STATE_TONE: Record<IssueState, ChipStatus> = {
  posted: 'idle',
  approved: 'success',
  waiting: 'warning',
  rejected: 'error',
  failed: 'error',
  notSubmitted: 'idle',
  loading: 'idle',
  other: 'idle',
};

/** 결재 내역 한 단계의 결과 라벨 색 — 승인 초록 · 반려 빨강 · 지금 차례 노랑 · 아직 회색. */
const DECISION_TONE: Record<ProgressRow['status'], ChipStatus> = {
  complete: 'success',
  rejected: 'error',
  current: 'warning',
  pending: 'idle',
} as Record<ProgressRow['status'], ChipStatus>;

export const issueLabelOf = (row: IssueRow): string =>
  row.statusCode === 'POSTED' ? t.state.posted : t.state.notPosted;

const Note = ({ text }: { text: string }) => (
  <p className="iqc-inspection-action-note" data-tone="info" role="status">
    <Icon name="info" size={16} aria-hidden />
    {text}
  </p>
);

/** 고르기 전 안내 — 옅은 원 바탕 아이콘 + 제목 + 보조 문구(현황 관리 상세 박스와 같다). */
export const PickIssueEmpty = () => (
  <EmptyState
    size="sm"
    className="users-roles-pick-empty"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name="receipt_long" size={20} />
      </span>
    }
    title={t.tab.pickTitle}
    description={t.tab.pickRow}
  />
);

interface PostConfirmDialogProps {
  issueNo: string;
  lines: readonly GoodsIssueLine[] | null;
  isError: boolean;
  onRetry: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

/** [기타출고 처리] 확인 창 — 전표 전체가 나간다는 사실과 그 전표의 모든 LOT · 수량(명세 4-1). */
const PostConfirmDialog = ({
  issueNo,
  lines,
  isError,
  onRetry,
  onConfirm,
  onClose,
}: PostConfirmDialogProps) => {
  const uoms = useUomLookup();
  const uomOf = (uomId: number): string => lookupDisplayLabel(uoms, String(uomId));
  const uomIds = new Set((lines ?? []).map((line) => line.uomId));
  const [onlyUom] = [...uomIds];
  const totalQty =
    lines === null || uomIds.size !== 1 || onlyUom === undefined
      ? ''
      : `${String(lines.reduce((sum, line) => sum + line.issueQty, 0))} ${uomOf(onlyUom)}`;

  return (
    <Dialog
      open
      size="md"
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.postConfirm.title}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.postConfirm.cancel}
          </Button>
          <Button disabled={lines === null} onClick={onConfirm}>
            {t.postConfirm.submit}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog">
        <p>{t.postConfirm.question(issueNo)}</p>
        {isError ? (
          <AlertBanner
            variant="error"
            action={
              <Button variant="outlined" size="sm" onClick={onRetry}>
                {messages.common.retry}
              </Button>
            }
          >
            {t.postConfirm.loadFailed}
          </AlertBanner>
        ) : lines === null ? (
          <div role="status" aria-label={t.postConfirm.loading}>
            <SkeletonText lines={2} />
          </div>
        ) : (
          <>
            <ul className="disposal-post-lines" aria-label={t.postConfirm.lot}>
              {lines.map((line) => (
                <li key={line.goodsIssueLineId}>
                  {`${line.lotNo} · ${String(line.issueQty)} ${uomOf(line.uomId)}`}
                </li>
              ))}
            </ul>
            <p>{t.postConfirm.total(lines.length, totalQty)}</p>
          </>
        )}
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.postConfirm.irreversible}
        </p>
      </div>
    </Dialog>
  );
};

interface ResubmitDialogProps {
  issueNo: string;
  isSaving: boolean;
  error: ApiError | null;
  reasonFieldError: string | undefined;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** [다시 상신] 확인 창 — 상신 사유를 받아 같은 전표에 올린다(명세 5-2). */
const ResubmitDialog = ({
  issueNo,
  isSaving,
  error: saveError,
  reasonFieldError,
  onConfirm,
  onClose,
}: ResubmitDialogProps) => {
  const id = useId();
  const [reason, setReason] = useState('');
  const [showError, setShowError] = useState(false);
  const error = reasonError(reason);

  return (
    <Dialog
      className="dialog-icon-send"
      open
      size="sm"
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.resubmit.title}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {t.resubmit.cancel}
          </Button>
          <Button
            disabled={isSaving}
            onClick={() => {
              setShowError(true);
              if (error === undefined) onConfirm(reason.trim());
            }}
          >
            {t.resubmit.submit}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog">
        <p>{issueNo}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.resubmit.note}
        </p>
        <div className="field-cell">
          <InfoLabel
            htmlFor={id}
            label={t.resubmit.reasonLabel}
            info={t.approvalWhere}
            required
          />
          <TextArea
            id={id}
            value={reason}
            required
            fullWidth
            rows={3}
            maxLength={REASON_MAX}
            placeholder={t.resubmit.reasonPlaceholder}
            error={(showError ? error : undefined) ?? reasonFieldError}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <SaveErrorBanner error={saveError} />
      </div>
    </Dialog>
  );
};

export interface IssuePanelProps {
  /** 고른 전표. 없으면 고르라는 안내만 낸다. */
  issue: IssueRow | null;
  /** 출고 · 상신 뒤 — 부르는 쪽이 잔액 · 이력을 다시 부른다. */
  onChanged: () => void;
  /**
   * 반려된 전표의 [폐기 요청] — 그 전표를 만든 판정 하나로 요청 창을 연다(사용자 지시). 없으면 단추를 세우지 않는다.
   */
  onRequest?: (target: ReRequestTarget) => void;
}

/** 반려 전표를 다시 요청할 판정 — 전표의 원천 판정과 그 LOT. */
export interface ReRequestTarget {
  decisionId: number;
  lotId: number;
}

/**
 * 고른 폐기 전표의 결재 진행과 다음 단추(omf-all-around#395 · 명세 5-1). 「폐기」 탭과 [일괄 폐기] 팝업이 같은 부품을 쓴다.
 *
 * - 승인 완료 · 출고 전: [기타출고 처리] — 확인 창을 거쳐 전표 전체를 출고한다.
 * - 상신 안 됨: [다시 상신] — 사유를 받아 같은 전표로 상신한다.
 * - 그 밖: 상태 안내 한 줄. 결재 상태를 못 읽으면 단추를 세우지 않고 「다시 시도」.
 *
 * 승인 · 반려는 여기 없다 — 결재함 몫이다.
 */
export const IssuePanel = ({ issue, onChanged, onRequest }: IssuePanelProps) => {
  const toast = useToast();
  const [confirming, setConfirming] = useState<'post' | 'resubmit' | null>(null);
  const approval = useApprovalDetail(issue?.approvalRequestId ?? null);
  /* 잠금 토큰을 전표 상세 경로에 앉히고, 확인 창의 줄을 읽는다. */
  const detail = useIssueDetail(issue?.goodsIssueId ?? null);

  const post = useDisposalPostMutation({
    goodsIssueId: issue?.goodsIssueId ?? null,
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.issue.posted });
      onChanged();
    },
  });
  const resubmit = useDisposalResubmitMutation({
    goodsIssueId: issue?.goodsIssueId ?? null,
    onSuccess: () => {
      setConfirming(null);
      toast.show({ variant: 'success', description: t.resubmit.done });
      void approval.refetch();
      onChanged();
    },
  });

  /*
   * 반려 전표 — 원천 판정이 아직 처리 대기면 [폐기 요청], 이미 다시 요청했으면(대기에서 빠짐) 그렇다고 알린다.
   * 판정 · LOT 은 전표 상세에서 읽는다(목록 응답에는 원천 번호가 없다).
   */
  const reTarget: ReRequestTarget | null =
    detail.data === undefined || detail.data.lines[0] === undefined
      ? null
      : { decisionId: detail.data.goodsIssue.sourceDocumentId, lotId: detail.data.lines[0].lotId };
  const pendingOfLot = useDisposalTargets(
    1,
    undefined,
    reTarget?.lotId ?? null,
    /* 결재가 걸린 출고 전 전표만 — 반려인지는 결재를 읽은 뒤 가른다. */
    reTarget !== null &&
      (issue?.approvalRequestId ?? null) !== null &&
      issue?.statusCode !== ISSUE_STATUS_POSTED,
  );

  if (issue === null) return <PickIssueEmpty />;

  const approvalQuery: ApprovalStatusQuery | null =
    issue.approvalRequestId === null
      ? null
      : approval.isPending
        ? { kind: 'pending' }
        : approval.isError || approval.data === undefined
          ? { kind: 'failed' }
          : { kind: 'loaded', statusCode: approval.data.request.statusCode };
  const state = issueStateOf(issue, approvalQuery);
  const reRequestable =
    reTarget !== null &&
    (pendingOfLot.data?.items.some(
      (target) => target.dispositionDecisionId === reTarget.decisionId,
    ) ??
      false);
  const alreadyReRequested =
    state === 'rejected' && pendingOfLot.data !== undefined && !reRequestable;
  const isBusy = post.isSaving || resubmit.isSaving;
  const stateNote =
    alreadyReRequested
      ? t.stateNote.reRequested
      : state === 'notSubmitted' || state === 'waiting' || state === 'rejected' || state === 'other'
        ? t.stateNote[state]
        : undefined;
  const tokenLock = detail.isPending
    ? t.issue.tokenLoading
    : detail.isError
      ? t.issue.tokenFailed
      : undefined;

  return (
    <>
      <div className="pane-block">
        {/* 상태 안내는 제목 오른쪽 — 처리 상태 · 결재 내역과 겹쳐 읽히지 않게(사용자 지시). */}
        <div className="disposal-approval-head">
          <h3>{t.approval.title}</h3>
          {stateNote !== undefined && <Note text={stateNote} />}
        </div>
        {/* 처리 상태 · 결재 내역 — 이름은 왼쪽 한 줄 폭에 맞추고 값은 오른쪽에 둔다(사용자 지시 · omf-all-around#395). */}
        <dl className="disposal-approval-summary">
          <dt>{t.approval.statusLabel}</dt>
          <dd>
            <Chip size="sm" status={STATE_TONE[state]}>
              {t.state[state]}
            </Chip>
          </dd>
          <dt>{t.approval.historyLabel}</dt>
          <dd>
            {issue.approvalRequestId === null ? (
              <span className="disposal-approval-muted">{t.approval.notSubmitted}</span>
            ) : approval.isPending ? (
              <div role="status" aria-label={t.approval.loading}>
                <SkeletonText lines={2} />
              </div>
            ) : approval.isError || approval.data === undefined ? (
              <AlertBanner
                variant="error"
                action={
                  <Button variant="outlined" size="sm" onClick={() => void approval.refetch()}>
                    {messages.common.retry}
                  </Button>
                }
              >
                {t.stateNote.failed}
              </AlertBanner>
            ) : (
              <ol className="disposal-approval-steps" aria-label={t.approval.historyLabel}>
                {toProgressRows(approval.data).map((row) => (
                  <li key={row.stepNo}>
                    <span className="disposal-approval-muted">{t.approval.stepNo(row.stepNo)}</span>
                    <span>{row.approver}</span>
                    <Chip size="sm" status={DECISION_TONE[row.status]}>
                      {row.decision}
                    </Chip>
                  </li>
                ))}
              </ol>
            )}
          </dd>
        </dl>
      </div>

      <div className="pane-block">
        <SaveErrorBanner error={post.error} onReload={() => void detail.refetch()} />
        {state === 'approved' && (
          <>
            {tokenLock !== undefined && <Note text={tokenLock} />}
            <div className="form-actions">
              <Button
                disabled={isBusy || tokenLock !== undefined}
                onClick={() => setConfirming('post')}
              >
                {t.issue.submit}
              </Button>
            </div>
          </>
        )}
        {state === 'notSubmitted' && (
          <>
            {tokenLock !== undefined && <Note text={tokenLock} />}
            <div className="form-actions">
              <Button
                disabled={isBusy || tokenLock !== undefined}
                onClick={() => setConfirming('resubmit')}
              >
                {t.resubmit.open}
              </Button>
            </div>
          </>
        )}
        {state === 'rejected' && onRequest !== undefined && reRequestable && (
          <div className="form-actions">
            <Button
              leadingIcon={<Icon name="delete_sweep" size={18} />}
              onClick={() => onRequest(reTarget)}
            >
              {t.request.open}
            </Button>
          </div>
        )}
      </div>

      {confirming === 'post' && (
        <PostConfirmDialog
          issueNo={issue.goodsIssueNo}
          lines={detail.data?.lines ?? null}
          isError={detail.isError}
          onRetry={() => void detail.refetch()}
          onClose={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            /* 시각은 보내는 순간 얹는다 — 넘기는 것은 «어느 전표인가»뿐이다. */
            post.write({ goodsIssueId: issue.goodsIssueId });
          }}
        />
      )}
      {confirming === 'resubmit' && (
        <ResubmitDialog
          issueNo={issue.goodsIssueNo}
          isSaving={resubmit.isSaving}
          error={resubmit.error}
          reasonFieldError={resubmit.fieldErrors.reason}
          onClose={() => {
            resubmit.reset();
            setConfirming(null);
          }}
          onConfirm={(reason) => {
            resubmit.write({ goodsIssueId: issue.goodsIssueId, approval: { reason } });
          }}
        />
      )}
    </>
  );
};
