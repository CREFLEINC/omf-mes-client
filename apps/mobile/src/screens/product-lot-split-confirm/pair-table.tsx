import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import { lotOf, type SplitRole } from './confirm';
import type { ProductLotSplit } from './queries';
import '../../patterns/list-box.css';
import './pair-table.css';

const t = messages.productLotSplitConfirm;

const qtyText = (qty: number, uomCode: string): string => `${String(qty)} ${uomCode}`;

export const PairTable = ({
  split,
  scanned,
  confirmed,
}: {
  split: ProductLotSplit;
  scanned: SplitRole | null;
  confirmed: boolean;
}) => {
  const p = t.pair;
  const uom = split.item.uomCode;
  const slots: { role: SplitRole; label: string }[] = [
    { role: 'parent', label: p.parent },
    { role: 'child', label: p.child },
  ];

  return (
    <div className="list-box">
      <table className="split-confirm__table" aria-label={p.label}>
        <colgroup>
          <col className="split-confirm__col-mark" />
          <col className="split-confirm__col-role" />
          <col />
          <col className="split-confirm__col-qty" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className="split-confirm__hidden">{p.columns.state}</span>
            </th>
            <th scope="col">{p.columns.role}</th>
            <th scope="col">{p.columns.lot}</th>
            <th scope="col" className="split-confirm__num">
              {p.columns.qty}
            </th>
          </tr>
        </thead>
        <tbody>
          {slots.map(({ role, label }) => {
            const lot = lotOf(split, role);
            const isDone = confirmed || scanned === role;

            return (
              <tr
                key={role}
                data-done={isDone ? 'true' : 'false'}
                aria-label={`${label} ${isDone ? p.scanned : p.waiting}`}
              >
                <td className="split-confirm__mark">
                  <span role="img" aria-label={isDone ? p.scanned : p.waiting}>
                    <Icon name={isDone ? 'check' : 'inventory_2'} size={18} />
                  </span>
                </td>
                <td>{label}</td>
                <td className="split-confirm__no">
                  <FitName lotNo={lot.lotNo} text={lot.lotNo} min={9} lines={1} whole plain />
                </td>
                <td className="split-confirm__num">{qtyText(lot.qty, uom)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
