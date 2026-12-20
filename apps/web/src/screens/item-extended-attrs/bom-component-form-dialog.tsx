import { AlertBanner, Button, Dialog, SkeletonText, Switch } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { ItemSpecSuffix } from '../../patterns/item-spec';

import type { BomComponentFormValues } from './bom-component-mappers';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.itemExtendedAttrs.component;

export interface BomComponentFormDialogProps {
  itemCode: string | null;
  itemName: string;
  loadError: ReactNode;
  values: BomComponentFormValues | null;
  onChange: (patch: Partial<BomComponentFormValues>) => void;
  routingOperationOptions: (selected: string) => SelectOption[];
  routingOperationDisabledReason?: string;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
}

export const BomComponentFormDialog = ({
  itemCode,
  itemName,
  loadError,
  values,
  onChange,
  routingOperationOptions,
  routingOperationDisabledReason,
  fieldErrors,
  banner,
  isDirty,
  isSaving,
  onSave,
  onClose,
}: BomComponentFormDialogProps) => {
  const canSave = values !== null && isDirty && !isSaving;

  const body = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (values === null) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    return (
      <div className="form-grid">
        <SelectField
          label={t.fields.routingOperation}
          options={[
            { value: '', label: t.values.unassigned },
            ...routingOperationOptions(values.routingOperationId),
          ]}
          value={values.routingOperationId}
          onChange={(value) => onChange({ routingOperationId: value })}
          disabled={routingOperationDisabledReason !== undefined}
          disabledReason={routingOperationDisabledReason}
          error={fieldErrors.routingOperationId}
          wide
        />

        <div className="field-cell">
          <Switch
            label={t.fields.lotTraceRequired}
            checked={values.lotTraceRequired}
            onChange={(event) => onChange({ lotTraceRequired: event.target.checked })}
          />
        </div>

        <div className="field-cell">
          <Switch
            label={t.fields.backflushAllowed}
            checked={values.backflushAllowed}
            onChange={(event) => onChange({ backflushAllowed: event.target.checked })}
          />
        </div>
      </div>
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      className="dialog-icon-edit bom-component-dialog"
      title={
        <span className="bom-component-dialog__title">
          <span>{t.dialog.title}</span>
          <span className="bom-component-dialog__item">
            {itemCode === null ? null : <b>{itemCode}</b>}
            <span>
              {itemName}
              <ItemSpecSuffix of={{ itemCode }} />
            </span>
          </span>
        </span>
      }
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={!canSave} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      {body()}
    </Dialog>
  );
};
