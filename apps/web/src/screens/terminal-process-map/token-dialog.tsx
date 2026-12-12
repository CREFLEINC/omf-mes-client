import { AlertBanner, Button, Dialog, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { QrCode } from '@omf-mes/ui';
import { useEffect, useState } from 'react';

import { formatMoment, type TokenView } from './types';

const t = messages.terminalProcessMap;

export interface TokenDialogProps {
  token: TokenView | null;
  terminalCode: string;
  onClose: () => void;
}

type CopyResult = 'unavailable' | 'denied' | 'failed';

export interface TokenPanelProps {
  token: TokenView;
  terminalCode: string;
}

export const TokenPanel = ({ token, terminalCode }: TokenPanelProps) => {
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const toast = useToast();

  useEffect(() => {
    setCopyResult(null);
  }, [token]);

  const copyCode = async () => {
    if (window.isSecureContext === false || typeof navigator.clipboard?.writeText !== 'function') {
      setCopyResult('unavailable');
      return;
    }
    try {
      await navigator.clipboard.writeText(token.token);
      setCopyResult(null);
      toast.show({ variant: 'success', description: t.token.copied });
    } catch (error) {
      setCopyResult(
        error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'failed',
      );
    }
  };

  return (
    <div className="terminal-map-token-panel">
      <p className="terminal-map-token-lead">{t.token.lead}</p>
      <div className="token-figure">
        <QrCode value={token.token} label={`${terminalCode} ${t.token.imageLabel}`} />
      </div>
      <Button
        variant="outlined"
        className="terminal-map-token-copy"
        onClick={() => void copyCode()}
      >
        {t.token.copy}
      </Button>
      <p className="field-note terminal-map-token-hint">{t.token.textOmitted}</p>
      {copyResult === 'unavailable' ? (
        <AlertBanner className="terminal-map-notice" variant="warning">
          {t.token.copyUnavailable}
        </AlertBanner>
      ) : null}
      {copyResult === 'failed' ? (
        <AlertBanner className="terminal-map-notice" variant="error">
          {t.token.copyError}
        </AlertBanner>
      ) : null}
      {copyResult === 'denied' ? (
        <AlertBanner className="terminal-map-notice" variant="error">
          {t.token.copyFailed}
        </AlertBanner>
      ) : null}
      <dl className="token-meta terminal-map-token-meta">
        <dt>{t.token.issuedAt}</dt>
        <dd>{formatMoment(token.issuedAt)}</dd>
        <dt>{t.token.expiresAt}</dt>
        <dd>{token.expiresAt === null ? t.token.noExpiry : formatMoment(token.expiresAt)}</dd>
      </dl>
    </div>
  );
};

export const TokenDialog = ({ token, terminalCode, onClose }: TokenDialogProps) => (
  <Dialog
    open={token !== null}
    onClose={onClose}
    title={t.token.title}
    className="dialog-icon-key terminal-map-form-dialog terminal-map-token-dialog"
    showCloseButton={false}
    closeOnBackdropClick={false}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {t.token.close}
      </Button>
    }
  >
    {token !== null && <TokenPanel token={token} terminalCode={terminalCode} />}
  </Dialog>
);
