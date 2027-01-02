import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { Dispatch, SetStateAction } from 'react';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { listLotNos } from '../../patterns/lot-short-no';
import { bagPlaceOf, bagPlacesOf, type Bag } from './bags';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

interface UnpickDialogProps {
  open: boolean;
  bags: readonly Bag[];
  chosen: ReadonlySet<string>;
  qtyOf: (bag: Bag) => string;
  onChoose: Dispatch<SetStateAction<ReadonlySet<string>>>;
  onCancel: () => void;
  onProceed: (bags: Bag[]) => void;
}

export const UnpickDialog = ({
  open,
  bags,
  chosen,
  qtyOf,
  onChoose,
  onCancel,
  onProceed,
}: UnpickDialogProps) => {
  const picked = bags.filter((bag) => chosen.has(bag.key));
  const shorts = listLotNos(bags.map((bag) => bag.lot.lotNo));
  const places = bagPlacesOf(picked.length === 0 ? bags : picked);
  const severalPlaces = new Set(bags.map(bagPlaceOf)).size > 1;
  const allChosen = picked.length === bags.length;

  return (
    <ConfirmDialog
      open={open}
      title={
        <>
          {t.unpick.title}{' '}
          <small className="pick-cancel__item">{bags[0]?.line.itemCode ?? ''}</small>
        </>
      }
      cancelLabel={t.unpick.back}
      proceedLabel={t.unpick.proceed}
      proceedNote={picked.length === 0 ? undefined : t.unpick.count(picked.length)}
      proceedDisabled={picked.length === 0}
      onCancel={onCancel}
      onProceed={() => {
        onProceed(picked);
      }}
    >
      <div className="list-box pick-cancel">
        {bags.length === 1 ? null : (
          <button
            type="button"
            className="pick-cancel__bag pick-cancel__all"
            aria-pressed={allChosen}
            onClick={() => {
              onChoose(new Set(allChosen ? [] : bags.map((bag) => bag.key)));
            }}
          >
            <Icon
              name={
                allChosen
                  ? 'check_box'
                  : picked.length > 0
                    ? 'indeterminate_check_box'
                    : 'check_box_outline_blank'
              }
              size={20}
            />
            <strong>{t.unpick.chooseAll}</strong>
            <span>{t.unpick.chosen(picked.length, bags.length)}</span>
          </button>
        )}
        <div className="pick-cancel__list">
          {bags.map((bag) => (
            <button
              key={bag.key}
              type="button"
              className="pick-cancel__bag"
              aria-pressed={chosen.has(bag.key)}
              onClick={() => {
                onChoose((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(bag.key)) next.add(bag.key);

                  return next;
                });
              }}
            >
              <Icon
                name={chosen.has(bag.key) ? 'check_box' : 'check_box_outline_blank'}
                size={20}
              />
              <span data-full-lot={bag.lot.lotNo} className="pick-cancel__lot">
                {shorts.get(bag.lot.lotNo) ?? bag.lot.lotNo}
                {severalPlaces ? <small>{bagPlaceOf(bag)}</small> : null}
              </span>
              <strong>{qtyOf(bag)}</strong>
            </button>
          ))}
        </div>
      </div>
      <p className="picking-out__note pick-cancel__note">
        {bags.some((bag) => bag.lot.splitFromLot !== null)
          ? t.unpick.effectSplit(places)
          : t.unpick.effect(places)}
      </p>
    </ConfirmDialog>
  );
};
