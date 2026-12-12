import {
  AlertBanner,
  Button,
  Dialog,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type JSX } from 'react';

import { InfoFacts, type InfoFact } from '../../patterns/info-facts';
import { useWipAdjustReasonOptions } from './options';
import { withUom } from './uoms';
import { useWipAdjustMutation } from './wip-mutations';

const t = messages.lotStatusHistory.detail.wipAdjust;
const MEMO_MAX_LENGTH = 500;
const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export type WipAdjustDirection = 'decrease' | 'increase';

export const parseWipAdjustQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
};

export const wipAdjustLimitOf = (
  direction: WipAdjustDirection,
  remainingQty: number,
  adjustedQty: number,
): number => (direction === 'decrease' ? remainingQty : Math.max(0, -adjustedQty));

const serverText = (error: ApiError): string => {
  const text =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors
          .map((item) => item.message)
          .filter((message) => message !== '')
          .join(' ')
      : error.kind === 'network'
        ? ''
        : (error.message ?? '');
  return text.trim() === '' ? t.failed : text;
};

export interface WipAdjustDialogProps {
  lotId: number;
  lotNo: string;
  remainingQty: number;
  adjustedQty: number;
  uomCode: string | null;
  onClose: () => void;
}

export const WipAdjustDialog = ({
  lotId,
  lotNo,
  remainingQty,
  adjustedQty,
  uomCode,
  onClose,
}: WipAdjustDialogProps): JSX.Element => {
  const toast = useToast();
  const reasons = useWipAdjustReasonOptions();
  const activeReasons = (reasons.data?.items ?? []).filter((item) => item.isActive);
  const [direction, setDirection] = useState<WipAdjustDirection>('decrease');
  const [chosenReason, setReason] = useState<string | null>(null);
  const [qty, setQty] = useState('');
  const [memo, setMemo] = useState('');
  const noteId = useId();
  const reasonCode = chosenReason ?? activeReasons[0]?.code ?? null;
  const unit = (value: number): string => withUom(QTY_FORMAT.format(value), uomCode);

  const create = useWipAdjustMutation({
    lotId,
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.saved(lotNo) });
      onClose();
    },
  });

  const parsedQty = parseWipAdjustQty(qty);
  const limit = wipAdjustLimitOf(direction, remainingQty, adjustedQty);
  const overText =
    parsedQty !== null && parsedQty > limit
      ? direction === 'decrease'
        ? t.overRemaining(QTY_FORMAT.format(limit))
        : t.overIncrease(QTY_FORMAT.format(limit))
      : null;
  const trimmedMemo = memo.trim();
  const memoTooLong = trimmedMemo.length > MEMO_MAX_LENGTH ? t.memoTooLong : null;
  const blocked =
    parsedQty === null || overText !== null || reasonCode === null || memoTooLong !== null;

  const submit = (): void => {
    if (blocked || create.isSaving || parsedQty === null || reasonCode === null) return;
    create.write({
      adjustQty: direction === 'decrease' ? -parsedQty : parsedQty,
      reasonCode,
      ...(trimmedMemo === '' ? {} : { memo: trimmedMemo }),
    });
  };

  const facts: InfoFact[] = [
    { label: t.lot, value: lotNo, isKey: true },
    { label: t.remaining, value: unit(remainingQty) },
  ];

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      size="md"
      title={t.title}
      closeOnBackdropClick={false}
      onClose={() => {
        if (!create.isSaving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={create.isSaving} onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            aria-describedby={overText !== null ? noteId : undefined}
            disabled={blocked || create.isSaving}
            loading={create.isSaving}
            onClick={submit}
          >
            {t.submit}
          </Button>
        </>
      }
    >
      <div className="lot-detail-wip-adjust">
        {create.error !== null && (
          <AlertBanner variant="error">{serverText(create.error)}</AlertBanner>
        )}
        <InfoFacts rows={[facts]} />
        <RadioGroup
          name="lot-wip-adjust-direction"
          aria-label={t.direction}
          value={direction}
          onChange={(value) => {
            setDirection(value === 'increase' ? 'increase' : 'decrease');
            create.clearFieldError('adjustQty');
          }}
        >
          <Radio value="decrease">{t.decrease}</Radio>
          <Radio value="increase">{t.increase}</Radio>
        </RadioGroup>
        {reasons.isPending ? (
          <p role="status" className="field-note">
            {t.reasonsLoading}
          </p>
        ) : reasons.isError ? (
          <AlertBanner variant="error">{t.reasonsFailed}</AlertBanner>
        ) : (
          <RadioGroup
            name="lot-wip-adjust-reason"
            aria-label={t.reason}
            value={reasonCode ?? ''}
            onChange={(value) => {
              setReason(value);
              create.clearFieldError('reasonCode');
            }}
          >
            {activeReasons.map((item) => (
              <Radio key={item.code} value={item.code}>
                {item.label}
              </Radio>
            ))}
          </RadioGroup>
        )}
        {create.fieldErrors.reasonCode !== undefined && (
          <p className="field-note">{create.fieldErrors.reasonCode}</p>
        )}
        <TextField
          label={t.qty(uomCode ?? '')}
          required
          fullWidth
          inputMode="decimal"
          className="lot-detail-wip-adjust-qty"
          value={qty}
          error={create.fieldErrors.adjustQty ?? overText ?? undefined}
          helperText={
            direction === 'decrease'
              ? t.decreaseHint(unit(remainingQty))
              : t.increaseHint(QTY_FORMAT.format(limit))
          }
          onChange={(event) => {
            setQty(event.target.value);
            create.clearFieldError('adjustQty');
          }}
        />
        {overText !== null && (
          <span className="visually-hidden" id={noteId}>
            {overText}
          </span>
        )}
        <TextArea
          label={t.memo}
          fullWidth
          rows={2}
          maxLength={MEMO_MAX_LENGTH}
          value={memo}
          error={create.fieldErrors.memo ?? memoTooLong ?? undefined}
          helperText={t.memoHint}
          onChange={(event) => {
            setMemo(event.target.value);
            create.clearFieldError('memo');
          }}
        />
        <p className="field-note">{t.note}</p>
      </div>
    </Dialog>
  );
};
