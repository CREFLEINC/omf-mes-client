import { messages } from '@omf-mes/i18n';

import { FitLine } from '../../../patterns/fit-line';
import { RemovablePlan, type PlanRemoval } from './plan-remove';

export const WeeklyPlanCard = ({
  itemCode,
  itemName,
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
  removal,
}: {
  planNo: string;
  orderNo?: string;
  itemCode?: string;
  itemName?: string;
  quantity: string;
  unit?: string;
  confirmed: boolean;
  other?: boolean;
  selected: boolean;
  label: string;
  controls: string;
  sequence?: number | undefined;
  over?: boolean;
  onSelect: () => void;
  removal?: PlanRemoval | undefined;
}) => (
  <RemovablePlan removal={removal}>
    <button
      type="button"
      className={`erp-wo-week-plan${other ? ' erp-wo-week-plan-other' : ''}`}
      aria-label={label}
      aria-pressed={selected}
      data-confirmed={confirmed}
      data-over={over || undefined}
      aria-controls={controls}
      onClick={onSelect}
    >
      <span className="erp-wo-week-card-item">
        {itemCode && <span className="erp-wo-week-card-code">{itemCode}</span>}
        <FitLine
          className="erp-wo-week-card-name"
          text={itemName || messages.erpWoPlanning.card.itemNameMissing}
        />
      </span>
      <span className="erp-wo-week-card-bottom">
        {sequence !== undefined && <span className="erp-wo-week-seq">{sequence}</span>}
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
  </RemovablePlan>
);
