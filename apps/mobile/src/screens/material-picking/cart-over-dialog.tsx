import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { ignoreScannerEnter } from './scanner-enter';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

interface CartOverDialogProps {
  items: readonly { key: string; itemCode: string; qty: string; cart: string }[];
  onBack: () => void;
  onIssue: () => void;
}

export const CartOverDialog = ({ items, onBack, onIssue }: CartOverDialogProps) => (
  <ConfirmDialog
    open
    title={t.cart.overTitle}
    cancelLabel={t.cart.overIssue}
    proceedLabel={t.cart.overBack}
    onCancel={onIssue}
    onProceed={onBack}
    onClose={onBack}
    onKeyDown={ignoreScannerEnter}
  >
    <ul className="list-box list-box--rows pick-rest">
      {items.map((item) => (
        <li key={item.key} className="pick-rest__item">
          <span className="pick-table__code">{item.itemCode}</span>
          <span>
            <strong>{item.qty}</strong> {t.cart.overSize(item.cart)}
          </span>
        </li>
      ))}
    </ul>
    <p className="picking-out__note">{t.cart.overEffect}</p>
  </ConfirmDialog>
);
