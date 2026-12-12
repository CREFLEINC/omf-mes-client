import { Button, Dialog, Radio } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { TARGET_TYPES } from './application-targets';
import { SelectField } from './select-field';
import type { TargetOption } from './queries';

const t = messages.workCalendar.applications;

export interface ApplicationFormDialogProps {
  targetTypeCode: string;
  targetId: string;
  onChangeType: (targetTypeCode: string) => void;
  onChangeTarget: (targetId: string) => void;
  options: TargetOption[];
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onAssign: () => void;
}

export const ApplicationFormDialog = ({
  targetTypeCode,
  targetId,
  onChangeType,
  onChangeTarget,
  options,
  fieldErrors,
  banner,
  isSaving,
  onClose,
  onAssign,
}: ApplicationFormDialogProps) => {
  const groupId = useId();

  return (
    <Dialog
      className="dialog-icon-add"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={t.addTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving || targetId === ''} onClick={onAssign}>
            {t.add}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner}

        <div className="form-grid-full">
          <fieldset className="field-cell">
            <legend className="field-label">{t.targetType}</legend>
            <div className="check-group">
              <Radio
                name={groupId}
                value={TARGET_TYPES.plant}
                checked={targetTypeCode === TARGET_TYPES.plant}
                onChange={() => onChangeType(TARGET_TYPES.plant)}
              >
                {t.types.plant}
              </Radio>
              <Radio
                name={groupId}
                value={TARGET_TYPES.equipmentGroup}
                checked={targetTypeCode === TARGET_TYPES.equipmentGroup}
                onChange={() => onChangeType(TARGET_TYPES.equipmentGroup)}
              >
                {t.types.equipmentGroup}
              </Radio>
            </div>
          </fieldset>
        </div>

        <SelectField
          label={t.target}
          required
          options={options}
          value={targetId}
          onChange={onChangeTarget}
          error={fieldErrors.targetId}
          placeholder={t.targetPlaceholder}
          info={targetTypeCode === TARGET_TYPES.plant ? t.plantMovesNote : undefined}
        />
      </div>
    </Dialog>
  );
};
