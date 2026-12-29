import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatPackQty } from '../../patterns/package-qty';
import { lotOf, type SplitRole } from './confirm';
import type { ProductLotSplit } from './queries';
import './pair-rows.css';

const p = messages.productLotSplitConfirm.pair;

const SLOTS: { role: SplitRole; label: string }[] = [
  { role: 'child', label: p.child },
  { role: 'parent', label: p.parent },
];

export const PairRows = ({
  split,
  scanned,
  confirmed,
}: {
  split: ProductLotSplit;
  scanned: SplitRole | null;
  confirmed: boolean;
}) => (
  <ul className="pair-rows" aria-label={p.label}>
    {SLOTS.map(({ role, label }) => {
      const lot = lotOf(split, role);
      const isDone = confirmed || scanned === role;
      const state = isDone ? p.scanned : p.waiting;

      return (
        <li
          key={role}
          className="pair-rows__row"
          data-done={isDone}
          aria-label={`${label} ${state}`}
        >
          <span className="pair-rows__mark">{isDone ? <Icon name="check" size={20} /> : null}</span>
          <span className="pair-rows__lot">
            <span>{label}</span>
            <small data-full-lot={lot.lotNo}>{lot.lotNo}</small>
          </span>
          <span className="pair-rows__state">
            <span>{state}</span>
            <small>{`${formatPackQty(lot.qty)} ${split.item.uomCode}`}</small>
          </span>
        </li>
      );
    })}
  </ul>
);
