import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DoneMessage } from './done-message';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import type { IssueView } from './types';

const t = messages.disposalIssue;

export const describeIssueDestination = (
  issue: Pick<IssueView, 'destinationTypeCode' | 'destinationId'>,
  partners: ReferenceSource,
): string => {
  if (issue.destinationTypeCode === null && issue.destinationId === null) {
    return t.values.selfDisposal;
  }

  return describeReference(toReference(partners, issue.destinationId));
};

export interface PostPaneProps {
  isDone: boolean;
  blockReason: string | null;
  destination: string;
  isLocked: boolean;
  onOpenConfirm: () => void;
}

export const PostPane = ({
  isDone,
  blockReason,
  destination,
  isLocked,
  onOpenConfirm,
}: PostPaneProps) => {
  const paneId = useId();
  const blockReasonId = `${paneId}-block`;
  const lockedReasonId = `${paneId}-locked`;

  const reasonId = isLocked ? lockedReasonId : blockReasonId;
  const reasonText = isLocked ? t.actionReasons.postLocked : blockReason;

  if (isDone) {
    return (
      <section className="pane disposal-issue-done" aria-label={t.post.label}>
        <div className="disposal-issue-done-head">
          <h3 className="pane-title">{t.post.doneTitle}</h3>
          <DoneMessage text={t.post.done} />
        </div>
        <dl className="disposal-issue-done-destination">
          <dt>{t.post.destinationLabel}</dt>
          <dd>{destination}</dd>
        </dl>
      </section>
    );
  }

  return (
    <section className="pane disposal-issue-post" aria-label={t.post.label}>
      <dl className="filter-bar">
        <div className="field-cell">
          <dt className="field-label">{t.post.destinationLabel}</dt>
          <dd>{destination}</dd>
        </div>
      </dl>

      <div className="form-actions">
        <div className="field-cell">
          <Button
            disabled={blockReason !== null || isLocked}
            loading={isLocked}
            aria-describedby={reasonText === null ? undefined : reasonId}
            onClick={onOpenConfirm}
          >
            {t.actions.postIssue}
          </Button>
          {reasonText !== null && (
            <span id={reasonId} className={isLocked ? 'visually-hidden' : 'field-note'}>
              {reasonText}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
