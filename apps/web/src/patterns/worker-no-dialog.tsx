import { AlertBanner, Button, Dialog, TextField, type ButtonSize } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { NumericKeypad } from '@omf-mes/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const keypad = messages.popChrome.workerNoDialog;

const POP_TOUCH_SIZE: ButtonSize = '2xl';

export interface WorkerNoDialogProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  isChecking: boolean;
  error: string | null;
  errorAction?: ReactNode;
  onCancel: () => void;
  onSubmit: (workerNo: string) => void;
  onDraftChange?: () => void;
}

const DIGITS_ONLY = /\D/gu;

export const WorkerNoDialog = ({
  open,
  title,
  confirmLabel,
  cancelLabel,
  isChecking,
  error,
  errorAction,
  onCancel,
  onSubmit,
  onDraftChange,
}: WorkerNoDialogProps) => {
  const [draft, setDraft] = useState('');
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    setDraft('');
    fieldRef.current?.focus();
  }, [open]);

  const change = (value: string) => {
    setDraft(value.replace(DIGITS_ONLY, ''));
    onDraftChange?.();
  };

  const canSubmit = draft.trim() !== '' && !isChecking;
  const submit = () => {
    if (canSubmit) onSubmit(draft.trim());
  };

  return (
    <Dialog
      className="dialog-icon-badge"
      open={open}
      onClose={onCancel}
      title={title}
      showCloseButton={false}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="outlined" size={POP_TOUCH_SIZE} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button size={POP_TOUCH_SIZE} onClick={submit}>
            {isChecking ? keypad.checking : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="worker-no-dialog">
        <TextField
          label={keypad.fieldLabel}
          value={draft}
          size="xl"
          ref={fieldRef}
          containerClassName="worker-no-dialog-field"
          inputMode="none"
          data-pop-scan="keys"
          autoComplete="off"
          onChange={(event) => {
            change(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;

            event.preventDefault();
            submit();
          }}
        />
        <NumericKeypad
          value={draft}
          onChange={change}
          label={keypad.keypadLabel}
          backspaceLabel={keypad.backspace}
          clearLabel={keypad.clear}
          disabled={isChecking}
          keySize={POP_TOUCH_SIZE}
          className="worker-no-keypad"
        />
        {error !== null && (
          <div className="banner-slot">
            <AlertBanner variant="error" action={errorAction}>
              {error}
            </AlertBanner>
          </div>
        )}
      </div>
    </Dialog>
  );
};
