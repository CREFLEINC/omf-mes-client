import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import {
  DialogSection,
  type LocationFact,
  LocationFacts,
  LocationIdentity,
  type LocationIdentityProps,
} from './location-identity';
import type { LocationFormValues } from './types';

export interface LocationFormDialogProps {
  open: boolean;
  onClose: () => void;
  warehouseLabel: string;
  parentLabel: string;
  subject: LocationIdentityProps['subject'];
  values: LocationFormValues;
  onChange: (patch: Partial<LocationFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  systemLocked: boolean;
  canToggleActive: boolean;
  isActive: boolean;
  isReady: boolean;
  onToggleActive: () => void;
  onDelete?: (() => void) | undefined;
  isSaving: boolean;
  onSave: () => void;
  isDirty?: boolean;
  itemsSlot?: ReactNode;
  labelSlot?: ReactNode;
}

const t = messages.warehouseLocation;

export const LocationFormDialog = ({
  open,
  onClose,
  warehouseLabel,
  parentLabel,
  subject,
  values,
  onChange,
  fieldErrors,
  banner,
  canToggleActive,
  isActive,
  isReady,
  onToggleActive,
  onDelete,
  isSaving,
  onSave,
  isDirty = true,
  itemsSlot,
  labelSlot,
}: LocationFormDialogProps) => {
  const facts: LocationFact[] =
    values.parentLocationId === ''
      ? [{ label: t.fields.warehouse, value: warehouseLabel, error: fieldErrors.parentLocationId }]
      : [
          { label: t.fields.warehouse, value: warehouseLabel },
          {
            label: t.fields.parentLocation,
            value: parentLabel,
            error: fieldErrors.parentLocationId,
          },
        ];
  const showStateActions = onDelete !== undefined || canToggleActive;

  return (
    <Dialog
      className="location-dialog dialog-icon-edit"
      open={open}
      onClose={onClose}
      size="lg"
      title={t.dialog.editTitle}
      footer={
        <>
          {showStateActions && (
            <div className="location-dialog-footer-start">
              {onDelete !== undefined && (
                <Button
                  variant="outlined"
                  className="location-danger-button"
                  leadingIcon={<Icon name="delete" size={18} />}
                  disabled={!isReady}
                  onClick={onDelete}
                >
                  {t.deleteLocation.confirm}
                </Button>
              )}
              {canToggleActive && (
                <Button
                  variant="text"
                  className="location-state-button"
                  leadingIcon={<Icon name={isActive ? 'block' : 'restart_alt'} size={18} />}
                  disabled={!isReady}
                  onClick={onToggleActive}
                >
                  {isActive ? messages.common.deactivate : t.actions.activate}
                </Button>
              )}
            </div>
          )}
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={!isReady || isSaving || !isDirty} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      <div className="location-dialog-body">
        <LocationIdentity
          subject={subject}
          code={values.locationCode}
          alias={values.aliasName}
          isActive={isActive}
        />
        {fieldErrors.locationCode !== undefined && (
          <span className="field-error">{fieldErrors.locationCode}</span>
        )}
        <LocationFacts
          facts={[
            ...facts,
            {
              label: t.fields.aliasName,
              value: values.aliasName,
              error: fieldErrors.aliasName,
              edit: { onChange: (aliasName) => onChange({ aliasName }), disabled: !isReady },
            },
          ]}
        />

        {itemsSlot}
        {labelSlot}
      </div>
    </Dialog>
  );
};
