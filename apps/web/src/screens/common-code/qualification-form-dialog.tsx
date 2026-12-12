import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { requiredEmptyClass } from '../users-roles/required-empty';
import { DateField } from './date-field';
import { FieldLabel } from './field-label';
import type { QualificationDraft } from './qualification-draft';
import { validateQualificationDraft } from './qualification-validation';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.commonCode.qualification;

export interface QualificationFormDialogProps {
  draft: QualificationDraft;
  isNew: boolean;
  otherDrafts: readonly QualificationDraft[];
  processOptions: SelectOption[];
  certifierOptions: SelectOption[];
  certifierDisabledReason?: string;
  onClose: () => void;
  onConfirm: (draft: QualificationDraft) => void;
}

export const QualificationFormDialog = ({
  draft,
  isNew,
  otherDrafts,
  processOptions,
  certifierOptions,
  certifierDisabledReason,
  onClose,
  onConfirm,
}: QualificationFormDialogProps) => {
  const [values, setValues] = useState<QualificationDraft>(draft);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const certificateId = useId();

  const change = (patch: Partial<QualificationDraft>) => {
    setValues((prev) => ({ ...prev, ...patch }));

    setErrors((prev) => {
      const next = { ...prev };
      for (const field of Object.keys(patch)) delete next[field];

      if ('validFrom' in patch || 'validTo' in patch) {
        delete next.validFrom;
        delete next.validTo;
      }

      return next;
    });
  };

  const handleConfirm = () => {
    const found = validateQualificationDraft(values, otherDrafts);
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
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={handleConfirm}>{t.dialog.confirm}</Button>
        </>
      }
    >
      <div className="form-grid">
        <SelectField
          label={t.fields.process}
          options={[{ value: '', label: t.values.allProcesses }, ...processOptions]}
          value={values.processId}
          onChange={(value) => change({ processId: value })}
          error={errors.processId}
        />

        <div className="field-cell">
          <FieldLabel htmlFor={certificateId} label={t.fields.certificateNo} />
          <TextField
            id={certificateId}
            value={values.certificateNo}
            placeholder={t.placeholders.certificateNo}
            onChange={(event) => change({ certificateNo: event.target.value })}
            error={errors.certificateNo}
          />
        </div>

        <DateField
          label={t.fields.validFrom}
          required
          value={values.validFrom}
          containerClassName={requiredEmptyClass(values.validFrom)}
          onChange={(validFrom) => change({ validFrom })}
          error={errors.validFrom}
        />

        <DateField
          label={t.fields.validTo}
          value={values.validTo}
          onChange={(validTo) => change({ validTo })}
          error={errors.validTo}
        />

        <SelectField
          label={t.fields.certifiedBy}
          options={[{ value: '', label: t.values.certifierNone }, ...certifierOptions]}
          value={values.certifiedBy === null ? '' : String(values.certifiedBy)}
          onChange={(value) => change({ certifiedBy: value === '' ? null : Number(value) })}
          disabled={certifierDisabledReason !== undefined}
          disabledReason={
            certifierDisabledReason === t.actionReasons.certifierLookupFailed
              ? certifierDisabledReason
              : undefined
          }
        />
      </div>
    </Dialog>
  );
};
