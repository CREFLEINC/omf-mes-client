import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import {
  PuButton,
  PuDialog,
  PuField,
  PuInput,
  PuNote,
  PuTextKeyboard,
  PuTiles,
} from '../../patterns/pop-uniform';
import { toOffsetDateTime } from './post-request';
import { useCancelConsumption, type CancelReasonCode, type RecordedItem } from './queries';

const t = messages.materialInputScan.cancelInput;

const REASONS: readonly CancelReasonCode[] = ['WRONG_LOT', 'WRONG_QTY', 'OTHER'];

export interface CancelInputDialogProps {
  workOrderId: number;
  workerNo: string;
  itemName: string;
  lotNo: string;
  record: RecordedItem;
  timeOf: (iso: string) => string;
  qtyWithUnit: (qty: number, uomId: number) => string;
  isOnline: boolean;
  onCancelled: (record: RecordedItem) => void;
  onClose: () => void;
}

export const CancelInputDialog = ({
  workOrderId,
  workerNo,
  itemName,
  lotNo,
  record,
  timeOf,
  qtyWithUnit,
  isOnline,
  onCancelled,
  onClose,
}: CancelInputDialogProps) => {
  const [reason, setReason] = useState<CancelReasonCode | null>(null);
  const [remarks, setRemarks] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const remarksId = useId();
  const cancel = useCancelConsumption();

  const isOther = reason === 'OTHER';
  const remarksMissing = isOther && remarks.trim() === '';
  const canSubmit = isOnline && reason !== null && !remarksMissing && !cancel.isPending;
  const failure = cancel.error === null ? null : toApiError(cancel.error);
  const failureText = failure === null ? null : (serverReasonOf(failure) ?? t.failed);
  const showKeyboard = keyboardOpen && isOther;

  const submit = (): void => {
    if (!canSubmit || reason === null) return;
    cancel.mutate(
      {
        workOrderId,
        materialConsumptionId: record.materialConsumptionId,
        reasonCode: reason,
        remarks: isOther ? remarks.trim() : null,
        workerNo,
        occurredAt: toOffsetDateTime(new Date()),
      },
      {
        onSuccess: () => {
          onCancelled(record);
        },
      },
    );
  };

  return (
    <PuDialog
      title={t.title}
      onClose={onClose}
      keyboard={
        isOther ? (
          showKeyboard ? (
            <div className="pu-stack" role="group" aria-label={t.remarks}>
              <div className="pu-keypad-head">
                <span className="pu-keypad-target">
                  <b>{t.remarks}</b>
                </span>
              </div>
              <PuTextKeyboard value={remarks} onChange={setRemarks} initialMode="ko" />
            </div>
          ) : null
        ) : undefined
      }
      footer={
        <>
          <PuButton disabled={cancel.isPending} onClick={onClose}>
            {t.close}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={!canSubmit}
            aria-busy={cancel.isPending || undefined}
            onClick={submit}
          >
            {t.submit}
          </PuButton>
        </>
      }
    >
      <p className="pu-dialog-text">{t.scope(itemName, lotNo)}</p>
      {!isOnline && <PuNote tone="warn">{t.offline}</PuNote>}
      {failureText !== null && <PuNote tone="bad">{failureText}</PuNote>}
      <dl className="pu-kv">
        <dt>{t.record}</dt>
        <dd>{t.recordLabel(timeOf(record.occurredAt), qtyWithUnit(record.qty, record.uomId))}</dd>
      </dl>
      <PuField label={t.reason} required>
        <PuTiles
          label={t.reason}
          cols={REASONS.length}
          options={REASONS.map((code) => ({ value: code, label: t.reasons[code] }))}
          value={reason}
          disabled={cancel.isPending}
          onChange={setReason}
        />
      </PuField>
      {isOther && (
        <PuField label={t.remarks} required htmlFor={remarksId}>
          <PuInput
            id={remarksId}
            value={remarks}
            autoComplete="off"
            placeholder={t.remarksPlaceholder}
            need={remarksMissing}
            target={showKeyboard}
            disabled={cancel.isPending}
            onFocus={() => {
              setKeyboardOpen(true);
            }}
            onBlur={() => {
              setKeyboardOpen(false);
            }}
            onChange={(event) => {
              setRemarks(event.target.value);
            }}
          />
        </PuField>
      )}
      <PuNote>{t.hint}</PuNote>
    </PuDialog>
  );
};
