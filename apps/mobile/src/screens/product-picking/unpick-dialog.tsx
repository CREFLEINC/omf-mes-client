import { Radio, RadioGroup, TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import {
  DEFAULT_UNPICK_REASON,
  UNPICK_REASONS,
  replaceEffect,
  unpickReasonProblem,
  type ShipmentRequestLine,
  type ShipmentRequestLot,
  type UnpickReasonCode,
} from './picking';

const t = messages.productPicking;
const OTHER_TEXT_ID = 'picking-unpick-other';

interface UnpickDialogProps {
  lot: ShipmentRequestLot;
  line: ShipmentRequestLine;
  uom: string;
  onCancel: () => void;
  onProceed: (reasonCode: UnpickReasonCode, reasonText: string) => void;
}

/**
 * 피킹 빼기 확인 창(omf-all-around#403). 무엇이 빠지는지와 사유 — 「잘못 스캔」이 미리 골라져 있어 바꿀 때만 누른다
 * (사용자 결정 2026-12-03). 기타만 글을 받고, 글이 비면 [빼기]가 잠긴다.
 */
export const UnpickDialog = ({ lot, line, uom, onCancel, onProceed }: UnpickDialogProps) => {
  const [reasonCode, setReasonCode] = useState<UnpickReasonCode>(DEFAULT_UNPICK_REASON);
  const [reasonText, setReasonText] = useState('');
  const effect = replaceEffect(line, lot);
  const problem = unpickReasonProblem(reasonCode, reasonText);

  return (
    <ConfirmDialog
      open
      title={t.unpick.confirmTitle(lot.lotNo)}
      cancelLabel={t.unpick.cancel}
      proceedLabel={t.unpick.proceed}
      proceedDisabled={problem !== null}
      proceedDescribedBy={problem === null ? undefined : OTHER_TEXT_ID}
      onCancel={onCancel}
      onProceed={() => {
        if (problem === null) onProceed(reasonCode, reasonCode === 'OTHER' ? reasonText : '');
      }}
    >
      <ul className="picking__effects">
        <li>
          {t.unpick.effectPicked(
            String(lot.pickedQty),
            uom,
            line.lineNo,
            String(effect.before),
            String(effect.after),
          )}
        </li>
        <li>{t.unpick.effectStock}</li>
        {effect.receive > 0 ? (
          <li>{t.unpick.effectReceive(line.lineNo, String(effect.receive), uom)}</li>
        ) : null}
      </ul>
      <div className="picking-unpick__reasons">
        <span id="picking-unpick-reason-label" className="picking-unpick__label">
          {t.unpick.reasonLabel}
        </span>
        <RadioGroup
          name="picking-unpick-reason"
          aria-labelledby="picking-unpick-reason-label"
          value={reasonCode}
          onChange={(value) => {
            setReasonCode(value as UnpickReasonCode);
          }}
        >
          {UNPICK_REASONS.map((code) => (
            <Radio key={code} value={code}>
              {t.unpick.reasons[code]}
            </Radio>
          ))}
        </RadioGroup>
        {reasonCode === 'OTHER' ? (
          <TextArea
            id={OTHER_TEXT_ID}
            label={t.unpick.otherLabel}
            size="lg"
            fullWidth
            rows={2}
            autoFocus
            value={reasonText}
            onChange={(event) => {
              setReasonText(event.target.value);
            }}
            error={
              problem === 'tooLong'
                ? t.unpick.tooLong
                : problem === 'required' && reasonText !== ''
                  ? t.unpick.otherRequired
                  : undefined
            }
            helperText={problem === 'required' && reasonText === '' ? t.unpick.otherRequired : undefined}
          />
        ) : null}
      </div>
    </ConfirmDialog>
  );
};
