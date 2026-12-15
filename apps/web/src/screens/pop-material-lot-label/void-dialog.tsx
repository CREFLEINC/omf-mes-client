import { messages } from '@omf-mes/i18n';

import { PuButton, PuDialog, PuIcon, PuNote } from '../../patterns/pop-uniform';
import { isUnprinted, type LabelLot } from './types';

const t = messages.popMaterialLotLabel.voidDialog;

export interface VoidDialogProps {
  lots: readonly LabelLot[];
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const VoidDialog = ({ lots, isSaving, error, onCancel, onConfirm }: VoidDialogProps) => {
  const printed = lots.filter((lot) => !isUnprinted(lot)).length;

  return (
    <PuDialog
      title={t.title}
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel} disabled={isSaving}>
            {t.cancel}
          </PuButton>
          <PuButton variant="danger" onClick={onConfirm} disabled={isSaving}>
            {t.confirm}
          </PuButton>
        </>
      }
    >
      <div className="mll-void">
        <span className="pu-label">{t.target(lots.length)}</span>
        <ul className="pu-mono mll-void-list">
          {lots.map((lot) => (
            <li key={lot.lotId}>{lot.lotNo}</li>
          ))}
        </ul>
        <p className="mll-void-warn">
          <PuIcon name="warn" />
          <span>
            {t.body}
            {printed > 0 ? <strong> {t.printed(printed)}</strong> : null}
          </span>
        </p>
        {error === null ? null : <PuNote tone="bad">{error}</PuNote>}
      </div>
    </PuDialog>
  );
};
