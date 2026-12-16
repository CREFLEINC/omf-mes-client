import { Button, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

import { UsageChip } from '../../patterns/usage-chip';
import { FieldLabel } from './field-label';
import { requiredEmptyClass } from './required-empty';
import { SelectField } from './select-field';
import type { SelectOption, UserFormValues } from './types';

const t = messages.usersRoles;

export type UserFormMode = 'create' | 'edit';

export interface UserFormPaneProps {
  mode: UserFormMode;
  values: UserFormValues;
  onChange: (patch: Partial<UserFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  departmentOptions: SelectOption[];
  plantOptions?: SelectOption[];
  statusOptions: SelectOption[];
  statusDisabledReason: string | null;
  isActive: boolean;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  showActions?: boolean;
  showHeading?: boolean;
  onDeactivate: () => void;
  onActivate: () => void;
  onResetPassword: () => void;
  workerField?: ReactNode;
  createExtraField?: ReactNode;
}

const ValueField = ({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className: string;
}) => {
  const labelId = useId();

  return (
    <div className={`field-cell ${className}`}>
      <span className="field-label users-roles-locked-label">
        <span id={labelId}>{label}</span>
      </span>
      <p className="readonly-value" aria-labelledby={labelId}>
        {value}
      </p>
    </div>
  );
};

export const UserFormPane = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  departmentOptions,
  plantOptions = [],
  statusOptions,
  statusDisabledReason,
  isActive,
  isDirty,
  isSaving,
  onSave,
  onCancel,
  showActions = true,
  showHeading = true,
  onDeactivate,
  onActivate,
  onResetPassword,
  workerField,
  createExtraField,
}: UserFormPaneProps) => {
  const loginIdId = useId();
  const passwordId = useId();
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  const userNameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const saveLabel = mode === 'create' ? t.actions.addUser : t.actions.saveInfo;

  return (
    <section className="pane users-roles-pane users-roles-user-pane" aria-label={t.panes.userForm}>
      {showHeading && (
        <div className="pane-heading-row users-roles-heading">
          <h3 className="pane-title">{t.panes.userForm}</h3>
          {mode === 'edit' && !isActive && <UsageChip isActive={false} />}
          {mode === 'edit' && (
            <div className="users-roles-account-actions">
              <Button
                variant="outlined"
                size="sm"
                className="app-button-neutral"
                leadingIcon={<Icon name="key" size={18} />}
                onClick={onResetPassword}
              >
                {t.actions.resetPassword}
              </Button>
              {isActive ? (
                <Button
                  variant="outlined"
                  size="sm"
                  leadingIcon={<Icon name="person_off" size={18} />}
                  onClick={onDeactivate}
                >
                  {messages.common.deactivate}
                </Button>
              ) : (
                <Button
                  variant="outlined"
                  size="sm"
                  leadingIcon={<Icon name="restart_alt" size={18} />}
                  onClick={onActivate}
                >
                  {t.actions.activate}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {banner}

      <div
        className={
          mode === 'create'
            ? 'form-grid users-roles-user-form urf-create'
            : 'form-grid users-roles-user-form'
        }
      >
        {mode === 'create' ? (
          <div className="field-cell urf-login">
            <FieldLabel htmlFor={loginIdId} label={t.user.fields.loginId} required />
            <TextField
              id={loginIdId}
              value={values.loginId}
              placeholder={t.user.placeholders.loginId}
              containerClassName={requiredEmptyClass(values.loginId)}
              autoComplete="off"
              onChange={(event) => onChange({ loginId: event.target.value })}
              error={fieldErrors.loginId}
              aria-required
            />
          </div>
        ) : (
          <ValueField className="urf-login" label={t.user.fields.loginId} value={values.loginId} />
        )}

        {mode === 'create' ? (
          <div className="field-cell urf-password">
            <FieldLabel htmlFor={passwordId} label={t.user.fields.initialPassword} required />
            <div className="users-roles-password-field">
              <TextField
                id={passwordId}
                type={isPasswordShown ? 'text' : 'password'}
                className="users-roles-password-input"
                autoComplete="new-password"
                value={values.password}
                placeholder={t.user.placeholders.initialPassword}
                containerClassName={requiredEmptyClass(values.password)}
                onChange={(event) => onChange({ password: event.target.value })}
                error={fieldErrors.password}
                aria-required
              />
              <IconButton
                icon={isPasswordShown ? 'visibility_off' : 'visibility'}
                size="sm"
                aria-label={isPasswordShown ? t.user.hidePassword : t.user.showPassword}
                onClick={() => {
                  setIsPasswordShown((shown) => !shown);
                }}
              />
            </div>
          </div>
        ) : null}

        <div className="field-cell urf-name">
          <FieldLabel htmlFor={userNameId} label={t.user.fields.userName} required />
          <TextField
            id={userNameId}
            value={values.userName}
            placeholder={t.user.placeholders.userName}
            containerClassName={requiredEmptyClass(values.userName)}
            onChange={(event) => onChange({ userName: event.target.value })}
            error={fieldErrors.userName}
            aria-required
          />
        </div>

        <SelectField
          className="urf-dept"
          label={t.user.fields.department}
          optionalMark={t.user.optionalMark}
          wide
          searchPlaceholder={t.filters.departmentSearchPlaceholder}
          options={departmentOptions}
          value={values.departmentId}
          onChange={(value) => onChange({ departmentId: value })}
          error={fieldErrors.departmentId}
        />

        {mode === 'create' && (
          <SelectField
            className={`urf-plant ${requiredEmptyClass(values.plantId)}`}
            label={t.user.fields.plant}
            required
            wide
            options={plantOptions}
            value={values.plantId}
            placeholder={t.user.placeholders.plant}
            onChange={(value) => onChange({ plantId: value })}
            error={fieldErrors.plantId}
          />
        )}

        <div className="field-cell urf-email">
          <FieldLabel
            htmlFor={emailId}
            label={t.user.fields.email}
            optionalMark={t.user.optionalMark}
          />
          <TextField
            id={emailId}
            value={values.email}
            placeholder={t.user.placeholders.email}
            onChange={(event) => onChange({ email: event.target.value })}
            error={fieldErrors.email}
          />
        </div>

        <div className="field-cell urf-phone">
          <FieldLabel
            htmlFor={phoneId}
            label={t.user.fields.phoneNumber}
            optionalMark={t.user.optionalMark}
          />
          <TextField
            id={phoneId}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={values.phoneNumber}
            placeholder={t.user.placeholders.phoneNumber}
            onChange={(event) => onChange({ phoneNumber: event.target.value })}
            error={fieldErrors.phoneNumber}
          />
        </div>

        <SelectField
          className="urf-status"
          label={t.user.fields.status}
          options={statusOptions}
          value={values.statusCode}
          placeholder={mode === 'create' ? t.user.statusDefault : undefined}
          onChange={(value) => onChange({ statusCode: value })}
          disabled={statusDisabledReason !== null}
          disabledReason={statusDisabledReason ?? undefined}
          error={fieldErrors.statusCode}
        />
        {mode === 'create' && createExtraField}
      </div>

      {showActions && (
        <div className="form-actions">
          <Button variant="outlined" disabled={mode === 'edit' && !isDirty} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {saveLabel}
          </Button>
        </div>
      )}

      {mode === 'edit' && workerField}
    </section>
  );
};
