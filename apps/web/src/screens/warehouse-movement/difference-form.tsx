import type { MovementResolutionCode, WarehouseMovementDocument } from '@omf-mes/api-client';
import { Button, Radio, RadioGroup, TextArea, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatBaseQty } from '../../patterns/package-qty';
import {
  toBusinessDate,
  toOccurredAt,
} from '../material-issue-request/material-issue-request-body';
import { useResolveDifference } from './queries';

const t = messages.warehouseMovement.resolve;

const REASON_MAX = 500;

const CHOICES: readonly MovementResolutionCode[] = ['LOST', 'RETURN_TO_SENDER'];

export interface DifferenceFormProps {
  document: WarehouseMovementDocument;
  uomCode: string;
}

export const DifferenceForm = ({ document, uomCode }: DifferenceFormProps) => {
  const toast = useToast();
  const name = useId();
  const reasonId = useId();
  const choiceErrorId = useId();
  const [choice, setChoice] = useState<MovementResolutionCode | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const trimmed = reason.trim();
  const resolve = useResolveDifference((result) =>
    toast.show({
      variant: 'success',
      description:
        result.approvalRequestNo === null
          ? t.doneWithoutApproval
          : t.done(result.approvalRequestNo),
    }),
  );

  return (
    <section className="movement-resolve">
      <h3 className="subsection-title">
        {document.openDifferenceQty > 0
          ? t.title(formatBaseQty(document.openDifferenceQty, uomCode))
          : t.pendingTitle}
      </h3>
      <p className="field-note movement-note">
        {document.differenceReasonName === null
          ? t.sourceNoReason(document.documentNo)
          : t.source(document.documentNo, document.differenceReasonName)}
      </p>
      {document.approvalPending ? (
        <p>{t.pending}</p>
      ) : (
        <>
          {resolve.error !== null && <SaveErrorBanner error={resolve.error} />}
          <RadioGroup
            name={name}
            aria-label={t.label}
            aria-describedby={tried && choice === null ? choiceErrorId : undefined}
            value={choice ?? ''}
            onChange={(value) =>
              setChoice(CHOICES.find((candidate) => candidate === value) ?? null)
            }
          >
            {CHOICES.map((value) => (
              <Radio key={value} value={value}>
                {t[value]}
              </Radio>
            ))}
          </RadioGroup>
          {tried && choice === null ? (
            <span id={choiceErrorId} className="field-error" role="alert">
              {t.choiceRequired}
            </span>
          ) : null}
          <label htmlFor={reasonId} className="movement-reason-label">
            {t.reason}
          </label>
          <TextArea
            id={reasonId}
            placeholder={t.reasonPlaceholder}
            value={reason}
            required
            fullWidth
            rows={2}
            maxLength={REASON_MAX}
            error={tried && trimmed === '' ? t.reasonRequired : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="movement-resolve-actions">
            <Button
              size="sm"
              loading={resolve.isSaving}
              onClick={() => {
                setTried(true);
                if (choice === null || trimmed === '') return;
                const now = new Date();
                resolve.write({
                  documentTypeCode: document.documentTypeCode,
                  documentLineId: document.documentLineId,
                  versionNo: document.versionNo,
                  resolutionCode: choice,
                  qty: document.openDifferenceQty,
                  reason: trimmed,
                  businessDate: toBusinessDate(now),
                  occurredAt: toOccurredAt(now),
                });
              }}
            >
              {t.submit}
            </Button>
          </div>
        </>
      )}
    </section>
  );
};
