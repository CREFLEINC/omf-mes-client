import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import type { DataScopeDraft } from './data-scope-draft';
import { dataScopeBlockMessage, dataScopeBlockReason } from './data-scope-validation';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.usersRoles;

export interface DataScopeFormDialogProps {
  draft: DataScopeDraft;
  isNew: boolean;
  otherDrafts: readonly DataScopeDraft[];
  businessUnitOptions: SelectOption[];
  plantOptions: SelectOption[];
  onClose: () => void;
  onConfirm: (draft: DataScopeDraft) => void;
}

export const DataScopeFormDialog = ({
  draft,
  isNew,
  otherDrafts,
  businessUnitOptions,
  plantOptions,
  onClose,
  onConfirm,
}: DataScopeFormDialogProps) => {
  const [values, setValues] = useState<DataScopeDraft>(draft);

  const blockReason = dataScopeBlockReason(values, otherDrafts);

  const change = (patch: Partial<DataScopeDraft>) => {
    setValues((prev) => ({ ...prev, ...patch }));
  };

  return (
    <Dialog
      className={isNew ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      size="md"
      title={isNew ? t.scope.dialog.addTitle : t.scope.dialog.editTitle}
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>

          <Button
            disabled={blockReason !== null}
            onClick={() => {
              onConfirm(values);
            }}
          >
            {isNew ? t.scope.dialog.add : t.scope.dialog.apply}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <SelectField
          className="no-optional-mark"
          label={t.scope.fields.businessUnit}
          {...(isNew ? { info: t.scope.dialog.addLead } : {})}
          wide
          options={[{ value: '', label: t.scope.dialog.allBusinessUnits }, ...businessUnitOptions]}
          value={values.businessUnitId}
          onChange={(value) => {
            change({ businessUnitId: value });
          }}
        />

        <SelectField
          className="no-optional-mark"
          label={t.scope.fields.plant}
          wide
          options={[{ value: '', label: t.scope.dialog.allPlants }, ...plantOptions]}
          value={values.plantId}
          onChange={(value) => {
            change({ plantId: value });
          }}
        />
      </div>

      {blockReason !== null && blockReason !== 'targetRequired' && (
        <p
          className="iqc-inspection-action-note users-roles-dialog-note"
          data-tone="info"
          role="status"
        >
          <Icon name="info" size={16} aria-hidden />
          {dataScopeBlockMessage(blockReason)}
        </p>
      )}
    </Dialog>
  );
};
