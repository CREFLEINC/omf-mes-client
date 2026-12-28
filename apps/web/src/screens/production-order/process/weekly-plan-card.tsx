import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../../patterns/cut-hint';
import { FitLine } from '../../../patterns/fit-line';

const TAIL_LENGTH = 5;

export const codeTail = (code: string): string =>
  code.length <= TAIL_LENGTH + 2 ? code : `…${code.slice(-TAIL_LENGTH)}`;

export const WeeklyPlanCard = ({
  itemCode,
  itemName,
  showItem = true,
  quantity,
  unit,
  confirmed,
  other = false,
  selected,
  label,
  controls,
  sequence,
  over = false,
  onSelect,
}: {
  planNo: string;
  orderNo?: string;
  itemCode?: string;
  itemName?: string;
  showItem?: boolean;
  quantity: string;
  unit?: string;
  confirmed: boolean;
  other?: boolean;
  selected: boolean;
  label: string;
  controls: string;
  sequence?: number;
  over?: boolean;
  onSelect: () => void;
}) => (
  <button
    type="button"
    className={`erp-wo-week-plan${other ? ' erp-wo-week-plan-other' : ''}${showItem ? '' : ' is-quantity-only'}`}
    aria-label={label}
    aria-pressed={selected}
    data-confirmed={confirmed}
    data-over={over || undefined}
    aria-controls={controls}
    onClick={onSelect}
  >
    {showItem && (
      <span className="erp-wo-week-card-item">
        {itemCode && <span className="erp-wo-week-card-code">{itemCode}</span>}
        <FitLine
          className="erp-wo-week-card-name"
          text={itemName || messages.erpWoPlanning.card.itemNameMissing}
        />
      </span>
    )}
    <span className="erp-wo-week-card-bottom">
      {!showItem && <span className="erp-wo-week-card-dot" aria-hidden="true" />}
      {sequence !== undefined && <span className="erp-wo-week-seq">{sequence}</span>}
      {!showItem && other && itemCode && (
        <CutHint className="erp-wo-week-card-tail" text={itemCode} always>
          {codeTail(itemCode)}
        </CutHint>
      )}
      <span className="erp-wo-week-card-quantity">
        {unit === undefined ? (
          quantity
        ) : (
          <>
            <strong>{quantity}</strong> <span className="erp-wo-week-card-unit">{unit}</span>
          </>
        )}
      </span>
    </span>
  </button>
);
