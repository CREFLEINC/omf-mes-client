import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, type ReactNode } from 'react';
import { useBlocker } from 'react-router';

const t = messages.common.unsavedLeave;

export interface DiscardDialogProps {
  body?: ReactNode;
  title?: string;
  showCloseButton?: boolean;
  stayLabel?: string;
  leaveLabel?: string;
  size?: 'sm' | 'md';
  onStay: () => void;
  onLeave: () => void;
}

export const DiscardDialog = ({
  body = t.body,
  title = t.title,
  showCloseButton = false,
  stayLabel = t.keep,
  leaveLabel = t.confirm,
  size = 'sm',
  onStay,
  onLeave,
}: DiscardDialogProps) => (
  <Dialog
    className="dialog-icon-undo"
    open
    title={title}
    size={size}
    showCloseButton={showCloseButton}
    onClose={onStay}
    footer={
      <>
        <Button variant="outlined" onClick={onStay}>
          {stayLabel}
        </Button>
        <Button onClick={onLeave}>{leaveLabel}</Button>
      </>
    }
  >
    {typeof body === 'string' ? <p className="dialog-text">{body}</p> : body}
  </Dialog>
);

export interface LeaveGuardProps {
  when: boolean;
  watchedParams?: readonly string[];
  bypassRef?: { current: boolean };
  discardBody?: ReactNode;
  discardTitle?: string;
  showCloseButton?: boolean;
  stayLabel?: string;
  leaveLabel?: string;
  size?: 'sm' | 'md';
}

export const LeaveGuard = ({
  when,
  watchedParams = [],
  bypassRef,
  discardBody,
  discardTitle,
  showCloseButton,
  stayLabel,
  leaveLabel,
  size,
}: LeaveGuardProps) => {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!when || bypassRef?.current === true) return false;
    if (currentLocation.pathname !== nextLocation.pathname) return true;
    const current = new URLSearchParams(currentLocation.search);
    const next = new URLSearchParams(nextLocation.search);
    return watchedParams.some((name) => current.get(name) !== next.get(name));
  });
  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);
  if (blocker.state !== 'blocked') return null;
  return (
    <DiscardDialog
      body={discardBody}
      title={discardTitle}
      showCloseButton={showCloseButton}
      stayLabel={stayLabel}
      leaveLabel={leaveLabel}
      size={size}
      onStay={() => blocker.reset()}
      onLeave={() => blocker.proceed()}
    />
  );
};
