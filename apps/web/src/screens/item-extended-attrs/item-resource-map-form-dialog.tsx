import { Button, Checkbox, Dialog, TextField } from '@crefle/web-ui';
import type { ItemResourceMap } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

import { ResourcePickerInput } from '../../patterns/resource-picker';
import { FieldLabel } from './field-label';
import {
  isSameItemResourceMapValues,
  type ItemResourceMapFormValues,
} from './item-resource-map-draft';
import { validateItemResourceMap } from './item-resource-map-validation';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.itemExtendedAttrs.itemResourceMap;

const codeName = (code: string | null, name: string | null): string =>
  code === null ? '' : `${code} · ${name ?? ''}`;

export interface ItemResourceMapFormDialogProps {
  row: ItemResourceMap | null;
  initialValues: ItemResourceMapFormValues;
  plantId: number;
  plantLabel: string;
  rows: readonly ItemResourceMap[];
  processOptions: (selected: string) => SelectOption[];
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onSave: (values: ItemResourceMapFormValues) => void;
}

export const ItemResourceMapFormDialog = ({
  row,
  initialValues,
  plantId,
  plantLabel,
  rows,
  processOptions,
  fieldErrors,
  banner,
  isSaving,
  onClose,
  onSave,
}: ItemResourceMapFormDialogProps) => {
  const [values, setValues] = useState<ItemResourceMapFormValues>(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const equipmentId = useId();
  const moldId = useId();
  const priorityId = useId();
  const remarksId = useId();
  const moldChangeId = useId();
  const purgeId = useId();
  const [labels, setLabels] = useState({
    equipment: codeName(row?.equipmentCode ?? null, row?.equipmentName ?? null),
    mold: codeName(row?.moldCode ?? null, row?.moldName ?? null),
  });

  const canSetDefault = row === null || row.isActive;

  const editingId = row?.itemResourceMapId ?? null;
  const isDirty = row === null || !isSameItemResourceMapValues(values, initialValues);
  const shownErrors = { ...fieldErrors, ...errors };

  const change = (patch: Partial<ItemResourceMapFormValues>) => {
    setValues((prev) => ({ ...prev, ...patch }));

    setErrors((prev) => {
      const next = { ...prev };
      for (const field of Object.keys(patch)) delete next[field];

      if ('processId' in patch || 'equipmentId' in patch || 'moldId' in patch) {
        delete next.equipmentId;
        delete next.moldId;
      }

      return next;
    });
  };

  const handleSave = () => {
    const found = validateItemResourceMap(values, rows, editingId);
    setErrors(found);

    if (Object.keys(found).length > 0) return;

    onSave(values);
  };

  return (
    <Dialog
      className={row === null ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      size="lg"
      title={row === null ? t.dialog.addTitle(plantLabel) : t.dialog.editTitle(plantLabel)}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={handleSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      <div className="form-grid">
        <div className="field-cell">
          <FieldLabel htmlFor={equipmentId} label={t.fields.equipment} />
          <ResourcePickerInput
            id={equipmentId}
            kind="equipment"
            plantId={plantId}
            valueLabel={values.equipmentId === '' ? '' : labels.equipment}
            invalid={shownErrors.equipmentId !== undefined}
            aria-describedby={
              shownErrors.equipmentId === undefined ? undefined : `${equipmentId}-error`
            }
            onPick={(picked) => {
              setLabels((prev) => ({ ...prev, equipment: `${picked.code} · ${picked.name}` }));
              change({ equipmentId: String(picked.id) });
            }}
            onClear={() => change({ equipmentId: '' })}
          />
          {shownErrors.equipmentId !== undefined && (
            <span id={`${equipmentId}-error`} className="field-error">
              {shownErrors.equipmentId}
            </span>
          )}
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={moldId} label={t.fields.mold} />
          <ResourcePickerInput
            id={moldId}
            kind="mold"
            plantId={plantId}
            valueLabel={values.moldId === '' ? '' : labels.mold}
            invalid={shownErrors.moldId !== undefined}
            aria-describedby={shownErrors.moldId === undefined ? undefined : `${moldId}-error`}
            onPick={(picked) => {
              setLabels((prev) => ({ ...prev, mold: `${picked.code} · ${picked.name}` }));
              change({ moldId: String(picked.id) });
            }}
            onClear={() => change({ moldId: '' })}
          />
          {shownErrors.moldId !== undefined && (
            <span id={`${moldId}-error`} className="field-error">
              {shownErrors.moldId}
            </span>
          )}
        </div>

        <SelectField
          label={t.fields.process}
          options={[
            { value: '', label: t.values.allProcesses },
            ...processOptions(values.processId),
          ]}
          value={values.processId}
          onChange={(processId) => change({ processId })}
          error={shownErrors.processId}
          wide
        />

        <div className="field-cell">
          <FieldLabel htmlFor={priorityId} label={t.fields.priorityNo} required />
          <TextField
            id={priorityId}
            type="number"
            min={0}
            step={1}
            placeholder={t.placeholders.priorityNo}
            value={values.priorityNo}
            onChange={(event) => change({ priorityNo: event.target.value })}
            error={shownErrors.priorityNo}
            aria-required
          />
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={moldChangeId} label={t.fields.moldChangeMinutes} />
          <TextField
            id={moldChangeId}
            type="number"
            min={0}
            max={1440}
            step={1}
            placeholder={t.placeholders.minutes}
            value={values.moldChangeMinutes}
            onChange={(event) => change({ moldChangeMinutes: event.target.value })}
            error={shownErrors.moldChangeMinutes}
          />
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={purgeId} label={t.fields.purgeMinutes} />
          <TextField
            id={purgeId}
            type="number"
            min={0}
            max={1440}
            step={1}
            placeholder={t.placeholders.minutes}
            value={values.purgeMinutes}
            onChange={(event) => change({ purgeMinutes: event.target.value })}
            error={shownErrors.purgeMinutes}
          />
        </div>

        {canSetDefault && (
          <div className="field-cell field-cell-unlabeled">
            <Checkbox
              checked={values.isDefault}
              onChange={(event) => change({ isDefault: event.target.checked })}
            >
              {t.fields.isDefault}
            </Checkbox>
          </div>
        )}

        <div className="field-cell">
          <FieldLabel htmlFor={remarksId} label={t.fields.remarks} />
          <TextField
            id={remarksId}
            placeholder={t.placeholders.remarks}
            value={values.remarks}
            onChange={(event) => change({ remarks: event.target.value })}
            error={shownErrors.remarks}
          />
        </div>
      </div>
    </Dialog>
  );
};
