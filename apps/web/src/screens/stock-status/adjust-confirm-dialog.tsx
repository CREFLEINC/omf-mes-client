import { Button, Dialog, TextArea } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { DateTimeField } from '../../patterns/date-time-field';

import {
  seedPostDraft,
  toPostRequest,
  validatePostDraft,
  type PostDraft,
} from '../stock-adjust/post-request';
import { FieldLabel } from '../stock-adjust/field-label';
import { readReason } from '../stock-adjust/reason-draft';

const t = messages.stockStatus.adjust.confirm;

type PostRequest = components['schemas']['PostRequest'];

export type ConfirmKind = 'submit' | 'resubmit' | 'post' | 'postApproved';

export type ConfirmPayload =
  { kind: 'submit'; reason: string } | { kind: 'post'; post: PostRequest };

export interface AdjustConfirmDialogProps {
  kind: ConfirmKind;
  adjustmentNo: string | null;
  isSaving: boolean;
  banner?: ReactNode;
  onConfirm: (payload: ConfirmPayload) => void;
  onClose: () => void;
}

const titleOf = (kind: ConfirmKind): string =>
  kind === 'post' ? t.postTitle : kind === 'postApproved' ? t.postApprovedTitle : t.submitTitle;

const questionOf = (kind: ConfirmKind, isExisting: boolean): string =>
  kind === 'submit'
    ? t.submitQuestion
    : kind === 'resubmit'
      ? t.resubmitQuestion
      : kind === 'post'
        ? isExisting
          ? t.postExistingQuestion
          : t.postQuestion
        : t.postApprovedQuestion;

export const AdjustConfirmDialog = ({
  kind,
  adjustmentNo,
  isSaving,
  banner,
  onConfirm,
  onClose,
}: AdjustConfirmDialogProps) => {
  const isSubmit = kind === 'submit' || kind === 'resubmit';
  const dateId = useId();
  const dateErrorId = useId();
  const occurredErrorId = useId();
  const [reason, setReason] = useState('');
  const [post, setPost] = useState<PostDraft>(() => seedPostDraft(new Date()));
  const [showError, setShowError] = useState(false);
  const reasonState = readReason(reason);
  const postErrors = validatePostDraft(post);
  const isReasonMissing = isSubmit && reasonState.kind !== 'ready';

  const confirm = (): void => {
    setShowError(true);

    if (isSubmit) {
      if (reasonState.kind === 'ready') onConfirm({ kind: 'submit', reason: reasonState.reason });
      return;
    }

    const request = toPostRequest(post);

    if (request !== null) onConfirm({ kind: 'post', post: request });
  };

  return (
    <Dialog
      className={isSubmit ? 'dialog-icon-send' : 'dialog-icon-check'}
      open
      onClose={() => {
        if (!isSaving) onClose();
      }}
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={titleOf(kind)}
      footer={
        <div className="confirm-foot">
          <span />
          <span className="confirm-foot-actions">
            <Button
              variant="outlined"
              className="app-button-neutral"
              disabled={isSaving}
              onClick={onClose}
            >
              {t.back}
            </Button>
            <Button loading={isSaving} disabled={isSaving || isReasonMissing} onClick={confirm}>
              {isSubmit ? t.confirmSubmit : t.confirmPost}
            </Button>
          </span>
        </div>
      }
    >
      {banner}
      {adjustmentNo !== null && <p className="stock-adjust-confirm-no">{adjustmentNo}</p>}
      <p className="stock-adjust-confirm-question">{questionOf(kind, adjustmentNo !== null)}</p>

      {isSubmit ? (
        <TextArea
          label={t.reason}
          required
          fullWidth
          value={reason}
          placeholder={t.reasonPlaceholder}
          error={showError && reasonState.kind === 'empty' ? t.reasonRequired : undefined}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      ) : (
        <div className="form-grid stock-adjust-post-form">
          <div className="field-cell">
            <FieldLabel htmlFor={dateId} label={t.businessDate} required />
            <DatePicker
              id={dateId}
              mode="single"
              placeholder={messages.common.selectDate}
              value={post.businessDate === '' ? null : post.businessDate}
              invalid={showError && postErrors.businessDate !== undefined}
              aria-required
              aria-describedby={
                showError && postErrors.businessDate !== undefined ? dateErrorId : undefined
              }
              onChange={(value) => {
                setPost((current) => ({ ...current, businessDate: value }));
              }}
            />
            {showError && postErrors.businessDate !== undefined && (
              <span id={dateErrorId} className="field-error">
                {postErrors.businessDate}
              </span>
            )}
          </div>
          <div className="field-cell">
            <DateTimeField
              label={t.occurredAt}
              required
              timePicker
              value={post.occurredAtLocal}
              invalid={showError && postErrors.occurredAt !== undefined}
              aria-describedby={
                showError && postErrors.occurredAt !== undefined ? occurredErrorId : undefined
              }
              onChange={(value) => {
                setPost((current) => ({ ...current, occurredAtLocal: value }));
              }}
            />
            {showError && postErrors.occurredAt !== undefined && (
              <span id={occurredErrorId} className="field-error">
                {postErrors.occurredAt}
              </span>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
};
