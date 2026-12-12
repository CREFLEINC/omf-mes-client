import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { CodeLockTextField } from '../../patterns/master';
import { GROUP_TYPE_OPTIONS, type CodeOption } from './code-options';
import { SelectField } from './select-field';
import { NAME_VI_MAX } from './mappers';
import type { GroupFormValues } from './types';

export type LocationField = 'defaultFgLocationId';
const LOCATION_FIELDS: {
  field: LocationField;
  label: 'defaultFgLocation';
}[] = [{ field: 'defaultFgLocationId', label: 'defaultFgLocation' }];

export interface GroupFormPaneProps {
  mode: 'create' | 'edit';
  values: GroupFormValues;
  onChange: (patch: Partial<GroupFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  plantOptions: CodeOption[];
  parentOptions: CodeOption[];
  locationOptions: Record<LocationField, CodeOption[]>;
  locationNote?: string;
  departmentOptions: CodeOption[];
  departmentNote?: string;
  isActive: boolean;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  onDeactivate: () => void;
  actions?: boolean;
}

const t = messages.equipmentMaster;

export const GroupFormPane = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  plantOptions,
  parentOptions,
  locationOptions,
  locationNote,
  departmentOptions,
  departmentNote,
  isActive,
  isDirty,
  isSaving,
  onSave,
  onCancel,
  onDeactivate,
  actions = true,
}: GroupFormPaneProps) => {
  const deactivateNoteId = useId();

  return (
    <section
      className="equipment-master-form"
      aria-label={mode === 'create' ? t.form.createTitle : t.form.editTitle}
    >
      {banner}

      <div className="form-grid">
        <SelectField
          label={t.fields.plant}
          placeholder={t.form.plantPlaceholder}
          required={mode === 'create'}
          options={plantOptions}
          value={values.plantId}
          onChange={(value) => onChange({ plantId: value })}
          disabled={mode === 'edit'}
          error={fieldErrors.plantId}
        />

        <CodeLockTextField
          lockReason={codeLockReason}
          label={t.fields.groupCode}
          placeholder={
            mode === 'create' ? messages.common.codeAutoPlaceholder : t.form.codePlaceholder
          }
          required={mode === 'edit'}
          value={values.groupCode}
          onChange={(event) => onChange({ groupCode: event.target.value })}
          error={fieldErrors.groupCode}
        />

        <TextField
          label={t.fields.groupName}
          placeholder={t.form.namePlaceholder}
          required
          value={values.groupName}
          onChange={(event) => onChange({ groupName: event.target.value })}
          error={fieldErrors.groupName}
        />

        <TextField
          label={t.fields.nameVi}
          placeholder={t.form.nameViPlaceholder}
          lang="vi"
          maxLength={NAME_VI_MAX}
          value={values.nameVi}
          onChange={(event) => onChange({ nameVi: event.target.value })}
          error={fieldErrors.nameVi}
        />

        <SelectField
          label={t.fields.groupType}
          placeholder={t.form.typePlaceholder}
          required
          options={GROUP_TYPE_OPTIONS}
          value={values.groupTypeCode}
          onChange={(value) => onChange({ groupTypeCode: value })}
          error={fieldErrors.groupTypeCode}
        />

        <SelectField
          label={t.fields.department}
          options={departmentOptions}
          value={values.departmentId}
          onChange={(value) => onChange({ departmentId: value })}
          note={departmentNote}
          info={t.form.departmentHelp}
          error={fieldErrors.departmentId}
        />

        <SelectField
          label={t.fields.parentGroup}
          options={parentOptions}
          value={values.parentGroupId}
          onChange={(value) => onChange({ parentGroupId: value })}
          info={mode === 'edit' ? t.actionReasons.parentExcludesSelfAndDescendants : undefined}
          error={fieldErrors.parentGroupId}
        />

        {LOCATION_FIELDS.map(({ field, label }) => (
          <SelectField
            key={field}
            label={t.fields[label]}
            options={locationOptions[field]}
            value={values[field]}
            onChange={(value) => onChange({ [field]: value })}
            note={locationNote}
            error={fieldErrors[field]}
          />
        ))}

        {mode === 'edit' && isActive && (
          <div className="equipment-master-deactivate-cell">
            <div className="field-cell">
              <Button
                variant="outlined"
                disabled={isDirty}
                aria-describedby={isDirty ? deactivateNoteId : undefined}
                onClick={onDeactivate}
              >
                {messages.common.deactivate}
              </Button>
              {isDirty && (
                <span id={deactivateNoteId} className="visually-hidden">
                  {t.actionReasons.deactivateNeedsCleanForm}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {actions && (
        <div className="form-actions">
          <Button variant="outlined" disabled={!isDirty} onClick={onCancel}>
            {messages.common.cancel}
          </Button>
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        </div>
      )}
    </section>
  );
};
