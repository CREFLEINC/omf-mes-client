import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';

const markAutofocus = (element: HTMLButtonElement | null): void => {
  element?.setAttribute('autofocus', '');
};

const t = messages.usersRoles.dialog;

export interface ResetPasswordDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
  banner: ReactNode;
}

export const ResetPasswordDialog = ({
  open,
  onClose,
  onConfirm,
  isSaving,
  banner,
}: ResetPasswordDialogProps) => (
  <Dialog
    className="dialog-icon-password"
    open={open}
    onClose={onClose}
    size="md"
    title={t.resetPasswordTitle}
    closeOnBackdropClick={false}
    showCloseButton={false}
    footer={
      <>
        <Button ref={markAutofocus} variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button loading={isSaving} disabled={isSaving} onClick={onConfirm}>
          {t.resetPasswordConfirm}
        </Button>
      </>
    }
  >
    {banner}
    <div className="users-roles-worker-dialog">
      <p className="users-roles-question-row">
        {t.resetPasswordQuestion}
        <InfoTip text={t.resetPasswordDescription} />
      </p>
    </div>
  </Dialog>
);

export interface IssuedPassword {
  loginId: string;
  temporaryPassword: string;
}

export interface TemporaryPasswordDialogProps {
  issued: IssuedPassword | null;
  onClose: () => void;
}

export const TemporaryPasswordDialog = ({ issued, onClose }: TemporaryPasswordDialogProps) => {
  const [copyResult, setCopyResult] = useState<'copied' | 'failed' | null>(null);

  useEffect(() => {
    setCopyResult(null);
  }, [issued]);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyResult('copied');
    } catch {
      setCopyResult('failed');
    }
  };

  if (issued === null) return null;

  return (
    <Dialog
      className="dialog-icon-password"
      open
      onClose={onClose}
      size="sm"
      title={t.temporaryPasswordTitle}
      closeOnBackdropClick={false}
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <div className="temp-password-body">
        <AlertBanner variant="warning">{t.temporaryPasswordLead}</AlertBanner>
        <dl className="token-meta temp-password-facts">
          <dt>{messages.usersRoles.user.fields.loginId}</dt>
          <dd>{issued.loginId}</dd>
          <dt>{t.temporaryPasswordLabel}</dt>
          <dd>
            <code>{issued.temporaryPassword}</code>
          </dd>
        </dl>
        <p>{t.temporaryPasswordNextLogin}</p>
        <Button variant="outlined" onClick={() => void copy(issued.temporaryPassword)}>
          {t.temporaryPasswordCopy}
        </Button>
        {copyResult === 'copied' ? <p role="status">{t.temporaryPasswordCopied}</p> : null}
        {copyResult === 'failed' ? (
          <AlertBanner variant="error">{t.temporaryPasswordCopyFailed}</AlertBanner>
        ) : null}
      </div>
    </Dialog>
  );
};
