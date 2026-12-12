import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { codeLabel, PLACEHOLDER_HISTORY_TYPES, PLACEHOLDER_RESULT_CODES } from './code-options';
import { updatesMaster, type CalibrationDraft } from './form-draft';
import type { SelectOption } from './types';

const t = messages.gaugeCalibration;

export const summarize = (draft: CalibrationDraft, equipmentLabel: string): string => {
  const parts = [
    equipmentLabel,
    codeLabel(draft.historyTypeCode, PLACEHOLDER_HISTORY_TYPES),
    draft.performedOn,
    codeLabel(draft.resultCode, PLACEHOLDER_RESULT_CODES),
  ];

  if (draft.nextDueOn !== '') parts.push(t.confirm.validUntil(draft.nextDueOn));
  if (draft.agencyName.trim() !== '') parts.push(draft.agencyName.trim());

  return parts.filter((part) => part.trim() !== '').join(' · ');
};

export interface SaveConfirmDialogProps {
  open: boolean;
  draft: CalibrationDraft;
  equipmentOptions: SelectOption[];
  isSaving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const SaveConfirmDialog = ({
  open,
  draft,
  equipmentOptions,
  isSaving,
  onConfirm,
  onCancel,
}: SaveConfirmDialogProps) => {
  const equipmentLabel =
    equipmentOptions.find((option) => option.value === draft.equipment)?.label ?? draft.equipment;

  return (
    <Dialog
      className="dialog-icon-check"
      open={open}
      onClose={onCancel}
      title={t.confirm.title}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="outlined" onClick={onCancel} disabled={isSaving}>
            {t.confirm.cancel}
          </Button>
          <Button onClick={onConfirm} disabled={isSaving}>
            {t.confirm.submit}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog">
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{t.confirm.caption}</span>
          <strong>{equipmentLabel}</strong>
          <span>{summarize(draft, '')}</span>
        </div>
        <p>{t.confirm.question}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
          <Icon name="warning" size={16} aria-hidden />
          {t.confirm.lead}
        </p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {updatesMaster(draft) ? t.confirm.masterEffect : t.confirm.noMasterEffect}
        </p>
      </div>
    </Dialog>
  );
};
