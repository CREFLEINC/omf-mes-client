import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { PuIcon } from './icon';
import { PuButton } from './layout';

const t = messages.popUniform;

let dialogSeq = 0;
const openDialogs = new Set<number>();

export const PuDialog = ({
  title,
  children,
  onClose,
  footer,
  wide = false,
  closeLabel,
  ariaLabel,
  keyboard,
  closeInHead = false,
}: {
  title?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
  closeLabel?: string;
  ariaLabel?: string;
  keyboard?: ReactNode;
  closeInHead?: boolean;
}) => {
  const titleId = useId();
  const hasTitle = title !== undefined && title !== null;

  const [seq] = useState(() => {
    dialogSeq += 1;
    return dialogSeq;
  });
  useEffect(() => {
    openDialogs.add(seq);
    return () => {
      openDialogs.delete(seq);
    };
  }, [seq]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && Math.max(...openDialogs) === seq) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, seq]);

  const hasKeyboard = keyboard !== undefined;
  const showKeyboard = hasKeyboard && keyboard !== null && keyboard !== false;

  return createPortal(
    <div className={hasKeyboard ? 'pu-overlay has-keyboard' : 'pu-overlay'}>
      <div
        className={[
          'pu-dialog',
          wide && 'wide',
          !hasTitle && 'no-head',
          hasKeyboard && 'has-keyboard',
        ]
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={hasTitle ? titleId : undefined}
        aria-label={hasTitle ? undefined : ariaLabel}
      >
        {hasTitle && (
          <div className="pu-dialog-head">
            <h3 id={titleId}>{title}</h3>
            {closeInHead && (
              <PuButton className="pu-dialog-head-close" onClick={onClose}>
                {closeLabel ?? t.dialog.close}
              </PuButton>
            )}
          </div>
        )}
        <div className="pu-dialog-body">{children}</div>
        {!(closeInHead && hasTitle) && (
          <div className="pu-dialog-foot">
            {footer ?? <PuButton onClick={onClose}>{closeLabel ?? t.dialog.close}</PuButton>}
          </div>
        )}
        {showKeyboard && (
          <div
            className="pu-kbd-dock"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
          >
            <div className="pu-kbd-dock-inner">{keyboard}</div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export const PuConfirm = ({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  confirmDisabled = false,
}: {
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  confirmDisabled?: boolean;
}) => (
  <PuDialog
    title={title}
    onClose={onCancel}
    footer={
      <>
        <PuButton onClick={onCancel} disabled={busy}>
          {cancelLabel ?? t.dialog.cancel}
        </PuButton>
        <PuButton variant="primary" onClick={onConfirm} disabled={busy || confirmDisabled}>
          {confirmLabel}
        </PuButton>
      </>
    }
  >
    {typeof children === 'string' ? <p className="pu-dialog-text">{children}</p> : children}
  </PuDialog>
);

export const PuHelpButton = ({
  title,
  children,
  closeLabel,
}: {
  title: ReactNode;
  children: ReactNode;
  closeLabel?: string;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="pu-btn sm icon"
        aria-label={t.help}
        title={t.help}
        onClick={() => {
          setOpen(true);
        }}
      >
        <PuIcon name="help" />
      </button>
      {open && (
        <PuDialog
          title={title}
          wide
          closeLabel={closeLabel}
          onClose={() => {
            setOpen(false);
          }}
        >
          {children}
        </PuDialog>
      )}
    </>
  );
};

export type PuToastTone = 'ok' | 'info' | 'warn' | 'bad';

interface ToastState {
  id: number;
  message: string;
  tone: PuToastTone;
}

const listeners = new Set<(toast: ToastState | null) => void>();
let lastId = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

export const puToast = (message: string, tone: PuToastTone = 'ok'): void => {
  lastId += 1;
  const toast = { id: lastId, message, tone };
  listeners.forEach((listener) => {
    listener(toast);
  });
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    listeners.forEach((listener) => {
      listener(null);
    });
  }, 2600);
};

const TOAST_ICON = { ok: 'ok', info: 'info', warn: 'warn', bad: 'bad' } as const;

export const PuToastHost = () => {
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    listeners.add(setToast);
    return () => {
      listeners.delete(setToast);
    };
  }, []);

  return (
    <div aria-live="polite" role="status">
      {toast !== null && (
        <div key={toast.id} className={`pu-toast ${toast.tone}`}>
          <PuIcon name={TOAST_ICON[toast.tone]} />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};
