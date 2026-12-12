import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { DateField } from './date-field';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';
import type { SelectOption } from './types';
import type { UomConversionDraft } from './uom-conversion-draft';
import { validateUomConversionDraft } from './uom-conversion-validation';

const t = messages.itemExtendedAttrs.uomConversion;

export interface UomConversionFormDialogProps {
  draft: UomConversionDraft;
  isNew: boolean;
  otherDrafts: readonly UomConversionDraft[];
  uomOptions: (selected: string) => SelectOption[];
  onClose: () => void;
  onConfirm: (draft: UomConversionDraft) => void;
}

export const UomConversionFormDialog = ({
  draft,
  isNew,
  otherDrafts,
  uomOptions,
  onClose,
  onConfirm,
}: UomConversionFormDialogProps) => {
  const [values, setValues] = useState<UomConversionDraft>(draft);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const rateId = useId();

  const change = (patch: Partial<UomConversionDraft>) => {
    setValues((prev) => ({ ...prev, ...patch }));

    setErrors((prev) => {
      const next = { ...prev };
      for (const field of Object.keys(patch)) delete next[field];

      if ('toUomId' in patch || 'effectiveFrom' in patch) delete next.fromUomId;
      if ('fromUomId' in patch) delete next.toUomId;

      if ('effectiveFrom' in patch || 'effectiveTo' in patch) {
        delete next.effectiveFrom;
        delete next.effectiveTo;
      }

      return next;
    });
  };

  const handleConfirm = () => {
    const found = validateUomConversionDraft(values, otherDrafts);
    setErrors(found);

    if (Object.keys(found).length > 0) return;

    onConfirm(values);
  };

  return (
    <Dialog
      className={isNew ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      size="md"
      title={isNew ? t.dialog.addTitle : t.dialog.editTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={handleConfirm}>{t.dialog.confirm}</Button>
        </>
      }
    >
      <div className="banner-slot">
        <AlertBanner variant="info">{t.dialog.notSavedNotice}</AlertBanner>
      </div>

      <div className="form-grid">
        <SelectField
          label={t.fields.fromUom}
          placeholder={t.placeholders.fromUom}
          required
          options={uomOptions(values.fromUomId)}
          value={values.fromUomId}
          onChange={(value) => change({ fromUomId: value })}
          error={errors.fromUomId}
        />

        <SelectField
          label={t.fields.toUom}
          placeholder={t.placeholders.toUom}
          required
          options={uomOptions(values.toUomId)}
          value={values.toUomId}
          onChange={(value) => change({ toUomId: value })}
          error={errors.toUomId}
        />

        <div className="field-cell">
          <FieldLabel htmlFor={rateId} label={t.fields.conversionRate} required />
          <TextField
            id={rateId}
            type="number"
            step="any"
            placeholder={t.placeholders.conversionRate}
            value={values.conversionRate}
            onChange={(event) => change({ conversionRate: event.target.value })}
            error={errors.conversionRate}
            aria-required
          />
        </div>

        <DateField
          label={t.fields.effectiveFrom}
          required
          value={values.effectiveFrom}
          onChange={(effectiveFrom) => change({ effectiveFrom })}
          error={errors.effectiveFrom}
        />

        <DateField
          label={t.fields.effectiveTo}
          value={values.effectiveTo}
          onChange={(effectiveTo) => change({ effectiveTo })}
          error={errors.effectiveTo}
        />
      </div>
    </Dialog>
  );
};
