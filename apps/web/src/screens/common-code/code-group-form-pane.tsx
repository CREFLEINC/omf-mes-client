import { Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { CodeLockLabel, LockedFieldIcon } from '../../patterns/master';
import { requiredEmptyClass } from '../users-roles/required-empty';
import { FieldLabel } from './field-label';
import type { CodeGroupFormValues } from './types';

const t = messages.commonCode;

export type CodeGroupFormMode = 'create' | 'edit';

export interface CodeGroupFormPaneProps {
  mode: CodeGroupFormMode;
  values: CodeGroupFormValues;
  onChange: (patch: Partial<CodeGroupFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  deactivateDisabledReason: string | null;
  isDirty: boolean;
  isLocked: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  onDeactivate: () => void;
}

export const CodeGroupFormPane = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  deactivateDisabledReason,
  isDirty,
  isLocked,
  isSaving,
  onSave,
  onCancel,
  onDeactivate,
}: CodeGroupFormPaneProps) => {
  const codeId = useId();
  const nameId = useId();
  const descriptionId = useId();

  const saveLabel = mode === 'create' ? t.actions.addCodeGroup : messages.common.save;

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
          <FieldLabel htmlFor={codeId} label={t.codeGroup.fields.groupCode} required />
        </CodeLockLabel>
        <TextField
          id={codeId}
          value={values.groupCode}
          placeholder={t.codeGroup.placeholders.groupCode}
          onChange={(event) => onChange({ groupCode: event.target.value })}
          disabled={codeLockReason !== null}
          trailingIcon={
            codeLockReason === null ? undefined : <LockedFieldIcon reason={codeLockReason} />
          }
          aria-describedby={codeLockReason === null ? undefined : `${codeId}-lock`}
          containerClassName={
            codeLockReason === null ? requiredEmptyClass(values.groupCode) : undefined
          }
          error={fieldErrors.groupCode}
          aria-required
        />
      </div>

      <div className="field-cell">
        <FieldLabel htmlFor={nameId} label={t.codeGroup.fields.groupName} required />
        <TextField
          id={nameId}
          value={values.groupName}
          placeholder={t.codeGroup.placeholders.groupName}
          onChange={(event) => onChange({ groupName: event.target.value })}
          containerClassName={requiredEmptyClass(values.groupName)}
          error={fieldErrors.groupName}
          aria-required
        />
      </div>

      <div className="field-cell form-grid-full">
        <FieldLabel htmlFor={descriptionId} label={t.codeGroup.fields.description} />
        <TextField
          id={descriptionId}
          value={values.description}
          placeholder={t.codeGroup.placeholders.description}
          onChange={(event) => onChange({ description: event.target.value })}
          error={fieldErrors.description}
        />
      </div>
    </div>
  );

  if (mode === 'create') {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        onClose={onCancel}
        size="lg"
        title={t.actions.addCodeGroup}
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
    <section className="pane" aria-label={t.panes.codeGroupForm}>
      <div className="pane-heading-row users-roles-heading">
        <h3 className="pane-title">{t.panes.codeGroupForm}</h3>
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
