import { AlertBanner, Button, Dialog, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { apiErrorText } from './error-text';
import { IssuePanel, PickIssueEmpty } from './issue-panel';
import { issueStateOf, type ApprovalStatusQuery } from './issue-state';
import { useUomLookup } from './lookups';
import { useDisposalBatchPost } from './mutations';
import { useIssueLines } from './queries';
import type { IssueRow } from './types';

const t = messages.productDisposalRequest;

const Note = ({ text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' }) => (
  <p className="iqc-inspection-action-note" data-tone={tone} role="status">
    <Icon name={tone} size={16} aria-hidden />
    {text}
  </p>
);

interface BatchPostConfirmProps {
  issues: readonly IssueRow[];
  onConfirm: () => void;
  onClose: () => void;
}

const BatchPostConfirm = ({ issues, onConfirm, onClose }: BatchPostConfirmProps) => {
  const lines = useIssueLines(issues.map((issue) => issue.goodsIssueId));
  const uoms = useUomLookup();
  const isReady = issues.every((issue) => lines.linesOf(issue.goodsIssueId) !== null);

  return (
    <Dialog
      open
      size="md"
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.batchPost.confirmTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.postConfirm.cancel}
          </Button>
          <Button disabled={!isReady} onClick={onConfirm}>
            {t.postConfirm.submit}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog">
        <p>{t.batchPost.question(issues.length)}</p>
        {lines.isError ? (
          <AlertBanner variant="error">{t.postConfirm.loadFailed}</AlertBanner>
        ) : !isReady ? (
          <div role="status" aria-label={t.postConfirm.loading}>
            <SkeletonText lines={3} />
          </div>
        ) : (
          <ul className="disposal-post-lines" aria-label={t.postConfirm.lot}>
            {issues.flatMap((issue) =>
              (lines.linesOf(issue.goodsIssueId) ?? []).map((line) => (
                <li key={line.goodsIssueLineId}>
                  {`${issue.goodsIssueNo} — ${line.lotNo} · ${String(line.issueQty)} ${lookupDisplayLabel(uoms, String(line.uomId))}`}
                </li>
              )),
            )}
          </ul>
        )}
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.postConfirm.irreversible}
        </p>
      </div>
    </Dialog>
  );
};

export interface BatchPostPanelProps {
  issues: readonly IssueRow[];
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  onChanged: () => void;
}

export const BatchPostPanel = ({ issues, approvalOf, onChanged }: BatchPostPanelProps) => {
  const toast = useToast();
  const batch = useDisposalBatchPost();
  const [isConfirming, setIsConfirming] = useState(false);

  const postable = issues.filter((row) => issueStateOf(row, approvalOf(row)) === 'approved');
  const excluded = issues.length - postable.length;
  const failed = (batch.outcomes ?? []).filter((outcome) => outcome.error !== null);
  const retryable = issues.filter((row) =>
    failed.some((outcome) => outcome.goodsIssueId === row.goodsIssueId),
  );

  const send = async (targets: readonly IssueRow[]): Promise<void> => {
    const results = await batch.run(targets);
    const failedCount = results.filter((outcome) => outcome.error !== null).length;
    if (failedCount === 0) {
      toast.show({ variant: 'success', description: t.batchPost.allDone(results.length) });
      batch.reset();
    }
    onChanged();
  };

  return (
    <div className="pane-block">
      <h3>{t.batchPost.selected(issues.length)}</h3>
      <p className="field-note">{t.batchPost.postable(postable.length)}</p>
      {postable.length === 0 ? (
        <Note text={t.batchPost.nonePostable} />
      ) : (
        excluded > 0 && <Note text={t.batchPost.excluded(excluded)} />
      )}
      {batch.isRunning && <Note text={t.batchPost.running} />}
      {failed.length > 0 && (
        <AlertBanner
          variant="error"
          title={t.batchPost.summary((batch.outcomes?.length ?? 0) - failed.length, failed.length)}
          action={
            retryable.length > 0 && !batch.isRunning ? (
              <Button variant="outlined" size="sm" onClick={() => void send(retryable)}>
                {t.batchPost.retryFailed}
              </Button>
            ) : undefined
          }
        >
          <p>{t.batchPost.failedTitle}</p>
          <ul>
            {failed.map((outcome) => (
              <li key={outcome.goodsIssueId}>
                {`${outcome.goodsIssueNo} — ${outcome.error === null ? '' : apiErrorText(outcome.error, t.batchPost.failedTitle)}`}
              </li>
            ))}
          </ul>
        </AlertBanner>
      )}
      <div className="form-actions">
        <Button
          disabled={postable.length === 0 || batch.isRunning}
          onClick={() => setIsConfirming(true)}
        >
          {t.batchPost.submit(postable.length)}
        </Button>
      </div>
      {isConfirming && (
        <BatchPostConfirm
          issues={postable}
          onClose={() => setIsConfirming(false)}
          onConfirm={() => {
            setIsConfirming(false);
            void send(postable);
          }}
        />
      )}
    </div>
  );
};

export interface IssueSelectionPanelProps {
  issues: readonly IssueRow[];
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  onChanged: () => void;
}

export const IssueSelectionPanel = ({
  issues,
  approvalOf,
  onChanged,
}: IssueSelectionPanelProps) => {
  const [only] = issues;
  if (only === undefined) return <PickIssueEmpty />;
  if (issues.length === 1)
    return (
      <IssuePanel
        key={only.goodsIssueId}
        issue={only}
        onChanged={onChanged}
      />
    );
  return <BatchPostPanel issues={issues} approvalOf={approvalOf} onChanged={onChanged} />;
};
