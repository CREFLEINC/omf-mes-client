import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId } from 'react';

import {
  DISPOSED_STATUS_CODE,
  type CodeOption,
  codeNote,
  hasTonnage,
  statusLabel,
} from './code-options';
import { InfoTip } from '../../patterns/info-tip';
import { CodeLockTextField } from '../../patterns/master';
import { FieldLabel } from './field-label';
import { groupAssignmentNote, hierarchyText, type EquipmentHierarchy } from './hierarchy-text';
import { SelectField } from './select-field';
import { MODEL_NAME_MAX, NAME_VI_MAX } from './mappers';
import type { EquipmentFormValues } from './types';

export interface EquipmentFormDialogProps {
  mode: 'create' | 'edit';
  values: EquipmentFormValues;
  onChange: (patch: Partial<EquipmentFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  groupOptions: CodeOption[];
  typeOptions: CodeOption[];
  processOptions: CodeOption[];
  hierarchy: EquipmentHierarchy | null;
  statusCode: string | null;
  isActive: boolean;
  statusOptions: CodeOption[];
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
  onDeactivate: () => void;
  onDispose: () => void;
}

const t = messages.equipmentMaster;

const readOnlyText = (value: string | null): string =>
  value === null || value.trim() === '' ? t.fields.notRecorded : value;

interface ReadOnlyFieldProps {
  label: string;
  value: string | null;
  info?: string;
}

const ReadOnlyField = ({ label, value, info }: ReadOnlyFieldProps) => {
  const labelId = useId();
  const labelNode = (
    <span className="field-label" id={labelId}>
      {label}
    </span>
  );

  return (
    <div className="field-cell">
      {info === undefined ? (
        labelNode
      ) : (
        <span className="info-label">
          {labelNode}
          <InfoTip text={info} />
        </span>
      )}
      <p aria-labelledby={labelId}>{readOnlyText(value)}</p>
    </div>
  );
};

export const EquipmentFormDialog = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  groupOptions,
  typeOptions,
  processOptions,
  hierarchy,
  statusCode,
  isActive,
  statusOptions,
  isSaving,
  onClose,
  onSave,
  onDeactivate,
  onDispose,
}: EquipmentFormDialogProps) => {
  const hierarchyLabelId = useId();
  const lockedNoteId = useId();
  const isDisposed = statusCode === DISPOSED_STATUS_CODE;

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={mode === 'create' ? t.equipmentForm.createTitle : t.equipmentForm.editTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <span title={isDisposed ? t.dispose.lockedReason : undefined}>
            <Button
              loading={isSaving}
              disabled={isSaving || isDisposed}
              aria-describedby={isDisposed ? lockedNoteId : undefined}
              onClick={onSave}
            >
              {messages.common.save}
            </Button>
            {isDisposed && (
              <span id={lockedNoteId} className="visually-hidden">
                {t.dispose.lockedReason}
              </span>
            )}
          </span>
        </>
      }
    >
      {banner}

      {hierarchy !== null && (
        <div className="field-cell">
          <span className="field-label" id={hierarchyLabelId}>
            {t.fields.hierarchy}
          </span>
          <p aria-labelledby={hierarchyLabelId}>{hierarchyText(hierarchy)}</p>
          {groupAssignmentNote(hierarchy) !== null && (
            <AlertBanner variant="warning">{groupAssignmentNote(hierarchy)}</AlertBanner>
          )}
        </div>
      )}

      <div className="form-grid">
        <CodeLockTextField
          lockReason={codeLockReason}
          label={t.fields.equipmentCode}
          placeholder={
            mode === 'create'
              ? messages.common.codeAutoPlaceholder
              : t.equipmentForm.codePlaceholder
          }
          required={mode === 'edit'}
          value={values.equipmentCode}
          onChange={(event) => onChange({ equipmentCode: event.target.value })}
          error={fieldErrors.equipmentCode}
        />

        <TextField
          label={t.fields.equipmentName}
          placeholder={t.equipmentForm.namePlaceholder}
          required
          value={values.equipmentName}
          onChange={(event) => onChange({ equipmentName: event.target.value })}
          error={fieldErrors.equipmentName}
        />

        <TextField
          label={t.fields.nameVi}
          placeholder={t.equipmentForm.nameViPlaceholder}
          lang="vi"
          maxLength={NAME_VI_MAX}
          value={values.nameVi}
          onChange={(event) => onChange({ nameVi: event.target.value })}
          error={fieldErrors.nameVi}
        />

        <SelectField
          label={t.fields.equipmentType}
          placeholder={t.equipmentForm.typePlaceholder}
          required
          options={typeOptions}
          value={values.equipmentTypeCode}
          onChange={(value) => onChange({ equipmentTypeCode: value })}
          note={codeNote(typeOptions)}
          error={fieldErrors.equipmentTypeCode}
        />

        <SelectField
          label={t.equipmentForm.lineLabel}
          options={groupOptions}
          value={values.productionLineId}
          onChange={(value) => onChange({ productionLineId: value })}
          error={fieldErrors.productionLineId}
        />

        <SelectField
          label={t.fields.process}
          options={processOptions}
          value={values.processId}
          onChange={(value) => onChange({ processId: value })}
          error={fieldErrors.processId}
        />

        <TextField
          label={t.fields.modelName}
          maxLength={MODEL_NAME_MAX}
          value={values.modelName}
          onChange={(event) => onChange({ modelName: event.target.value })}
          error={fieldErrors.modelName}
        />

        {hasTonnage(values.equipmentTypeCode) && (
          <TextField
            label={t.fields.tonnage}
            inputMode="numeric"
            value={values.tonnage}
            onChange={(event) => onChange({ tonnage: event.target.value })}
            error={fieldErrors.tonnage}
          />
        )}

        {mode === 'edit' && (
          <>
            <ReadOnlyField
              label={t.fields.status}
              value={statusCode === null ? null : statusLabel(statusCode, statusOptions)}
              info={t.actionReasons.statusNotEditableHere}
            />

            {isActive && (
              <div className="field-cell">
                <Button variant="outlined" disabled={isSaving} onClick={onDeactivate}>
                  {messages.common.deactivate}
                </Button>
              </div>
            )}

            {statusCode !== DISPOSED_STATUS_CODE && (
              <div className="field-cell">
                <Button
                  variant="outlined"
                  disabled={isSaving || statusOptions.length === 0}
                  onClick={onDispose}
                >
                  {t.actions.disposeEquipment}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
};
