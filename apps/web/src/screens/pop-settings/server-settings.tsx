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

/** IP 칸은 숫자와 점, 포트 칸은 숫자만. 칸마다 자리 수를 막는다(IP 15 · 포트 5). */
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

/**
 * 설정 › 단말 › 서버 연결(사용자 지시 2026-12-04 — 단말 탭에 합침) — 지금 주소 · 상태, 새 IP · 포트, [연결 시험],
 * [저장하고 다시 시작]. 가운데 칸(`above` 로 받은 구획 + 서버 연결)과 숫자 키패드를 내놓고, 자리는 단말 탭 격자
 * (`settings-terminal`)가 정한다.
 *
 * ⭐ IP · 포트만 받는다(사용자 결정 2026-12-04) — 오른쪽 키패드에 숫자와 「.」만 있다.
 * ⭐ 사번을 넣기 전에만 바꾼다(사용자 결정 2026-12-04). 바꾸면 이 단말의 모든 요청이 다른 서버로 간다.
 * ⛔ [연결 시험]을 통과한 그 주소만 저장한다 — 시험한 뒤 칸을 고치면 다시 시험해야 한다.
 * ⚠ 다른 서버의 토큰은 이 단말 토큰과 다르다 — 바꾼 뒤 켜지면 단말 등록 패널이 다시 선다(노란 안내).
 */
export const ServerSettings = ({
  above,
  showLockedHint = true,
}: {
  /** 서버 연결 위에 쌓을 구획(단말 탭의 소속 창고). */
  above?: ReactNode;
  /** 「사번을 넣기 전에만…」을 이 구획에 둘까 — 단말 탭은 단말 정보 아래 한 번만 둔다. */
  showLockedHint?: boolean;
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
      /* 저장하면 셸이 앱을 다시 띄운다 — 이 뒤로는 돌아오지 않는다. */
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
          target={target === field}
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
      {/* 가운데 칸 — 위 구획(소속 창고) · 서버 연결을 한 칸에 쌓는다. 1920 · 1024 모두 넘기지 않고 한 화면에 든다. */}
      <div className="settings-terminal__middle">
        {above}
        <PuSection
          title={t.title}
          /* 연결 상태는 제목 줄 오른쪽(구획 규칙 4) — 본문 한 줄을 아낀다. */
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
          {/* IP · 포트 · [연결 시험]을 한 줄에 — 단말 탭 세로 높이 안에 든다. */}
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
      </div>
      {/* 숫자 키패드는 맨 오른쪽 340(POP 통일 규칙 8). IP 칸은 「.」을 받는다. */}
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
