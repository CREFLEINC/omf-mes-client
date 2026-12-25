import type { InboundLotDetail } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import { rowNumberStyle } from '../../patterns/row-number';
import { putawayProgressOf, type PendingLotGroup } from './direct';
import '../../patterns/list-box.css';

const d = messages.putaway.direct;

const qtyNumber = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

const bySupplier = (
  groups: readonly PendingLotGroup[],
): { supplierName: string; groups: PendingLotGroup[] }[] => {
  const suppliers = new Map<string, PendingLotGroup[]>();

  for (const group of groups) {
    suppliers.set(group.supplierName, [...(suppliers.get(group.supplierName) ?? []), group]);
  }

  return [...suppliers].map(([supplierName, rows]) => ({ supplierName, groups: rows }));
};

export const PendingLotTable = ({
  groups,
  detailOf,
  onOpen,
}: {
  groups: readonly PendingLotGroup[];
  detailOf: (inboundLotId: number) => InboundLotDetail | undefined;
  onOpen: (group: PendingLotGroup) => void;
}) => {
  let no = 0;

  return (
    <div className="list-box">
      <table className="putaway-table" style={rowNumberStyle(groups.length)}>
        <colgroup>
          <col className="putaway-table__col-no" />
          <col />
          <col className="putaway-table__col-qty" />
          <col className="putaway-table__col-progress" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{d.columns.no}</th>
            <th scope="col">{d.columns.item}</th>
            <th scope="col">{d.columns.qty}</th>
            <th scope="col">{d.columns.progress}</th>
          </tr>
        </thead>
        {bySupplier(groups).map((supplier) => (
          <tbody key={supplier.supplierName}>
            <tr className="putaway-table__group">
              <th scope="colgroup" colSpan={4}>
                {supplier.supplierName}
              </th>
            </tr>
            {supplier.groups.map((group) => {
              no += 1;
              const detail =
                group.inboundLotId === undefined ? undefined : detailOf(group.inboundLotId);
              const progress = detail === undefined ? null : putawayProgressOf(detail);
              const qty = detail?.receivedQty ?? group.lots.reduce((sum, lot) => sum + lot.qty, 0);
              const uom = detail?.uomCode ?? group.lots[0]?.uomCode ?? '';

              return (
                <tr
                  key={group.key}
                  className="putaway-table__row"
                  onClick={() => {
                    onOpen(group);
                  }}
                >
                  <td className="putaway-table__no">{no}</td>
                  <td className="putaway-table__item">
                    <button
                      type="button"
                      className="putaway-table__open"
                      aria-label={d.open(group.itemCode, group.itemName)}
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpen(group);
                      }}
                    >
                      <span className="putaway-table__code">{group.itemCode}</span>
                      <FitName
                        className="putaway-table__name"
                        text={group.itemName}
                        min={7}
                        lines={1}
                        whole
                      />
                    </button>
                  </td>
                  <td className="putaway-table__num">
                    {qtyNumber(qty)}
                    <small>{uom}</small>
                  </td>
                  <td
                    className="putaway-table__num putaway-table__progress"
                    aria-label={
                      progress === null ? undefined : d.progressLabel(progress.done, progress.total)
                    }
                  >
                    {progress === null ? '—' : d.progress(progress.done, progress.total)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
};
