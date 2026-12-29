import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { listLotNos } from '../../patterns/lot-short-no';
import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { formatPackQty } from '../../patterns/package-qty';
import type { Bag } from './bags';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

interface UnpickDialogProps {
  open: boolean;
  bags: readonly Bag[];
  chosen: ReadonlySet<string>;
  uomOf: (uomId: number) => string;
  onToggle: (key: string) => void;
  onCancel: () => void;
  onProceed: (bags: Bag[]) => void;
}

export const UnpickDialog = ({
  open,
  bags,
  chosen,
  uomOf,
  onToggle,
  onCancel,
  onProceed,
}: UnpickDialogProps) => {
  const picked = bags.filter((bag) => chosen.has(bag.key));
  const shorts = listLotNos(bags.map((bag) => bag.lot.lotNo));
  const unitOf = useLotUnits(
    bags.map((bag) => ({ lotNo: bag.lot.lotNo, itemId: bag.line.itemId })),
  );

  return (
    <ConfirmDialog
      open={open}
      title={t.unpick.title}
      cancelLabel={t.unpick.back}
      proceedLabel={picked.length === 0 ? t.unpick.proceed : t.unpick.proceedCount(picked.length)}
      proceedDisabled={picked.length === 0}
      onCancel={onCancel}
      onProceed={() => {
        onProceed(picked);
      }}
    >
      <p className="picking-out__note">
        <strong>{bags[0]?.line.itemCode ?? ''}</strong> {bags.length > 1 ? t.unpick.choose : ''}
      </p>
      <div className="list-box pick-cancel">
        {bags.map((bag) => (
          <button
            key={bag.key}
            type="button"
            className="pick-cancel__bag"
            aria-pressed={chosen.has(bag.key)}
            onClick={() => {
              onToggle(bag.key);
            }}
          >
            <Icon name={chosen.has(bag.key) ? 'check_box' : 'check_box_outline_blank'} size={20} />
            <span data-full-lot={bag.lot.lotNo} className="pick-cancel__lot">
              {shorts.get(bag.lot.lotNo) ?? bag.lot.lotNo}
              <LotUnit after unit={unitOf({ lotNo: bag.lot.lotNo, itemId: bag.line.itemId })} />
            </span>
            <strong>{t.pack.qty(formatPackQty(bag.qty), uomOf(bag.line.uomId))}</strong>
          </button>
        ))}
      </div>
      {[
        t.unpick.effect,
        ...(picked.some((bag) => bag.lot.splitFromLot !== null) ? t.bags.fixEffects : []),
      ].map((text) => (
        <p key={text} className="picking-out__note">
          {text}
        </p>
      ))}
    </ConfirmDialog>
  );
};
