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
import { type StatusWord, statusWord } from '../../patterns/status-words';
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
  useDecisionsRequested,
  useIssueDetail,
  type GoodsIssueLine,
} from './queries';
import { REASON_MAX, reasonError } from './request-draft';
import type { IssueRow } from './types';

const t = messages.productDisposalRequest;

export const approvalLabelOf = (state: IssueState): string => {
  switch (state) {
    case 'posted':
      return t.state.approved;
    default:
      return t.state[state];
  }
};

export const APPROVAL_WORDS = {
  posted: 'Approved',
  approved: 'Approved',
  waiting: 'Pending',
  rejected: 'Rejected',
  notSubmitted: 'Open',
} as const satisfies Partial<Record<IssueState, StatusWord>>;

export const approvalWordOf = (state: IssueState): string =>
  statusWord(APPROVAL_WORDS, state, approvalLabelOf(state));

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

const DECISION_TONE: Record<ProgressRow['status'], ChipStatus> = {
  complete: 'success',
  rejected: 'error',
  current: 'warning',
  pending: 'idle',
} as Record<ProgressRow['status'], ChipStatus>;

export const issueLabelOf = (row: IssueRow): string =>
  row.statusCode === 'POSTED' ? t.state.posted : t.state.notPosted;

export const issueWordOf = (row: IssueRow): StatusWord =>
  row.statusCode === ISSUE_STATUS_POSTED ? 'Posted' : 'Open';

const Note = ({ text }: { text: string }) => (
  <p className="iqc-inspection-action-note" data-tone="info" role="status">
    <Icon name="info" size={16} aria-hidden />
    {text}
  </p>
);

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

export interface PostConfirmDialogProps {
  issueNo: string;
  lines: readonly GoodsIssueLine[] | null;
  isError: boolean;
  onRetry: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

export const PostConfirmDialog = ({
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

export interface ResubmitDialogProps {
  issueNo: string;
  isSaving: boolean;
  error: ApiError | null;
  reasonFieldError: string | undefined;
  lockNote?: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

export const ResubmitDialog = ({
  issueNo,
  isSaving,
  error: saveError,
  reasonFieldError,
  lockNote,
  onConfirm,
  onClose,
}: ResubmitDialogProps) => {
  const id = useId();
  const [reason, setReason] = useState('');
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
            disabled={isSaving || error !== undefined || lockNote !== undefined}
            onClick={() => {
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
        {lockNote !== undefined && <Note text={lockNote} />}
        <div className="field-cell">
          <InfoLabel htmlFor={id} label={t.resubmit.reasonLabel} info={t.approvalWhere} required />
          <TextArea
            id={id}
            value={reason}
            required
            fullWidth
            rows={3}
            maxLength={REASON_MAX}
            placeholder={t.resubmit.reasonPlaceholder}
            error={reasonFieldError}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <SaveErrorBanner error={saveError} />
      </div>
    </Dialog>
  );
};

export interface IssuePanelProps {
  issue: IssueRow | null;
  onChanged: () => void;
  canPost?: boolean;
  canResubmit?: boolean;
}

export const IssuePanel = ({
  issue,
  onChanged,
  canPost = true,
  canResubmit = true,
}: IssuePanelProps) => {
  const toast = useToast();
  const [confirming, setConfirming] = useState<'post' | 'resubmit' | null>(null);
  const approval = useApprovalDetail(issue?.approvalRequestId ?? null);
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
      onChanged();
    },
  });

  const decision = useDecisionsRequested(
    issue !== null && issue.approvalRequestId !== null && issue.statusCode !== ISSUE_STATUS_POSTED
      ? [issue.sourceDocumentId]
      : [],
  );
  const reRequested = issue === null ? null : decision.requestedOf(issue.sourceDocumentId);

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
  const alreadyReRequested = state === 'rejected' && reRequested === true;
  const isBusy = post.isSaving || resubmit.isSaving;
  const stateNote = alreadyReRequested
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
        <div className="disposal-approval-head">
          <h3>{t.approval.title}</h3>
          {stateNote !== undefined && <Note text={stateNote} />}
        </div>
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
        {state === 'approved' && canPost && (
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
        {state === 'notSubmitted' && canResubmit && (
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
