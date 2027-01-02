import { Checkbox, Chip, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { isLongLotLabel, listLotNos } from '../../patterns/lot-short-no';
import { Words } from '../../patterns/words';
import { addVerdictOf, type PendingLot, type PendingLotGroup } from './direct';
import '../../patterns/item-sheet.css';
import '../../patterns/lot-table.css';
import '../../patterns/list-box.css';

const d = messages.putaway.direct;

const qtyText = (lot: PendingLot): string =>
  `${lot.qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 })} ${lot.uomCode}`;

export const PendingLotPick = ({
  group,
  onPick,
  onDismiss,
}: {
  group: PendingLotGroup;
  onPick: (lots: PendingLot[]) => void;
  onDismiss: () => void;
}) => {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const shortNos = listLotNos(group.lots.map((lot) => lot.lotNo));
  const tailOf = (lotNo: string): string => {
    const short = shortNos.get(lotNo);
    if (short !== undefined && short !== lotNo) return short;
    const parts = lotNo.split('|');
    return parts.length <= 2 ? lotNo : `…|${parts.slice(-2).join('|')}`;
  };

  const chosen = group.lots.filter((lot) => picked.has(lot.lotId));
  const selectable = (lot: PendingLot): boolean =>
    picked.has(lot.lotId) || addVerdictOf(chosen, lot) === 'ok';
  const basis = chosen[0] ?? group.lots[0];
  const all = group.lots.filter(
    (lot) => basis === undefined || lot.lotStatusCode === basis.lotStatusCode,
  );
  const allPicked = all.length > 0 && all.every((lot) => picked.has(lot.lotId));

  const toggle = (lot: PendingLot) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(lot.lotId)) {
        next.delete(lot.lotId);
      } else {
        next.add(lot.lotId);
      }
      return next;
    });
  };

  return (
    <Dialog
      open
      onClose={onDismiss}
      title={d.pick.title}
      size="sm"
      className="item-sheet"
      footer={
        <Button
          size="lg"
          className="putaway-pick__submit"
          disabled={chosen.length === 0}
          note={chosen.length === 0 ? undefined : d.pick.chosen(chosen.length)}
          onClick={() => {
            onPick(chosen);
          }}
        >
          {d.pick.submit}
        </Button>
      }
    >
      <section className="putaway-pick">
        <dl className="sheet-facts">
          <dt>{d.pick.itemCode}</dt>
          <dd className="sheet-facts__code">{group.itemCode}</dd>
          <dt>{d.pick.itemName}</dt>
          <dd>
            <Words text={group.itemName} />
          </dd>
        </dl>
        <div className="list-box">
          <table className="lot-table putaway-pick__table" aria-label={d.pick.title}>
            <thead>
              <tr>
                <th scope="col" className="putaway-pick__check">
                  <Checkbox
                    aria-label={d.pick.checkAll}
                    checked={allPicked}
                    indeterminate={chosen.length > 0 && !allPicked}
                    onChange={() => {
                      setPicked(allPicked ? new Set() : new Set(all.map((lot) => lot.lotId)));
                    }}
                  />
                </th>
                <th scope="col">{d.pick.lotColumn}</th>
                <th scope="col">{d.columns.qty}</th>
                <th scope="col">{d.statusLabel}</th>
              </tr>
            </thead>
            <tbody>
              {group.lots.map((lot) => (
                <tr
                  key={lot.lotId}
                  data-latest={picked.has(lot.lotId)}
                  className={selectable(lot) ? undefined : 'putaway-pick__off'}
                  onClick={(event) => {
                    if ((event.target as Element).closest('label') !== null) return;
                    if (selectable(lot)) toggle(lot);
                  }}
                >
                  <td className="putaway-pick__check">
                    <Checkbox
                      aria-label={d.pick.check(lot.lotNo)}
                      checked={picked.has(lot.lotId)}
                      disabled={!selectable(lot)}
                      onChange={() => {
                        toggle(lot);
                      }}
                    />
                  </td>
                  <td
                    data-full-lot={lot.lotNo}
                    data-long={isLongLotLabel(tailOf(lot.lotNo))}
                    className="lot-table__no"
                  >
                    {tailOf(lot.lotNo)}
                  </td>
                  <td className="putaway-pick__qty">{qtyText(lot)}</td>
                  <td className="putaway-pick__status">
                    {lot.lotStatusCode === 'DEFECTIVE' ? (
                      <Chip status="error">{d.defective}</Chip>
                    ) : (
                      d.normal
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Dialog>
  );
};
