import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

const t = messages.common.deselectConfirm;

export const DeselectConfirmDialog = ({
  onConfirm,
  onClose,
}: {
  onConfirm: () => void;
  onClose: () => void;
}) => (
  <Dialog
    className="dialog-icon-warning"
    open
    size="sm"
    title={t.title}
    onClose={onClose}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button onClick={onConfirm}>{t.confirm}</Button>
      </>
    }
  >
    <p>{t.body}</p>
  </Dialog>
);

export interface DeselectConfirm {
  request: (hasInput: boolean, deselect: () => void) => void;
  dialog: ReactNode;
}

export const useDeselectConfirm = (
  renderDialog?: (props: { onConfirm: () => void; onClose: () => void }) => ReactNode,
): DeselectConfirm => {
  const [pending, setPending] = useState<{ deselect: () => void } | null>(null);

  const request = (hasInput: boolean, deselect: () => void): void => {
    if (hasInput) setPending({ deselect });
    else deselect();
  };

  const props = {
    onConfirm: () => {
      const current = pending;
      setPending(null);
      current?.deselect();
    },
    onClose: () => setPending(null),
  };

  return {
    request,
    dialog:
      pending === null ? null : (renderDialog?.(props) ?? <DeselectConfirmDialog {...props} />),
  };
};
