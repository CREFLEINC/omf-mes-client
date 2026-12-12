import { Button, Dialog, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { CodeLockTextField } from '../../patterns/master';
import type { CodeOption } from './code-options';
import { FieldLabel } from './field-label';
import { isMeasurement } from './inspection-item-validation';
import { SelectField } from './select-field';
import type { InspectionItemFormValues } from './types';

const t = messages.equipmentMaster.inspectionItem;

export interface InspectionItemDialogProps {
  mode: 'create' | 'edit';
  values: InspectionItemFormValues;
  onChange: (patch: Partial<InspectionItemFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  assignmentCount: number | null;
  plantOptions: CodeOption[];
  typeOptions: CodeOption[];
  methodOptions: CodeOption[];
  uomOptions: CodeOption[];
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
}

export const InspectionItemDialog = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  assignmentCount,
  plantOptions,
  typeOptions,
  methodOptions,
  uomOptions,
  isSaving,
  onSave,
  onClose,
}: InspectionItemDialogProps) => {
  const measurement = isMeasurement(values);
  const requiredFlagId = useId();
  const isActiveId = useId();

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      title={mode === 'create' ? t.createTitle : t.editTitle}
      size="lg"
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onSave} disabled={isSaving}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      <div className="form-grid equipment-inspection-item-form">
        <div className="form-grid-full equipment-inspection-item-head">
          <div className="equipment-inspection-item-flags">
            <div className="field-cell">
              <FieldLabel htmlFor={requiredFlagId} label={t.fields.requiredFlag} />
              <Switch
                id={requiredFlagId}
                checked={values.requiredFlag}
                onChange={(event) => onChange({ requiredFlag: event.target.checked })}
              />
            </div>

            {mode === 'edit' && (
              <div className="field-cell">
                <FieldLabel htmlFor={isActiveId} label={t.fields.isActive} info={t.inactiveNote} />
                <Switch
                  id={isActiveId}
                  checked={values.isActive}
                  onChange={(event) => onChange({ isActive: event.target.checked })}
                />
              </div>
            )}
          </div>
          <SelectField
            label={t.fields.plant}
            required
            options={plantOptions}
            value={values.plantId}
            onChange={(value) => onChange({ plantId: value })}
            error={fieldErrors.plantId}
            placeholder={t.placeholders.plant}
            disabled={mode === 'edit'}
          />
        </div>
        <CodeLockTextField
          lockReason={codeLockReason}
          label={t.fields.itemCode}
          placeholder={t.placeholders.itemCode}
          required
          value={values.itemCode}
          onChange={(event) => onChange({ itemCode: event.target.value })}
          error={fieldErrors.itemCode}
        />
        <TextField
          label={t.fields.itemName}
          placeholder={t.placeholders.itemName}
          required
          value={values.itemName}
          onChange={(event) => onChange({ itemName: event.target.value })}
          error={fieldErrors.itemName}
        />
        <SelectField
          label={t.fields.inspectionType}
          required
          options={typeOptions}
          value={values.inspectionTypeCode}
          onChange={(value) => onChange({ inspectionTypeCode: value })}
          error={fieldErrors.inspectionTypeCode}
          placeholder={t.placeholders.inspectionType}
        />
        <SelectField
          label={t.fields.judgmentMethod}
          required
          options={methodOptions}
          value={values.judgmentMethodCode}
          onChange={(value) => onChange({ judgmentMethodCode: value })}
          error={fieldErrors.judgmentMethodCode}
          placeholder={t.placeholders.judgmentMethod}
          info={t.measurementNote}
        />
        <TextField
          label={t.fields.sequenceNo}
          placeholder={t.placeholders.sequenceNo}
          required
          value={values.sequenceNo}
          onChange={(event) => onChange({ sequenceNo: event.target.value })}
          error={fieldErrors.sequenceNo}
        />
        <TextField
          label={t.fields.inspectionPoint}
          placeholder={t.placeholders.inspectionPoint}
          value={values.inspectionPoint}
          onChange={(event) => onChange({ inspectionPoint: event.target.value })}
          error={fieldErrors.inspectionPoint}
        />

        {measurement && (
          <div className="form-grid-full equipment-inspection-item-measure">
            <SelectField
              label={t.fields.uom}
              required
              options={uomOptions}
              value={values.uomId}
              onChange={(value) => onChange({ uomId: value })}
              error={fieldErrors.uomId}
              placeholder={t.placeholders.uom}
            />
            <TextField
              label={t.fields.lowerLimit}
              placeholder={t.placeholders.lowerLimit}
              required
              value={values.lowerLimit}
              onChange={(event) => onChange({ lowerLimit: event.target.value })}
              error={fieldErrors.lowerLimit}
            />
            <TextField
              label={t.fields.upperLimit}
              placeholder={t.placeholders.upperLimit}
              required
              value={values.upperLimit}
              onChange={(event) => onChange({ upperLimit: event.target.value })}
              error={fieldErrors.upperLimit}
            />
          </div>
        )}

        {assignmentCount !== null && (
          <div className="form-grid-full">
            <p className="dialog-lead">{t.assignmentCount(assignmentCount)}</p>
          </div>
        )}
      </div>
    </Dialog>
  );
};
