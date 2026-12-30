import { Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import '../../patterns/item-sheet.css';

const t = messages.materialPicking.bags;

export interface OtherAction {
  label: string;
  note: string;
  disabled: boolean;
  onPick: () => void;
}

interface OtherActionsProps {
  open: boolean;
  actions: readonly OtherAction[];
  onClose: () => void;
}

export const OtherActions = ({ open, actions, onClose }: OtherActionsProps) => {
  const id = useId();

  return (
    <Dialog open={open} onClose={onClose} title={t.moreTitle} size="sm" className="item-sheet">
      <div className="other-actions">
        {actions.map((action, index) => (
          <button
            key={action.label}
            type="button"
            aria-label={action.label}
            aria-describedby={`${id}-${String(index)}`}
            disabled={action.disabled}
            onClick={() => {
              onClose();
              action.onPick();
            }}
          >
            <span>
              <strong>{action.label}</strong>
              <small id={`${id}-${String(index)}`}>{action.note}</small>
            </span>
            <Icon name="chevron_right" size={20} />
          </button>
        ))}
      </div>
    </Dialog>
  );
};
