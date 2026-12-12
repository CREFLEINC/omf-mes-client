import { Button, Dialog, Icon, TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoFacts } from '../../patterns/info-facts';
import { InfoLabel } from '../../patterns/info-tip';
import './cancel-request-dialog.css';

const t = messages.shipmentConfirm.cancelDialog;

export const CANCEL_REASON_MAX = 500;

export const cancelReasonError = (raw: string): string | undefined => {
  const value = raw.trim();

  if (value === '') return t.reasonRequired;
  if (value.length > CANCEL_REASON_MAX) return t.reasonTooLong;

  return undefined;
};

export interface CancelConsequences {
  qty: number | null;
  unit: string;
  warehouses: { name: string; qty: number | null }[];
  shipmentRequestNo: string | null;
}

export interface CancelRequestDialogProps {
  shipmentNo: string;
  consequences: CancelConsequences | null;
  reason: string;
  showError: boolean;
  banner: ReactNode;
  isSubmitting: boolean;
  onChangeReason: (reason: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

const qtyText = (qty: number, unit: string): string =>
  `${qty.toLocaleString('ko-KR')} ${unit}`.trim();

const warehouseText = (consequences: CancelConsequences): string => {
  const { warehouses, unit } = consequences;
  if (warehouses.length === 1) return warehouses[0]?.name ?? '';
  return warehouses
    .map((w) => (w.qty === null ? w.name : `${w.name} ${qtyText(w.qty, unit)}`))
    .join(', ');
};

export const CancelRequestDialog = ({
  shipmentNo,
  consequences,
  reason,
  showError,
  banner,
  isSubmitting,
  onChangeReason,
  onClose,
  onSubmit,
}: CancelRequestDialogProps) => {
  const reasonId = useId();

  return (
    <Dialog
      className="ship-cancel-request-dialog dialog-icon-cancel"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button disabled={isSubmitting} variant="outlined" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button loading={isSubmitting} variant="filled" onClick={onSubmit}>
            {t.submit}
          </Button>
        </>
      }
      open
      showCloseButton={false}
      title={t.title}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
    >
      {banner === null || banner === undefined ? null : <div>{banner}</div>}
      <InfoFacts rows={[[{ label: t.shipmentNo, value: shipmentNo, isKey: true }]]} />
      <p className="iqc-inspection-action-note" data-tone="info">
        <Icon name="info" size={14} aria-hidden />
        {t.approvalNote}
      </p>

      <div className="ship-cancel-reason">
        <InfoLabel htmlFor={reasonId} label={t.reasonLabel} info={t.reasonHelp} required />
        <TextArea
          id={reasonId}
          placeholder={t.reasonPlaceholder}
          value={reason}
          required
          fullWidth
          rows={3}
          maxLength={CANCEL_REASON_MAX}
          error={showError ? cancelReasonError(reason) : undefined}
          onChange={(event) => onChangeReason(event.target.value)}
        />
      </div>

      {consequences !== null && (
        <>
          <p className="iqc-inspection-action-note" data-tone="warning">
            <Icon name="warning" size={14} aria-hidden />
            {t.hold}
          </p>
          <section className="ship-cancel-effects" aria-label={t.effectsTitle}>
            <h3 className="field-label">{t.effectsTitle}</h3>
            <ul>
              {consequences.qty !== null && (
                <li>
                  <span className="ship-cancel-effect-name">{t.effects.stockLabel}</span>
                  {t.effects.stock(
                    qtyText(consequences.qty, consequences.unit),
                    warehouseText(consequences),
                  )}
                </li>
              )}
              <li>
                <span className="ship-cancel-effect-name">{t.effects.documentsLabel}</span>
                {t.effects.documents}
              </li>
              <li>
                <span className="ship-cancel-effect-name">{t.effects.salesOrderLabel}</span>
                {t.effects.salesOrder}
              </li>
              {consequences.shipmentRequestNo !== null && (
                <li>
                  <span className="ship-cancel-effect-name">{t.effects.requestLabel}</span>
                  {t.effects.request(consequences.shipmentRequestNo)}
                </li>
              )}
            </ul>
          </section>
          {consequences.shipmentRequestNo !== null && (
            <section className="ship-cancel-records" aria-label={t.records.title}>
              <h4 className="field-label">{t.records.title}</h4>
              <p>{t.records.body}</p>
            </section>
          )}
        </>
      )}
    </Dialog>
  );
};
