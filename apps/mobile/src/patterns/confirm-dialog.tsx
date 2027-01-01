import { Dialog } from '@crefle/web-ui';
import type { KeyboardEventHandler, ReactNode } from 'react';

import { Button } from './button';
import './confirm-dialog.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  cancelLabel?: string | undefined;
  cancelDisabled?: boolean;
  proceedLabel: string;
  proceedDisabled?: boolean;
  proceedDescribedBy?: string;
  onCancel: () => void;
  onProceed: () => void;
  onClose?: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
}

export const ConfirmDialog = ({
  open,
  title,
  children,
  cancelLabel,
  cancelDisabled = false,
  proceedLabel,
  proceedDisabled = false,
  proceedDescribedBy,
  onCancel,
  onProceed,
  onClose = onCancel,
  onKeyDown,
}: ConfirmDialogProps) => (
  <Dialog
    open={open}
    onClose={onClose}
    onKeyDown={onKeyDown}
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
            disabled={cancelDisabled}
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
