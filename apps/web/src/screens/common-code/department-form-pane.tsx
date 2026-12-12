import { Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { CodeLockLabel, LockedFieldIcon } from '../../patterns/master';
import { requiredEmptyClass } from '../users-roles/required-empty';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';
import type { DepartmentFormValues, SelectOption } from './types';

const t = messages.commonCode;

export type DepartmentFormMode = 'create' | 'edit';

export interface DepartmentFormPaneProps {
  mode: DepartmentFormMode;
  values: DepartmentFormValues;
  onChange: (patch: Partial<DepartmentFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  deactivateDisabledReason: string | null;
  parentOptions: SelectOption[];
  parentDisabledReason: string | null;
  businessUnitOptions: SelectOption[];
  isDirty: boolean;
  isLocked: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  onDeactivate: () => void;
}

export const DepartmentFormPane = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  deactivateDisabledReason,
  parentOptions,
  parentDisabledReason,
  businessUnitOptions,
  isDirty,
  isLocked,
  isSaving,
  onSave,
  onCancel,
  onDeactivate,
}: DepartmentFormPaneProps) => {
  const codeId = useId();
  const nameId = useId();

  const saveLabel = mode === 'create' ? t.actions.addDepartment : messages.common.save;

  const saveAction = (): ReactNode => {
    if (isSaving) {
      return (
        <Button disabled loading>
          {saveLabel}
        </Button>
      );
    }

    if (isLocked) {
      return <Button disabled>{saveLabel}</Button>;
    }

    return (
      <Button disabled={!isDirty} onClick={onSave}>
        {saveLabel}
      </Button>
    );
  };

  const formGrid = (
    <div className="form-grid">
      <div className="field-cell">
        <CodeLockLabel reason={codeLockReason} reasonId={`${codeId}-lock`}>
          <FieldLabel htmlFor={codeId} label={t.department.fields.departmentCode} required />
        </CodeLockLabel>
        <TextField
          id={codeId}
          value={values.departmentCode}
          placeholder={t.department.placeholders.departmentCode}
          onChange={(event) => onChange({ departmentCode: event.target.value })}
          disabled={codeLockReason !== null}
          trailingIcon={
            codeLockReason === null ? undefined : <LockedFieldIcon reason={codeLockReason} />
          }
          aria-describedby={codeLockReason === null ? undefined : `${codeId}-lock`}
          containerClassName={
            codeLockReason === null ? requiredEmptyClass(values.departmentCode) : undefined
          }
          error={fieldErrors.departmentCode}
          aria-required
        />
      </div>

      <div className="field-cell">
        <FieldLabel htmlFor={nameId} label={t.department.fields.departmentName} required />
        <TextField
          id={nameId}
          value={values.departmentName}
          placeholder={t.department.placeholders.departmentName}
          onChange={(event) => onChange({ departmentName: event.target.value })}
          containerClassName={requiredEmptyClass(values.departmentName)}
          error={fieldErrors.departmentName}
          aria-required
        />
      </div>

      <SelectField
        label={t.department.fields.parentDepartment}
        options={[{ value: '', label: t.department.values.noParent }, ...parentOptions]}
        value={values.parentDepartmentId}
        onChange={(value) => onChange({ parentDepartmentId: value })}
        disabled={parentDisabledReason !== null}
        disabledReason={mode === 'create' ? undefined : (parentDisabledReason ?? undefined)}
        error={fieldErrors.parentDepartmentId}
      />

      <SelectField
        label={t.department.fields.businessUnit}
        options={[{ value: '', label: t.values.empty }, ...businessUnitOptions]}
        value={values.businessUnitId}
        onChange={(value) => onChange({ businessUnitId: value })}
        error={fieldErrors.businessUnitId}
      />
    </div>
  );

  if (mode === 'create') {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        onClose={onCancel}
        size="lg"
        title={t.actions.addDepartment}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          <>
            <Button variant="outlined" onClick={onCancel}>
              {messages.common.cancel}
            </Button>
            {saveAction()}
          </>
        }
      >
        {banner}
        {formGrid}
      </Dialog>
    );
  }

  return (
    <section className="pane" aria-label={t.panes.departmentForm}>
      <div className="pane-heading-row users-roles-heading">
        <h3 className="pane-title">{t.panes.departmentForm}</h3>
        <div className="users-roles-account-actions">
          <Button
            variant="outlined"
            size="sm"
            disabled={deactivateDisabledReason !== null}
            title={deactivateDisabledReason ?? undefined}
            leadingIcon={<Icon name="block" size={18} />}
            onClick={onDeactivate}
          >
            {messages.common.deactivate}
          </Button>
        </div>
      </div>
      {banner}

      {formGrid}

      <div className="form-actions">
        <Button variant="outlined" disabled={!isDirty} onClick={onCancel}>
          {messages.common.cancel}
        </Button>

        {saveAction()}
      </div>
    </section>
  );
};
