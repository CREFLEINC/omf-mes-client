import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { applyKeypadKey, PuInput, PuKeypad, PuSection, PuUnit } from '../../patterns/pop-uniform';
import { validateQty } from './input-qty';

const t = messages.materialInputScan;

const qtyError = (draft: string): string | undefined => {
  const problem = validateQty(draft);
  if (problem === null || problem === 'empty') return undefined;
  if (problem === 'format' && /^\d+\.$/.test(draft.trim())) return undefined;

  return t.scanned.qtyProblems[problem];
};

export interface QtySectionProps {
  lot: { lotId: number; lotNo: string } | null;
  qty: string;
  uom: string;
  decimalScale: number;
  onQtyChange: (lotId: number, value: string) => void;
  extraError?: string;
}

export const QtySection = ({
  lot,
  qty,
  uom,
  decimalScale,
  onQtyChange,
  extraError,
}: QtySectionProps) => {
  const titleId = useId();
  const errorId = useId();
  const isOn = lot !== null;
  const value = isOn ? qty : '';
  const error = isOn ? (qtyError(value) ?? extraError) : undefined;
  const isDecimal = decimalScale > 0;

  return (
    <PuSection
      title={
        <>
          {t.qty.title}
          <span className="req" aria-hidden>
            {' *'}
          </span>
        </>
      }
      labelId={titleId}
      meta={uom === '' ? undefined : <span className="pu-help">{t.qty.unit(uom)}</span>}
      split
      className="mi-qty"
      bodyClassName="mi-qty-body"
    >
      <div className="mi-qty-top">
        <div className="pu-row">
          <PuInput
            numeric
            target={isOn}
            need={error !== undefined}
            disabled={!isOn}
            aria-label={lot === null ? t.qty.title : t.scanned.qtyLabel(lot.lotNo)}
            aria-describedby={error === undefined ? undefined : errorId}
            placeholder="0"
            value={value}
            inputMode="decimal"
            autoComplete="off"
            onChange={(event) => {
              if (lot !== null) onQtyChange(lot.lotId, event.target.value);
            }}
          />
          <PuUnit>{uom === '' ? '—' : uom}</PuUnit>
        </div>
      </div>
      <PuKeypad
        targetLabel={
          !isOn ? null : error === undefined ? t.qty.title : <span id={errorId}>{error}</span>
        }
        decimal={isDecimal}
        disabled={!isOn}
        onKey={(key) => {
          if (lot !== null)
            onQtyChange(
              lot.lotId,
              applyKeypadKey(qty, key, { decimal: isDecimal, maxDecimals: decimalScale }),
            );
        }}
        onClearAll={() => {
          if (lot !== null) onQtyChange(lot.lotId, '');
        }}
      />
    </PuSection>
  );
};
