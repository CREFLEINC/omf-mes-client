import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { CodeLockLabel, LockedFieldIcon } from '../../patterns/master';
import { requiredEmptyClass } from '../users-roles/required-empty';
import type { CodeValueFormValues } from './code-value-types';
import { DateField } from './date-field';
import { FieldLabel } from './field-label';

const t = messages.commonCode.codeValue;

export type CodeValueFormMode = 'create' | 'edit';

export interface CodeValueFormPaneProps {
  mode: CodeValueFormMode;
  values: CodeValueFormValues;
  onChange: (patch: Partial<CodeValueFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export const CodeValueFormPane = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  isDirty,
  isSaving,
  onSave,
  onCancel,
}: CodeValueFormPaneProps) => {
  const codeId = useId();
  const nameId = useId();
  const orderId = useId();

  const formGrid = (
    <div className="form-grid">
      <div className="field-cell">
        <CodeLockLabel reason={codeLockReason} reasonId={`${codeId}-lock`}>
          <FieldLabel htmlFor={codeId} label={t.fields.code} required />
        </CodeLockLabel>
        <TextField
          id={codeId}
          value={values.code}
          placeholder={t.placeholders.code}
          onChange={(event) => onChange({ code: event.target.value })}
          disabled={codeLockReason !== null}
          trailingIcon={
            codeLockReason === null ? undefined : <LockedFieldIcon reason={codeLockReason} />
          }
          aria-describedby={codeLockReason === null ? undefined : `${codeId}-lock`}
          containerClassName={codeLockReason === null ? requiredEmptyClass(values.code) : undefined}
          error={fieldErrors.code}
          aria-required
        />
      </div>

      <div className="field-cell">
        <FieldLabel htmlFor={nameId} label={t.fields.codeName} required />
        <TextField
          id={nameId}
          value={values.codeName}
          placeholder={t.placeholders.codeName}
          onChange={(event) => onChange({ codeName: event.target.value })}
          containerClassName={requiredEmptyClass(values.codeName)}
          error={fieldErrors.codeName}
          aria-required
        />
      </div>

      <div className="field-cell">
        <FieldLabel htmlFor={orderId} label={t.fields.displayOrder} required />
        <TextField
          id={orderId}
          type="number"
          step={1}
          value={values.displayOrder}
          placeholder={t.placeholders.displayOrder}
          onChange={(event) => onChange({ displayOrder: event.target.value })}
          containerClassName={requiredEmptyClass(values.displayOrder)}
          error={fieldErrors.displayOrder}
          aria-required
        />
      </div>

      <DateField
        label={t.fields.effectiveFrom}
        value={values.effectiveFrom}
        onChange={(effectiveFrom) => onChange({ effectiveFrom })}
        error={fieldErrors.effectiveFrom}
      />

      <DateField
        label={t.fields.effectiveTo}
        value={values.effectiveTo}
        onChange={(effectiveTo) => onChange({ effectiveTo })}
        error={fieldErrors.effectiveTo}
      />
    </div>
  );

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onCancel}
      size="lg"
      title={mode === 'create' ? t.actions.add : t.actions.editTitle}
      closeOnBackdropClick={false}
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onCancel}>
            {messages.common.cancel}
          </Button>
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {mode === 'create' ? t.actions.add : messages.common.save}
          </Button>
        </>
      }
    >
      {banner}
      {formGrid}
    </Dialog>
  );
};
