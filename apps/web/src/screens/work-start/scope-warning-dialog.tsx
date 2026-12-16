import { messages } from '@omf-mes/i18n';

import { PuButton, PuDialog } from '../../patterns/pop-uniform';

const t = messages.workStart.scopeWarning;

const reasonText = (kind: 'equipment' | 'line', plannedEquipment: string | null): string => {
  if (kind === 'line') return t.otherLine;

  return plannedEquipment === null ? t.otherEquipmentUnnamed : t.otherEquipment(plannedEquipment);
};

export const ScopeWarningDialog = ({
  workOrderNo,
  kind,
  plannedEquipment,
  terminalEquipment,
  onClose,
  onConfirm,
}: {
  workOrderNo: string;
  kind: 'equipment' | 'line';
  plannedEquipment: string | null;
  terminalEquipment: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) => (
  <PuDialog
    title={kind === 'line' ? t.titleLine : t.titleEquipment}
    onClose={onClose}
    footer={
      <>
        <PuButton onClick={onClose}>{messages.popUniform.dialog.close}</PuButton>
        <PuButton variant="primary" onClick={onConfirm}>
          {t.confirm}
        </PuButton>
      </>
    }
  >
    <p className="pu-dialog-text">
      <b>{workOrderNo}</b> {reasonText(kind, plannedEquipment)}
    </p>
    <p className="pu-dialog-text">
      {terminalEquipment === null ? t.questionHere : t.question(terminalEquipment)}
    </p>
  </PuDialog>
);
