import { Button, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { CodeLockLabel, codeLockMessage, type Editability } from '../../patterns/master';
import { DisabledAction } from './disabled-action';
import { FieldLabel } from './field-label';
import { requiredEmptyClass } from './required-empty';
import type { RoleFormValues } from './types';

const t = messages.usersRoles;

export type RoleFormMode = 'create' | 'edit';

export interface RoleFormPaneProps {
  mode: RoleFormMode;
  values: RoleFormValues;
  onChange: (patch: Partial<RoleFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  editability: Editability | null;
  deactivateDisabledReason: string | null;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  onDeactivate: () => void;
  showHeading?: boolean;
  showActions?: boolean;
}

export const RoleFormPane = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  editability,
  deactivateDisabledReason,
  isDirty,
  isSaving,
  onSave,
  onCancel,
  onDeactivate,
  showHeading = false,
  showActions = true,
}: RoleFormPaneProps) => {
  const roleCodeId = useId();
  const roleNameId = useId();
  const descriptionId = useId();
  const saveLabel = mode === 'create' ? t.actions.addRole : messages.common.save;

  const codeLockReason = editability === null ? null : codeLockMessage(editability);
  const codeLockNote =
    codeLockReason === null
      ? null
      : editability?.reason === 'REFERENCED'
        ? t.role.codeInUse
        : codeLockReason;
  const codeLockNoteId = useId();

  return (
    <section className="pane users-roles-pane users-roles-user-pane" aria-label={t.panes.roleForm}>
      {showHeading && (
        <div className="pane-heading-row users-roles-heading">
          <h3 className="pane-title">{t.panes.roleForm}</h3>
          {mode === 'edit' && (
            <div className="users-roles-account-actions">
              <Button
                variant="outlined"
                size="sm"
                disabled={deactivateDisabledReason !== null}
                leadingIcon={<Icon name="block" size={18} />}
                onClick={onDeactivate}
              >
                {messages.common.deactivate}
              </Button>
            </div>
          )}
        </div>
      )}
      {banner}

      <div className="form-grid">
        <div className="field-cell">
          <div className="users-roles-label-row">
            <CodeLockLabel reason={codeLockNote} reasonId={codeLockNoteId}>
              <FieldLabel htmlFor={roleCodeId} label={t.role.fields.roleCode} required />
            </CodeLockLabel>
          </div>
          <TextField
            id={roleCodeId}
            value={values.roleCode}
            placeholder={t.role.placeholders.roleCode}
            containerClassName={
              codeLockReason === null ? requiredEmptyClass(values.roleCode) : undefined
            }
            onChange={(event) => onChange({ roleCode: event.target.value })}
            error={fieldErrors.roleCode}
            disabled={codeLockReason !== null}
            aria-describedby={codeLockNote === null ? undefined : codeLockNoteId}
            aria-required
          />
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={roleNameId} label={t.role.fields.roleName} required />
          <TextField
            id={roleNameId}
            value={values.roleName}
            placeholder={t.role.placeholders.roleName}
            containerClassName={requiredEmptyClass(values.roleName)}
            onChange={(event) => onChange({ roleName: event.target.value })}
            error={fieldErrors.roleName}
            aria-required
          />
        </div>

        <div className="field-cell users-roles-role-description">
          <FieldLabel
            htmlFor={descriptionId}
            label={t.role.fields.description}
            optionalMark={t.user.optionalMark}
          />
          <TextField
            id={descriptionId}
            value={values.description}
            placeholder={t.role.placeholders.description}
            onChange={(event) => onChange({ description: event.target.value })}
            error={fieldErrors.description}
          />
        </div>
      </div>

      {showActions && (
        <div className="form-actions">
          {mode === 'edit' &&
            (deactivateDisabledReason === null ? (
              <div className="field-cell form-actions-secondary">
                <Button variant="outlined" onClick={onDeactivate}>
                  {messages.common.deactivate}
                </Button>
              </div>
            ) : (
              <DisabledAction
                label={messages.common.deactivate}
                reason={deactivateDisabledReason}
                className="form-actions-secondary"
              />
            ))}

          <Button variant="outlined" disabled={mode === 'edit' && !isDirty} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          {isDirty || isSaving ? (
            <Button disabled={isSaving} loading={isSaving} onClick={onSave}>
              {saveLabel}
            </Button>
          ) : (
            <DisabledAction
              variant="filled"
              label={saveLabel}
              reason={
                mode === 'create' ? t.actionReasons.addRoleNoInput : t.actionReasons.saveNoChanges
              }
            />
          )}
        </div>
      )}
    </section>
  );
};
