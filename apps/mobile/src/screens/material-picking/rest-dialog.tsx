import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { ignoreScannerEnter } from './scanner-enter';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

interface RestDialogProps {
  open: boolean;
  items: readonly { key: string; itemCode: string; qty: string }[];
  onKeepPicking: () => void;
  onIssue: () => void;
}

export const RestDialog = ({ open, items, onKeepPicking, onIssue }: RestDialogProps) => (
  <ConfirmDialog
    open={open}
    title={t.rest.title}
    cancelLabel={t.rest.issue}
    proceedLabel={t.rest.keepPicking}
    onCancel={onIssue}
    onProceed={onKeepPicking}
    onClose={onKeepPicking}
    onKeyDown={ignoreScannerEnter}
  >
    <ul className="list-box list-box--rows pick-rest">
      {items.map((item) => (
        <li key={item.key} className="pick-rest__item">
          <span className="pick-table__code">{item.itemCode}</span>
          <strong>{item.qty}</strong>
        </li>
      ))}
    </ul>
    <p className="picking-out__note">{t.rest.effect}</p>
  </ConfirmDialog>
);
