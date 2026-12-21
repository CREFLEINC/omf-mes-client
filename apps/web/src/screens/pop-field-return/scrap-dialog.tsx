import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import {
  PuButton,
  PuDialog,
  PuInput,
  PuKeypad,
  PuNote,
  applyKeypadKey,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { lotTailOf, type LeftoverLot } from './leftover';
import { parseReturnQty } from './lines';
import { useScrapCreate } from './mutations';
import { useScrapReasons, type ScrapReason } from './queries';
import { fieldReturnErrorText } from './screen';

const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export interface ScrapRecord {
  adjustmentId: number;
  lotId: number;
  qty: number;
  reasonCode: string;
  reasonName: string;
}

export const reasonNameOf = (
  record: ScrapRecord,
  reasons: readonly ScrapReason[] | undefined,
): string =>
  reasons?.find((reason) => reason.code === record.reasonCode)?.name ?? record.reasonName;

export const ScrapDialog = ({
  workOrderId,
  workerNo,
  canSubmit,
  lot,
  leftQty,
  onClose,
  onDone,
}: {
  workOrderId: number;
  workerNo: string | null;
  canSubmit: boolean;
  lot: LeftoverLot;
  leftQty: number;
  onClose: () => void;
  onDone: (record: ScrapRecord) => void;
}) => {
  const s = words().scrap;
  const left = words().leftover.left;
  const reasons = useScrapReasons(true);
  const create = useScrapCreate();
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const busy = create.isPending;
  const tail = lotTailOf(lot.lotNo);

  const submit = async (): Promise<void> => {
    if (busy || workerNo === null || !canSubmit) return;
    if (reasonCode === null) {
      setError(s.needReason);
      return;
    }
    const qty = parseReturnQty(qtyText);
    if (qty === null) {
      setError(s.needQty);
      return;
    }
    if (qty > leftQty) {
      setError(s.over(qtyFormat.format(leftQty)));
      return;
    }
    setError(null);
    try {
      const saved = await create.mutateAsync({
        workOrderId,
        lotId: lot.lotId,
        qty,
        reasonCode,
        workerNo,
      });
      onDone({
        adjustmentId: saved.adjustmentId,
        lotId: lot.lotId,
        qty,
        reasonCode,
        reasonName:
          reasons.data?.find((reason) => reason.code === reasonCode)?.name ??
          saved.reasonName ??
          reasonCode,
      });
    } catch (cause) {
      setError(fieldReturnErrorText(cause, s.failed));
    }
  };

  const pressQtyKey = (key: PuKey): void => {
    setQtyText((text) => applyKeypadKey(text, key, { decimal: true }));
    setError(null);
  };
  const clearQty = (): void => {
    setQtyText('');
  };

  return (
    <PuDialog
      title={s.title}
      onClose={() => {
        if (!busy) onClose();
      }}
      keyboard={
        <div
          className="pu-stack"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
        >
          <PuKeypad
            targetLabel={s.qty}
            decimal
            disabled={busy}
            onKey={pressQtyKey}
            onClearAll={clearQty}
          />
        </div>
      }
      footer={
        <>
          <PuButton disabled={busy} onClick={onClose}>
            {s.close}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={busy || workerNo === null || !canSubmit}
            aria-busy={busy || undefined}
            onClick={() => {
              void submit();
            }}
          >
            {busy ? s.submitting : s.submit}
          </PuButton>
        </>
      }
    >
      <div className="plm-scrap-dialog">
        <div className="plm-scrap-lot">
          <span className="plm-name">
            <b>{lot.itemName}</b>
            <span className="plm-lot" title={lot.lotNo}>
              <span className="plm-lot-head">{lot.lotNo.slice(0, -tail.length)}</span>
              <span className="plm-lot-end">{tail}</span>
            </span>
          </span>
          <span className="plm-left">
            <span>{left}</span>
            <b>
              {qtyFormat.format(leftQty)} <small>{lot.uomCode}</small>
            </b>
          </span>
        </div>
        {error !== null && <PuNote tone="bad">{error}</PuNote>}
        <span className="pu-label" id="plm-scrap-reason">
          {s.reason}
        </span>
        {reasons.isPending ? (
          <PuNote live>{s.reasonsLoading}</PuNote>
        ) : reasons.isError ? (
          <PuNote tone="bad">{s.reasonsFailed}</PuNote>
        ) : reasons.data.length === 0 ? (
          <PuNote tone="warn">{s.reasonsEmpty}</PuNote>
        ) : (
          <div className="plm-scrap-reasons" role="group" aria-labelledby="plm-scrap-reason">
            {reasons.data.map((reason) => (
              <button
                key={reason.code}
                type="button"
                className="plm-reason"
                aria-pressed={reason.code === reasonCode}
                disabled={busy}
                onClick={() => {
                  setReasonCode(reason.code);
                  setError(null);
                }}
              >
                {reason.name}
              </button>
            ))}
          </div>
        )}
        <span className="pu-label">{s.qty}</span>
        <span className="plm-cell">
          <PuInput
            value={qtyText}
            aria-label={s.qtyOf(lot.itemName)}
            numeric
            target
            need={qtyText === ''}
            {...puPadInputProps({ onKey: pressQtyKey, onClearAll: clearQty })}
            disabled={busy}
          />
          <span className="pu-unit">{lot.uomCode}</span>
        </span>
      </div>
    </PuDialog>
  );
};
