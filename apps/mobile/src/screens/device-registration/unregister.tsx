import { Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { useDeviceRegistration } from '../../patterns/device-registration';
import { DialogNote } from '../../patterns/dialog-note';
import { useOutbox } from '../../patterns/outbox';
import '../../patterns/confirm-dialog.css';
import { Words } from '../../patterns/words';
import { useWorkerSession } from '../../patterns/worker-session';
import './unregister.css';

const t = messages.deviceRegistration.signIn.unregister;

export interface UnregisterGuard {
  terminalCode: string | null;
}

export interface UnregisterDeviceProps {
  trigger: (open: () => void) => ReactNode;
  guard?: UnregisterGuard;
}

const sameCode = (typed: string, code: string): boolean =>
  typed.trim().toUpperCase() === code.trim().toUpperCase();

export const UnregisterDevice = ({ trigger, guard }: UnregisterDeviceProps) => {
  const { signOut } = useWorkerSession();
  const [asking, setAsking] = useState(false);
  const [releaseFailed, setReleaseFailed] = useState(false);
  const [typed, setTyped] = useState('');
  const { unregister } = useDeviceRegistration();
  const { loaded, pending, rejected: returned, discardAll } = useOutbox();

  const release = async () => {
    try {
      await discardAll();
      await unregister();
    } catch {
      setReleaseFailed(true);
      return;
    }

    signOut();
  };

  const open = () => {
    setAsking(true);
    setReleaseFailed(false);
    setTyped('');
  };

  const blocked = guard !== undefined && loaded && pending + returned.length > 0;
  const code = guard?.terminalCode ?? null;
  const codeMatches = code === null || sameCode(typed, code);

  return (
    <>
      {trigger(open)}

      {releaseFailed ? <DialogNote tone="error" title={t.failed} /> : null}

      <Dialog
        open={asking}
        size="sm"
        className="confirm-dialog device-unregister__dialog"
        closeOnBackdropClick={false}
        showCloseButton={false}
        onClose={() => {
          setAsking(false);
        }}
        title={
          <span className="device-unregister__title">{blocked ? t.blocked.title : t.title}</span>
        }
        footer={
          <div className="device-unregister__actions">
            <Button
              variant="outlined"
              size="xl"
              onClick={() => {
                setAsking(false);
              }}
            >
              {blocked ? t.blocked.close : t.cancel}
            </Button>
            {blocked ? null : (
              <Button
                variant="filled"
                size="xl"
                disabled={!loaded || !codeMatches}
                onClick={() => {
                  setAsking(false);
                  setReleaseFailed(false);
                  void release();
                }}
              >
                {t.confirm}
              </Button>
            )}
          </div>
        }
      >
        <div className="device-unregister__body">
          {blocked ? null : <p className="device-unregister__notice">{t.notice}</p>}
          {!loaded ? <p>{t.counting}</p> : null}
          {loaded && pending > 0 ? (
            <DialogNote
              tone="warning"
              title={blocked ? t.blocked.pending(String(pending)) : t.pending(String(pending))}
            />
          ) : null}
          {loaded && returned.length > 0 ? (
            <DialogNote
              tone="warning"
              title={
                blocked
                  ? t.blocked.returned(String(returned.length))
                  : t.returned(String(returned.length))
              }
            />
          ) : null}
          {blocked ? (
            <p className="device-unregister__notice">
              <Words text={t.blocked.notice} />
            </p>
          ) : null}
          {guard !== undefined && loaded && !blocked && code !== null ? (
            <div className="device-unregister__code">
              <p>
                <Words text={t.code.prompt(code)} />
              </p>
              <TextField
                aria-label={t.code.label}
                value={typed}
                placeholder={t.code.label}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                fullWidth
                onChange={(event) => {
                  setTyped(event.target.value);
                }}
              />
            </div>
          ) : null}
        </div>
      </Dialog>
    </>
  );
};
