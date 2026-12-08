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
  /** 「품목 이름」 — 창 머리 한 줄과 완료 알림에 쓴다. */
  itemName: string;
  lotNo: string;
  /** 고른 LOT 의 «전송된» 투입(서버 기록). 시각 순. */
  records: readonly RecordedItem[];
  /** 기록 한 건의 「HH:mm」 꼴 시각. */
  timeOf: (iso: string) => string;
  /** 수량 + 단위 글. */
  qtyWithUnit: (qty: number, uomId: number) => string;
  isOnline: boolean;
  onCancelled: (record: RecordedItem) => void;
  onClose: () => void;
}

/**
 * 보낸 투입 취소 창(omf-all-around#479). 취소할 투입 한 건과 사유를 골라 [투입 취소]. 기타는 내용이 필수다.
 * ⛔ 취소 가능 여부(작업 중 · 실적 전 · 최종 마감 전)는 서버가 판정한다 — 거절 문구를 창 안에 그대로 보인다.
 */
export const CancelInputDialog = ({
  workOrderId,
  workerNo,
  itemName,
  lotNo,
  records,
  timeOf,
  qtyWithUnit,
  isOnline,
  onCancelled,
  onClose,
}: CancelInputDialogProps) => {
  const [pickedId, setPickedId] = useState<number | null>(
    records.length === 1 ? (records[0]?.materialConsumptionId ?? null) : null,
  );
  const [reason, setReason] = useState<CancelReasonCode | null>(null);
  const [remarks, setRemarks] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const remarksId = useId();
  const cancel = useCancelConsumption();

  const picked = records.find((record) => record.materialConsumptionId === pickedId) ?? null;
  const isOther = reason === 'OTHER';
  const remarksMissing = isOther && remarks.trim() === '';
  const canSubmit =
    isOnline && picked !== null && reason !== null && !remarksMissing && !cancel.isPending;
  const failure = cancel.error === null ? null : toApiError(cancel.error);
  const failureText = failure === null ? null : (serverReasonOf(failure) ?? t.failed);
  const showKeyboard = keyboardOpen && isOther;

  const submit = (): void => {
    if (!canSubmit || picked === null || reason === null) return;
    cancel.mutate(
      {
        workOrderId,
        materialConsumptionId: picked.materialConsumptionId,
        reasonCode: reason,
        remarks: isOther ? remarks.trim() : null,
        workerNo,
        occurredAt: toOffsetDateTime(new Date()),
      },
      {
        onSuccess: () => {
          onCancelled(picked);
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
      <PuField label={t.record} required>
        <PuTiles
          label={t.record}
          cols={Math.min(3, Math.max(1, records.length))}
          options={records.map((record) => ({
            value: String(record.materialConsumptionId),
            label: t.recordLabel(timeOf(record.occurredAt), qtyWithUnit(record.qty, record.uomId)),
          }))}
          value={pickedId === null ? null : String(pickedId)}
          disabled={cancel.isPending}
          onChange={(value) => {
            setPickedId(Number(value));
          }}
        />
      </PuField>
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
