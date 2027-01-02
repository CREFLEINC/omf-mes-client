import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { listLotNos } from '../../patterns/lot-short-no';
import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { formatPackQty } from '../../patterns/package-qty';
import { plantClock } from '../../patterns/plant-time';
import type { InputRecord, NeedRow } from './model';
import '../../patterns/list-box.css';

const t = messages.materialInput;

interface CancelDialogProps {
  row: NeedRow | null;
  chosen: ReadonlySet<number>;
  busy: boolean;
  onToggle: (materialConsumptionId: number) => void;
  onClose: () => void;
  onProceed: (records: InputRecord[]) => void;
}

export const CancelDialog = ({
  row,
  chosen,
  busy,
  onToggle,
  onClose,
  onProceed,
}: CancelDialogProps) => {
  const records = row?.cancellable ?? [];
  const picked = records.filter((record) => chosen.has(record.materialConsumptionId));
  const shorts = listLotNos(records.map((record) => record.lotNo));
  const itemId = row?.itemId ?? 0;
  const unitOf = useLotUnits(records.map((record) => ({ lotNo: record.lotNo, itemId })));

  return (
    <ConfirmDialog
      open={row !== null}
      title={t.cancelDialog.title}
      cancelLabel={t.cancelDialog.back}
      proceedLabel={t.cancelDialog.proceed}
      proceedNote={picked.length === 0 ? undefined : t.cancelDialog.count(picked.length)}
      proceedDisabled={picked.length === 0 || busy}
      onCancel={onClose}
      onProceed={() => {
        onProceed(picked);
      }}
    >
      <p className="minput__note">
        <strong>{row?.itemCode ?? ''}</strong> {row?.itemName ?? ''}
      </p>
      <div className="list-box minput-cancel">
        {records.map((record) => {
          const on = chosen.has(record.materialConsumptionId);

          return (
            <button
              key={record.materialConsumptionId}
              type="button"
              className="minput-cancel__record"
              aria-pressed={on}
              aria-label={t.cancelDialog.choose(record.lotNo)}
              disabled={busy}
              onClick={() => {
                onToggle(record.materialConsumptionId);
              }}
            >
              <Icon name={on ? 'check_box' : 'check_box_outline_blank'} size={20} />
              <span data-full-lot={record.lotNo} className="minput-cancel__lot">
                {shorts.get(record.lotNo) ?? record.lotNo}
                <LotUnit after unit={unitOf({ lotNo: record.lotNo, itemId })} />
              </span>
              <span className="minput-cancel__time">{plantClock(record.occurredAt)}</span>
              <strong>{t.amount(formatPackQty(record.qty), record.uomCode)}</strong>
            </button>
          );
        })}
      </div>
      {busy ? <p role="status">{t.cancelDialog.working}</p> : null}
    </ConfirmDialog>
  );
};
