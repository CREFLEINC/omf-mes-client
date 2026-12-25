import { Dialog } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import { Button } from './button';
import './confirm-dialog.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  cancelLabel?: string | undefined;
  proceedLabel: string;
  proceedDisabled?: boolean;
  proceedDescribedBy?: string;
  onCancel: () => void;
  onProceed: () => void;
}

export const ConfirmDialog = ({
  open,
  title,
  children,
  cancelLabel,
  proceedLabel,
  proceedDisabled = false,
  proceedDescribedBy,
  onCancel,
  onProceed,
}: ConfirmDialogProps) => (
  <Dialog
    open={open}
    onClose={onCancel}
    title={title}
    size="sm"
    className="confirm-dialog"
    showCloseButton={false}
    footer={
      <>
        {cancelLabel === undefined ? null : (
          <Button
            variant="outlined"
            size="lg"
            className="confirm-dialog__action"
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
        )}
        <Button
          variant="filled"
          size="lg"
          className="confirm-dialog__action"
          disabled={proceedDisabled}
          aria-describedby={proceedDescribedBy}
          onClick={onProceed}
        >
          {proceedLabel}
        </Button>
      </>
    }
  >
    {children}
  </Dialog>
);
