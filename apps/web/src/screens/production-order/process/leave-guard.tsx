import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useBlocker } from 'react-router';

const t = messages.common.unsavedLeave;

export interface DiscardDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export const DiscardDialog = ({ onCancel, onConfirm }: DiscardDialogProps) => (
  <Dialog
    className="dialog-icon-undo"
    open
    size="sm"
    title={t.title}
    showCloseButton={false}
    onClose={onCancel}
    footer={
      <>
        <Button variant="outlined" onClick={onCancel}>
          {t.keep}
        </Button>
        <Button onClick={onConfirm}>{t.confirm}</Button>
      </>
    }
  >
    <p className="dialog-text">{t.body}</p>
  </Dialog>
);

export const LeaveGuard = ({ when }: { when: boolean }) => {
  const blocker = useBlocker(when);
  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);
  if (blocker.state !== 'blocked') return null;
  return <DiscardDialog onCancel={() => blocker.reset()} onConfirm={() => blocker.proceed()} />;
};
