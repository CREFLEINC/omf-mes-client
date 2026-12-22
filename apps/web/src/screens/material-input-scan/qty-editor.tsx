import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { applyKeypadKey, PuBigQty, PuKeypad, PuSection } from '../../patterns/pop-uniform';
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
  itemName: string;
  qty: string;
  uom: string;
  decimalScale: number;
  onQtyChange: (lotId: number, value: string) => void;
  extraError?: string;
}

export const QtySection = ({
  lot,
  itemName,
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
      title={t.qty.title}
      labelId={titleId}
      meta={isOn ? itemName : undefined}
      className="pu-pad"
    >
      <PuBigQty
        target={isOn}
        need={error !== undefined}
        disabled={!isOn}
        aria-label={lot === null ? t.qty.title : t.scanned.qtyLabel(lot.lotNo)}
        aria-describedby={error === undefined ? undefined : errorId}
        placeholder="0"
        value={value}
        inputMode="decimal"
        autoComplete="off"
        unit={uom}
        onChange={(event) => {
          if (lot !== null) onQtyChange(lot.lotId, event.target.value);
        }}
      />
      <PuKeypad
        targetLabel={!isOn ? null : error === undefined ? '' : <span id={errorId}>{error}</span>}
        showTarget={error !== undefined}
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
