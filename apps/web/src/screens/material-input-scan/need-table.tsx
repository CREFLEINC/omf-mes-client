import { messages } from '@omf-mes/i18n';

import { PuChip, PuScrollList, PuSection } from '../../patterns/pop-uniform';
import { ItemCell } from './item-cell';
import type { UnitTotal } from './item-groups';
import { qtyDisplay } from './qty-display';

const t = messages.materialInputScan;
const n = t.needs;

export interface NeedRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  basis: 'required' | 'issued';
  given: UnitTotal;
  used: UnitTotal;
  left: UnitTotal;
  isOpen: boolean;
  isIssueWaiting: boolean;
}

const totalText = (total: UnitTotal): string =>
  total.kind === 'sum'
    ? qtyDisplay(total.qty, total.uom)
    : total.kind === 'mixed'
      ? t.groups.mixedUnit
      : '-';

export const NeedTable = ({
  rows,
  isEmptyKnown,
}: {
  rows: readonly NeedRow[];
  isEmptyKnown: boolean;
}) => {
  const openCount = rows.filter((row) => row.isOpen).length;
  const isRequiredShown = rows.some((row) => row.basis === 'required');
  const givenText = (row: NeedRow): string => {
    const text = totalText(row.given);
    return isRequiredShown && row.basis === 'issued' && row.given.kind === 'sum'
      ? n.issuedOnly(text)
      : text;
  };
  const hasSummary = openCount > 0 || rows.some((row) => row.given.kind !== 'none');

  return (
    <PuSection
      title={n.title}
      className="mi-needs"
      bodyClassName="mi-table-body"
      meta={hasSummary ? n.summary(rows.length, openCount) : undefined}
    >
      {rows.length === 0 ? (
        isEmptyKnown && <p className="mi-none">{t.empty.receiptTitle}</p>
      ) : (
        <PuScrollList label={n.title} className="table">
          <table className="pu-table lg" aria-label={n.title}>
            <colgroup>
              <col style={{ width: '36%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '22%' }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t.groups.itemLabel}</th>
                <th scope="col">{isRequiredShown ? n.required : n.given}</th>
                <th scope="col">{n.used}</th>
                <th scope="col">{t.groups.remainingLabel}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.itemId} data-scroll-row={row.itemId}>
                  <td>
                    <ItemCell code={row.itemCode} name={row.itemName}>
                      {row.isIssueWaiting ? (
                        <PuChip tone="warn">{t.issuedLots.waitingStatus.WAITING}</PuChip>
                      ) : undefined}
                    </ItemCell>
                  </td>
                  <td className="num">{givenText(row)}</td>
                  <td className="num">{totalText(row.used)}</td>
                  <td className={row.isOpen ? 'num mi-left' : 'num'}>{totalText(row.left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PuScrollList>
      )}
    </PuSection>
  );
};
