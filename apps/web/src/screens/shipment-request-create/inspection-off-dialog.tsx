import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.shipmentRequestCreate.inspectionOff;

export interface InspectionOffDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

/** OQC 기준이 있는 품목의 「검사」를 끌 때 묻는다(omf-all-around#496). */
export const InspectionOffDialog = ({ onCancel, onConfirm }: InspectionOffDialogProps) => (
  <Dialog
    open
    size="sm"
    className="dialog-icon-warning"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.title}
    onClose={onCancel}
    footer={
      <>
        <Button variant="outlined" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button onClick={onConfirm}>{t.confirm}</Button>
      </>
    }
  >
    {t.description.map((line) => (
      <p key={line}>{line}</p>
    ))}
  </Dialog>
);
