import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { NumericKeypad } from '@omf-mes/ui';
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { playErrorTone } from '../../patterns/error-tone';
import { useDeviceTokenState } from '../../patterns/load-failure';
import { LocalNetworkNotice } from '../../patterns/local-network';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession, type Worker } from '../../patterns/worker-session';
import { loadWorkerDirectory, type WorkerEntry } from './directory';
import { UnregisterDevice } from './unregister';
import { autoSignInOf, isDeadEnd, verifyWorkerNo, type SignInResult } from './verify';
import './sign-in.css';

const t = messages.deviceRegistration.signIn;

const HOME_PATH = '/screens';

const MAX_WORKER_NO_LENGTH = 50;

export const WorkerSignInScreen = () => {
  useScreenTitle(t.title, { compact: true });
  const navigate = useNavigate();
  const { worker, signIn, signOut } = useWorkerSession();

  const [entry, setEntry] = useState('');
  const [directory, setDirectory] = useState<WorkerEntry[] | null | undefined>(undefined);
  const [rejected, setRejected] = useState<SignInResult | null>(null);
  const entryId = useId();
  const messageId = useId();
  const unknown = rejected?.kind === 'unknown';
  const token = useDeviceTokenState();
  const expired = token.state === 'dead';

  useEffect(() => {
    let cancelled = false;

    void loadWorkerDirectory()
      .catch(() => null)
      .then((entries) => {
        if (!cancelled) {
          setDirectory(entries);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const enter = (next: Worker) => {
    signIn(next);
    setEntry('');
    setRejected(null);
    void navigate(HOME_PATH);
  };

  const reject = (result: SignInResult) => {
    setRejected(result);
    playErrorTone();
  };

  const confirm = () => {
    const result = verifyWorkerNo(directory ?? null, entry);

    if (result.kind === 'ok') {
      enter(result.worker);
      return;
    }

    reject(result);
  };

  const change = () => {
    signOut();
    setEntry('');
    setRejected(null);
    token.recheck();
  };

  if (worker !== null) {
    return (
      <div className="worker-sign-in">
        <LocalNetworkNotice />

        <Card bordered aria-label={t.current.label}>
          <Card.Header>{`${worker.workerName} · ${worker.workerNo}`}</Card.Header>
          <Card.Body>
            <p>{t.current.notice}</p>
          </Card.Body>
        </Card>

        <Button variant="outlined" size="xl" onClick={change}>
          {t.change}
        </Button>

        <Button
          variant="filled"
          size="2xl"
          disabled={expired}
          onClick={() => {
            void navigate(HOME_PATH);
          }}
        >
          {t.toWork}
        </Button>

      </div>
    );
  }

  if (expired) {
    return (
      <div className="worker-sign-in">
        <LocalNetworkNotice />

        <UnregisterDevice
          trigger={(open) => (
            <Button variant="text" size="xl" onClick={open}>
              {t.unregister.open}
            </Button>
          )}
        />
      </div>
    );
  }

  return (
    <div className="worker-sign-in">
      <LocalNetworkNotice />

      <div className="worker-sign-in__entry">
        <label htmlFor={entryId} className="worker-sign-in__label">
          {t.label}
        </label>
        <input
          id={entryId}
          className={
            unknown ? 'worker-sign-in__pin worker-sign-in__pin--error' : 'worker-sign-in__pin'
          }
          value={entry}
          readOnly
          aria-invalid={unknown || undefined}
          aria-describedby={unknown ? messageId : undefined}
        />
        {unknown ? (
          <p id={messageId} className="worker-sign-in__message worker-sign-in__message--error">
            {t.unknown}
          </p>
        ) : null}
      </div>

      <NumericKeypad
        value={entry}
        onChange={(typed) => {
          const next = unknown && typed.length > entry.length ? typed.slice(entry.length) : typed;

          setEntry(next);
          setRejected(null);

          const matched = autoSignInOf(directory ?? null, next);

          if (matched !== null) {
            enter(matched);
            return;
          }

          if (isDeadEnd(directory ?? null, next)) {
            reject({ kind: 'unknown' });
          }
        }}
        maxLength={MAX_WORKER_NO_LENGTH}
        label={t.keypad.label}
        backspaceLabel={t.keypad.backspace}
        backspaceGlyph={<Icon name="backspace" size={24} />}
        clearLabel={t.keypad.clear}
      />

      <Button
        variant="filled"
        size="2xl"
        disabled={entry === '' || directory === null}
        onClick={confirm}
      >
        {t.confirm}
      </Button>

      {directory === null ? <AlertBanner variant="warning" title={t.noDirectory} /> : null}

    </div>
  );
};
