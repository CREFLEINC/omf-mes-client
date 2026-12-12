import { AlertBanner, Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { CodeLockLabel } from '../../patterns/master';
import { Select } from '../../patterns/select';
import type { CodeAdapter } from './adapters';
import type { CodeFormValues, CodeOption } from './types';

const t = messages.defectCauseCode;

export interface CodeFormPaneProps {
  adapter: CodeAdapter;
  mode: 'create' | 'edit';
  title: string;
  values: CodeFormValues;
  onChange: (patch: Partial<CodeFormValues>) => void;
  fieldErrors: Partial<Record<keyof CodeFormValues, string>>;
  banner: ReactNode;
  codeLockReason: string | null;
  parentOptions: CodeOption[];
  parentLockReason: string | null;
  parentRequired?: boolean;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export const CodeFormPane = ({
  adapter,
  mode,
  title,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  parentOptions,
  parentLockReason,
  parentRequired = false,
  isDirty,
  isSaving,
  onSave,
  onCancel,
}: CodeFormPaneProps) => {
  const parentId = useId();
  const parentErrorId = `${parentId}-error`;
  const codeId = useId();
  const codeLockId = `${codeId}-lock`;
  const nameId = useId();
  const nameKoId = useId();
  const nameViId = useId();
  const codeLocked = codeLockReason !== null;

  const parentError = fieldErrors.parentId;
  const describedBy = parentError === undefined ? undefined : parentErrorId;

  const showCategoryWarning = mode === 'create' && values.parentId === '';

  const requiredText = (key: 'code' | 'name') => {
    const error = fieldErrors[key];
    if (error === undefined) return {};
    return error === t.validation.required
      ? { error, containerClassName: 'inspection-standard-border-only' }
      : { error };
  };

  const fieldLabel = (htmlFor: string, label: string, required: boolean) => (
    <span className="field-label">
      <label htmlFor={htmlFor}>{label}</label>
      {required && (
        <span className="required-mark" aria-hidden="true">
          {' '}
          *
        </span>
      )}
    </span>
  );

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      size="md"
      title={title}
      onClose={onCancel}
      closeOnBackdropClick={false}
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onCancel}>
            {messages.common.cancel}
          </Button>
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      {showCategoryWarning && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.categoryWarning}</AlertBanner>
        </div>
      )}

      <div className="form-grid defect-cause-form-grid">
        <div className="field-cell">
          <CodeLockLabel reason={codeLockReason} reasonId={codeLockId}>
            {fieldLabel(codeId, adapter.labels.code, !codeLocked)}
          </CodeLockLabel>
          <TextField
            id={codeId}
            placeholder={adapter.labels.codePlaceholder}
            value={values.code}
            onChange={(event) => onChange({ code: event.target.value })}
            disabled={codeLocked}
            trailingIcon={codeLocked ? <Icon name="lock" size={18} /> : undefined}
            aria-describedby={codeLocked ? codeLockId : undefined}
            aria-required={!codeLocked}
            {...requiredText('code')}
          />
        </div>

        <div className="field-cell">
          {fieldLabel(nameId, adapter.labels.name, true)}
          <TextField
            id={nameId}
            placeholder={adapter.labels.namePlaceholder}
            value={values.name}
            onChange={(event) => onChange({ name: event.target.value })}
            aria-required
            {...requiredText('name')}
          />
        </div>

        <div className="field-cell">
          {fieldLabel(nameKoId, t.fields.nameKo, false)}
          <TextField
            id={nameKoId}
            placeholder={t.dialog.nameKoPlaceholder}
            value={values.nameKo}
            onChange={(event) => onChange({ nameKo: event.target.value })}
            maxLength={200}
          />
        </div>

        <div className="field-cell">
          {fieldLabel(nameViId, t.fields.nameVi, false)}
          <TextField
            id={nameViId}
            placeholder={t.dialog.nameViPlaceholder}
            value={values.nameVi}
            onChange={(event) => onChange({ nameVi: event.target.value })}
            maxLength={200}
          />
        </div>

        <div className="field-cell defect-cause-form-wide">
          <InfoLabel
            htmlFor={parentId}
            label={adapter.labels.parent}
            info={parentLockReason ?? t.parentListProvisional}
            required={parentRequired}
          />
          <Select
            id={parentId}
            options={[{ value: '', label: t.values.noParent }, ...parentOptions]}
            value={values.parentId}
            onChange={(value) => onChange({ parentId: value })}
            disabled={parentLockReason !== null}
            invalid={parentError !== undefined}
            aria-describedby={describedBy}
          />
          {parentError !== undefined && (
            <span id={parentErrorId} className="field-error">
              {parentError}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  );
};
