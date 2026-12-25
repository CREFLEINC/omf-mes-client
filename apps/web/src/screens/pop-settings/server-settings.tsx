import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import {
  isIpv4,
  isPort,
  serverTargetOf,
  serverTargetShell,
  splitServerTarget,
  type ServerTargetState,
  type ServerTestResult,
} from '../../patterns/pop-server-target';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuConfirm,
  PuField,
  PuInput,
  PuKeypad,
  PuKv,
  PuNote,
  PuSection,
  puToast,
  type PuKey,
} from '../../patterns/pop-uniform';

const t = messages.popChrome.settingsScreen.server;
const settingsText = messages.popChrome.settingsScreen;

type Field = 'host' | 'port';

export const pressServerKey = (field: Field, value: string, key: PuKey): string => {
  if (key === 'back') return value.slice(0, -1);
  if (key === '.' && field === 'port') return value;
  const max = field === 'host' ? 15 : 5;
  return value.length >= max ? value : value + key;
};

type Check =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'done'; target: string; result: ServerTestResult };

export const ServerSettings = ({
  above,
  below,
  showLockedHint = true,
  hasKeypad = true,
}: {
  above?: ReactNode;
  below?: ReactNode;
  showLockedHint?: boolean;
  hasKeypad?: boolean;
} = {}) => {
  const [shell] = useState(serverTargetShell);
  const { workerNo } = usePopIdentity();
  const [state, setState] = useState<ServerTargetState | null>(null);
  const [current, setCurrent] = useState<'checking' | boolean>('checking');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('');
  const [target, setTarget] = useState<Field | null>('host');
  const [check, setCheck] = useState<Check>({ kind: 'idle' });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (shell === null) return undefined;
    let alive = true;

    void shell.read().then((read) => {
      if (!alive) return;
      setState(read);
      const split = splitServerTarget(read.target);
      setHost(split.host);
      setPort(split.port);
      if (read.target === '') return;
      void shell.test(read.target).then((result) => {
        if (alive) setCurrent(result.ok);
      });
    });

    return () => {
      alive = false;
    };
  }, [shell]);

  if (shell === null || (state !== null && !state.editable)) {
    return (
      <div className="settings-terminal__middle">
        {above}
        <PuSection title={t.title} className="settings-terminal__server" grow={false}>
          <PuNote tone="warn">{t.unavailable}</PuNote>
        </PuSection>
        {below}
      </div>
    );
  }

  const isLocked = workerNo !== null;
  const hostValid = isIpv4(host);
  const portValid = isPort(port);
  const candidate = hostValid && portValid ? serverTargetOf(host, port) : null;
  const tested =
    check.kind === 'done' && check.target === candidate && check.result.ok ? candidate : null;
  const isSame = state !== null && candidate === state.target;
  const canSave = !isLocked && !busy && tested !== null && !isSame;

  const edit = (field: Field, next: string): void => {
    if (field === 'host') setHost(next);
    else setPort(next);
  };

  const runTest = async (): Promise<void> => {
    if (candidate === null) return;
    setCheck({ kind: 'checking' });
    const result = await shell.test(candidate);
    setCheck({ kind: 'done', target: candidate, result });
  };

  const save = async (value: string | null): Promise<void> => {
    setBusy(true);
    try {
      await shell.save(value);
    } catch {
      puToast(t.saveFailed, 'bad');
      setBusy(false);
    }
  };

  const input = (field: Field, label: string, valid: boolean, error: string) => {
    const value = field === 'host' ? host : port;
    return (
      <PuField label={label} htmlFor={`pop-server-${field}`}>
        <PuInput
          id={`pop-server-${field}`}
          numeric={field === 'port'}
          inputMode="decimal"
          value={value}
          need={value !== '' && !valid}
          target={hasKeypad && target === field}
          disabled={isLocked || busy}
          aria-describedby={value !== '' && !valid ? `pop-server-${field}-error` : undefined}
          onFocus={() => {
            setTarget(field);
          }}
          onChange={(event) => {
            const pattern = field === 'host' ? /[^0-9.]/gu : /[^0-9]/gu;
            edit(field, event.target.value.replace(pattern, ''));
          }}
        />
        {value !== '' && !valid && (
          <span id={`pop-server-${field}-error`} className="pop-settings__error">
            {error}
          </span>
        )}
      </PuField>
    );
  };

  return (
    <>
      <div className="settings-terminal__middle">
        {above}
        <PuSection
          title={t.title}
          meta={
            state === null ? undefined : current === 'checking' ? (
              <PuChip>{t.checking}</PuChip>
            ) : current ? (
              <PuChip tone="ok">{t.connected}</PuChip>
            ) : (
              <PuChip tone="bad">{t.disconnected}</PuChip>
            )
          }
          className="settings-terminal__server"
          grow={false}
        >
          {state === null ? (
            <PuNote live>{t.checking}</PuNote>
          ) : (
            <PuKv
              items={[
                {
                  label: t.current,
                  value: (
                    <>
                      {state.target}{' '}
                      <span className="pop-settings__source">{t.source[state.source]}</span>
                    </>
                  ),
                },
              ]}
            />
          )}
          <div className="pop-settings__server-fields">
            {input('host', t.ip, hostValid, t.invalidIp)}
            {input('port', t.port, portValid, t.invalidPort)}
            <PuButton
              className="pop-settings__test-button"
              disabled={isLocked || candidate === null || check.kind === 'checking'}
              onClick={() => {
                void runTest();
              }}
            >
              {t.test}
            </PuButton>
          </div>
          {check.kind === 'done' && check.target === candidate && (
            <span role="status" className="pop-settings__test" data-ok={check.result.ok}>
              {check.result.ok ? t.testOk : t.testFailed(check.result.reason ?? '')}
            </span>
          )}
          {isLocked && showLockedHint && <PuNote tone="warn">{settingsText.lockedHint}</PuNote>}
          <PuActionBar>
            {state !== null && state.source === 'saved' && (
              <PuButton
                disabled={isLocked || busy}
                onClick={() => {
                  void save(null);
                }}
              >
                {t.reset}
              </PuButton>
            )}
            <PuButton
              variant="primary"
              disabled={!canSave}
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t.save}
            </PuButton>
          </PuActionBar>
        </PuSection>
        {below}
      </div>
      {hasKeypad && (
        <PuSection title={settingsText.keypad} className="settings-terminal__keypad">
          <PuKeypad
            targetLabel={target === null ? null : target === 'host' ? t.ip : t.port}
            decimal={target !== 'port'}
            disabled={isLocked || busy}
            onKey={(key) => {
              if (target !== null)
                edit(target, pressServerKey(target, target === 'host' ? host : port, key));
            }}
            onClearAll={() => {
              if (target !== null) edit(target, '');
            }}
          />
        </PuSection>
      )}
      {confirming && tested !== null && (
        <PuConfirm
          title={t.confirmTitle}
          confirmLabel={t.confirm}
          cancelLabel={t.cancel}
          busy={busy}
          onCancel={() => {
            setConfirming(false);
          }}
          onConfirm={() => {
            void save(tested);
          }}
        >
          {t.confirmBody(tested)} {t.warn}
        </PuConfirm>
      )}
    </>
  );
};
