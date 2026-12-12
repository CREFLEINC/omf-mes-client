import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import type { ErrorItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { Select } from '../../patterns/select';
import { LINK_FIELD, useDetailFetcher, useLinkCandidates, useLinkRegistration } from './queries';
import type { LinkKind, Registration } from './types';

const t = messages.stockDirectRegistration;

export interface LinkDialogProps {
  row: Registration;
  kind: LinkKind;
  onClose: () => void;
  onDone: () => void;
}

export const LinkDialog = ({ row, kind, onClose, onDone }: LinkDialogProps) => {
  const selectId = useId();
  const errorId = `${selectId}-error`;
  const [value, setValue] = useState('');
  const isPurchase = kind === 'purchaseOrder';
  const field = LINK_FIELD[kind];
  const candidates = useLinkCandidates(kind, row);
  const restate = (item: ErrorItem): string | undefined => {
    if (item.code === 'QTY_EXCEEDS_ORDERED') return t.link.qtyExceeds;
    if (item.code === 'INVALID') {
      return isPurchase ? t.link.purchaseOrderInvalid : t.link.productionOrderInvalid;
    }
    return undefined;
  };
  const write = useLinkRegistration(kind, row.stockDirectRegistrationId, restate, onDone);
  const fetchDetail = useDetailFetcher();
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const [detailError, setDetailError] = useState(false);
  const isBusy = write.isSaving || preparing;
  const fieldError = write.fieldErrors[field];
  const options = (candidates.data ?? []).map((candidate) => ({
    value: String(candidate.id),
    label: candidate.label,
  }));
  const noCandidate = candidates.data !== undefined && options.length === 0;

  const submit = async (): Promise<void> => {
    if (value === '' || write.isSaving || preparingRef.current) return;
    const id = Number(value);
    setDetailError(false);
    preparingRef.current = true;
    setPreparing(true);
    try {
      await fetchDetail(row.stockDirectRegistrationId);
    } catch {
      setDetailError(true);
      return;
    } finally {
      preparingRef.current = false;
      setPreparing(false);
    }
    write.write(isPurchase ? { purchaseOrderLineId: id } : { productionOrderId: id });
  };

  return (
    <Dialog
      className="dialog-icon-link"
      open
      size="md"
      title={isPurchase ? t.link.purchaseOrderTitle : t.link.productionOrderTitle}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={isBusy} onClick={onClose}>
            {t.actions.cancel}
          </Button>
          <Button
            loading={isBusy}
            disabled={isBusy || value === ''}
            onClick={() => {
              void submit();
            }}
          >
            {t.actions.link}
          </Button>
        </>
      }
    >
      {detailError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
      <SaveErrorBanner error={write.error} />
      {candidates.isError && (
        <AlertBanner variant="error">{t.link.candidatesLoadError}</AlertBanner>
      )}
      <InfoFacts
        rows={[
          [
            { label: t.columns.registrationNo, value: row.registrationNo, isKey: true },
            {
              label: t.fields.item,
              value: <InfoCodeName code={row.itemCode} name={row.itemName} />,
              title: `${row.itemCode} ${row.itemName}`,
            },
            { label: t.columns.quantity, value: `${formatQty(row.quantity)} ${row.uomCode}` },
          ],
        ]}
      />
      <p
        className="iqc-inspection-action-note stock-direct-registration-link-note"
        data-tone="info"
      >
        <Icon name="info" size={14} aria-hidden />
        {isPurchase ? t.link.purchaseOrderNote : t.link.productionOrderNote}
      </p>
      <div className="field-cell">
        <span className="field-label">
          <label htmlFor={selectId}>
            {isPurchase ? t.link.purchaseOrderField : t.link.productionOrderField}
          </label>
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <Select
          id={selectId}
          searchable
          value={value === '' ? null : value}
          options={options}
          placeholder={
            noCandidate
              ? isPurchase
                ? t.link.noPurchaseOrder
                : t.link.noProductionOrder
              : isPurchase
                ? t.link.purchaseOrderPlaceholder
                : t.link.productionOrderPlaceholder
          }
          invalid={fieldError !== undefined}
          disabled={isBusy || candidates.isPending || noCandidate}
          aria-required
          aria-describedby={fieldError === undefined ? undefined : errorId}
          onChange={(next) => {
            setValue(next);
            write.clearFieldError(field);
          }}
        />
        {fieldError !== undefined && (
          <span id={errorId} className="field-error">
            {fieldError}
          </span>
        )}
      </div>
    </Dialog>
  );
};
