import type { ItemProductionLine } from '@omf-mes/api-client';
import { Button, Dialog, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import type { CodeOption } from './code-options';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';

const t = messages.equipmentMaster.itemLines;

export interface ItemLineFormValues {
  itemId: string;
  productionLineId: string;
  isDefault: boolean;
  priorityNo: string;
  isActive: boolean;
  remarks: string;
}

export const emptyItemLineValues = (productionLineId = ''): ItemLineFormValues => ({
  itemId: '',
  productionLineId,
  isDefault: true,
  priorityNo: '100',
  isActive: true,
  remarks: '',
});

export const itemLineValuesOf = (row: ItemProductionLine): ItemLineFormValues => ({
  itemId: String(row.itemId),
  productionLineId: String(row.productionLineId),
  isDefault: row.isDefault,
  priorityNo: String(row.priorityNo),
  isActive: row.isActive,
  remarks: row.remarks ?? '',
});

const PRIORITY_TEXT = /^\d+$/;

export const itemLineErrors = (values: ItemLineFormValues): Record<string, string> => ({
  ...(values.itemId === '' ? { itemId: t.validation.required } : {}),
  ...(values.productionLineId === '' ? { productionLineId: t.validation.required } : {}),
  ...(PRIORITY_TEXT.test(values.priorityNo.trim()) ? {} : { priorityNo: t.validation.priorityNo }),
});

export interface ItemLineDialogProps {
  target: ItemProductionLine | null;
  plantId: string;
  values: ItemLineFormValues;
  onChange: (patch: Partial<ItemLineFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  lineOptions: CodeOption[];
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
}

export const ItemLineDialog = ({
  target,
  plantId,
  values,
  onChange,
  fieldErrors,
  banner,
  lineOptions,
  isSaving,
  onSave,
  onClose,
}: ItemLineDialogProps) => {
  const itemFieldId = useId();
  const defaultId = useId();
  const activeId = useId();
  const itemErrorId = `${itemFieldId}-error`;
  const isEdit = target !== null;

  return (
    <Dialog
      className={isEdit ? 'dialog-icon-edit' : 'dialog-icon-add'}
      open
      onClose={() => {
        if (!isSaving) onClose();
      }}
      title={isEdit ? t.editTitle : t.createTitle}
      size="md"
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onSave} loading={isSaving}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      <div className="form-grid">
        <div className="form-grid-full field-cell">
          <FieldLabel htmlFor={itemFieldId} label={t.fields.item} required={!isEdit} />
          {isEdit ? (
            <p id={itemFieldId} className="item-line-dialog-item">
              <span className="bom-tree-code">{target.itemCode}</span> {target.itemName}
            </p>
          ) : (
            <>
              <ItemSelect
                id={itemFieldId}
                plantId={plantId}
                placeholder={t.placeholders.item}
                value={values.itemId === '' ? null : values.itemId}
                onChange={(value) => onChange({ itemId: value })}
                invalid={fieldErrors.itemId !== undefined}
                aria-required
                aria-describedby={fieldErrors.itemId === undefined ? undefined : itemErrorId}
              />
              {fieldErrors.itemId !== undefined && (
                <span id={itemErrorId} className="field-error">
                  {fieldErrors.itemId}
                </span>
              )}
            </>
          )}
        </div>
        <SelectField
          label={t.fields.line}
          required
          options={lineOptions}
          value={values.productionLineId}
          onChange={(value) => onChange({ productionLineId: value })}
          error={fieldErrors.productionLineId}
          placeholder={t.placeholders.line}
        />
        <TextField
          label={t.fields.priorityNo}
          placeholder={t.placeholders.priorityNo}
          inputMode="numeric"
          required
          value={values.priorityNo}
          onChange={(event) => onChange({ priorityNo: event.target.value })}
          error={fieldErrors.priorityNo}
        />
        <div className="field-cell">
          <FieldLabel htmlFor={defaultId} label={t.fields.isDefault} info={t.info.isDefault} />
          <Switch
            id={defaultId}
            checked={values.isDefault}
            onChange={(event) => onChange({ isDefault: event.target.checked })}
          />
        </div>
        {isEdit && (
          <div className="field-cell">
            <FieldLabel htmlFor={activeId} label={t.fields.isActive} info={t.info.isActive} />
            <Switch
              id={activeId}
              checked={values.isActive}
              onChange={(event) => onChange({ isActive: event.target.checked })}
            />
          </div>
        )}
        <div className="form-grid-full">
          <TextField
            label={t.fields.remarks}
            placeholder={t.placeholders.remarks}
            fullWidth
            value={values.remarks}
            onChange={(event) => onChange({ remarks: event.target.value })}
            error={fieldErrors.remarks}
          />
        </div>
      </div>
    </Dialog>
  );
};
