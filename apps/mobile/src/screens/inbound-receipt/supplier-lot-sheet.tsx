import { Checkbox, Dialog, TextField } from '@crefle/web-ui';
import type { InboundLotDetail, InboundLotMaterialLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import '../../patterns/confirm-dialog.css';

const t = messages.inboundReceipt.sheet;

export const SUPPLIER_LOT_MAX = 100;

export interface SupplierLotSheetProps {
  detail: InboundLotDetail;
  lot: InboundLotMaterialLot;
  saving: boolean;
  fieldError: string | null;
  onCancel: () => void;
  onSave: (lotIds: number[], supplierLotNo: string | null) => void;
}

export const SupplierLotSheet = ({
  detail,
  lot,
  saving,
  fieldError,
  onCancel,
  onSave,
}: SupplierLotSheetProps) => {
  const [value, setValue] = useState(lot.supplierLotNo ?? '');
  const [applyRest, setApplyRest] = useState(false);
  const rest = detail.lots.filter(
    (each) => each.lotId !== lot.lotId && each.lifecycleStatusCode !== 'WAITING',
  );
  const differing = rest.filter(
    (each) => each.supplierLotNo !== null && each.supplierLotNo !== value.trim(),
  ).length;
  const tooLong = value.trim().length > SUPPLIER_LOT_MAX;

  return (
    <Dialog
      open
      onClose={onCancel}
      title={t.title}
      size="sm"
      className="confirm-dialog receive-sheet"
      footer={
        <>
          <Button
            variant="outlined"
            size="lg"
            className="confirm-dialog__action"
            onClick={onCancel}
          >
            {t.cancel}
          </Button>
          <Button
            size="lg"
            className="confirm-dialog__action"
            loading={saving}
            disabled={tooLong}
            onClick={() => {
              const trimmed = value.trim();

              onSave(
                applyRest ? [lot.lotId, ...rest.map((each) => each.lotId)] : [lot.lotId],
                trimmed === '' ? null : trimmed,
              );
            }}
          >
            {t.save}
          </Button>
        </>
      }
    >
      <p data-full-lot={lot.lotNo} className="receive-sheet__lot">
        {lot.lotNo}
      </p>
      <p className="receive-sheet__note">{`${detail.itemCode} ${detail.itemName}`}</p>
      <TextField
        label={t.label}
        value={value}
        error={tooLong ? t.tooLong : (fieldError ?? undefined)}
        onChange={(event) => {
          setValue(event.target.value);
        }}
      />
      {rest.length === 0 ? null : (
        <Checkbox
          checked={applyRest}
          onChange={(event) => {
            setApplyRest(event.target.checked);
          }}
        >
          {t.applyRest(rest.length)}
          {applyRest && differing > 0 ? ` (${t.applyRestNote(differing)})` : ''}
        </Checkbox>
      )}
    </Dialog>
  );
};
