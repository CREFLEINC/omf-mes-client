import { AlertBanner, Button, Dialog, Icon, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { apiErrorText } from './error-text';
import { IssuePanel, PickIssueEmpty, type ReRequestTarget } from './issue-panel';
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

/** 여러 전표 [기타출고 처리] 확인 창 — 전표마다 모든 LOT · 수량. */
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

interface BatchPostPanelProps {
  issues: readonly IssueRow[];
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  onChanged: () => void;
}

/** 전표 여럿을 고르면 — 승인이 끝난 출고 전 전표만 골라 한 번에 기타출고한다(omf-all-around#395). */
const BatchPostPanel = ({ issues, approvalOf, onChanged }: BatchPostPanelProps) => {
  const toast = useToast();
  const batch = useDisposalBatchPost();
  const [isConfirming, setIsConfirming] = useState(false);

  const postable = issues.filter((row) => issueStateOf(row, approvalOf(row)) === 'approved');
  const excluded = issues.length - postable.length;
  const failed = (batch.outcomes ?? []).filter((outcome) => outcome.error !== null);
  /* 다시 보낼 것 — 실패한 전표 중 지금도 고른 상태인 것. */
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
          title={t.batchPost.summary(
            (batch.outcomes?.length ?? 0) - failed.length,
            failed.length,
          )}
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
  /** 고른 전표들(표 순서). */
  issues: readonly IssueRow[];
  approvalOf: (row: IssueRow) => ApprovalStatusQuery | null;
  onChanged: () => void;
  /** 반려된 전표 하나를 골랐을 때 [폐기 요청] — 그 전표의 판정으로 요청 창을 연다. 주면 단추를 세운다. */
  onRequest?: (target: ReRequestTarget) => void;
}

/**
 * 표에서 고른 전표에 따른 오른쪽 칸(omf-all-around#395) — 없으면 고르라는 안내, 하나면 그 전표의 결재 진행 · 다음 단추,
 * 여럿이면 한꺼번에 기타출고. 「폐기」 탭과 [일괄 폐기] 팝업이 같은 부품을 쓴다.
 */
export const IssueSelectionPanel = ({
  issues,
  approvalOf,
  onChanged,
  onRequest,
}: IssueSelectionPanelProps) => {
  const [only] = issues;
  if (only === undefined) return <PickIssueEmpty />;
  if (issues.length === 1)
    return (
      <IssuePanel
        issue={only}
        onChanged={onChanged}
        {...(onRequest === undefined ? {} : { onRequest })}
      />
    );
  return <BatchPostPanel issues={issues} approvalOf={approvalOf} onChanged={onChanged} />;
};
