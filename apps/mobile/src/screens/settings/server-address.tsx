import { AlertBanner, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import {
  builtInServerAddress,
  checkServerAddress,
  displayServerAddress,
  forgetServerAddress,
  normalizeServerAddress,
  saveServerAddress,
} from '../../patterns/server-address';
import './server-address.css';

const t = messages.shellHome.settings.server;

/** 저장한 주소는 다시 띄울 때 읽는다. 시험은 이것을 바꿔 끼운다. */
const restartApp = () => {
  window.location.reload();
};

/**
 * - `idle` 아직 저장을 누르지 않았거나 주소를 고쳤다
 * - `checking` 연결해 보는 중
 * - `invalid` 주소를 읽을 수 없다
 * - `unreachable` 닿지 않았다 - 한 번 더 누르면 그래도 저장한다
 */
type Phase = 'idle' | 'checking' | 'invalid' | 'unreachable';

export interface ServerAddressSettingProps {
  /** 창을 여는 단추. 자리마다 모양이 달라(설정 행 · 등록 화면의 글자 단추) 쓰는 쪽이 그린다. */
  trigger: (open: () => void, current: string) => ReactNode;
  /** 저장한 뒤 할 일. 기본은 앱을 다시 띄운다. */
  onSaved?: () => void;
  /** 연결 확인. 기본은 상태 확인 경로를 부른다. */
  check?: (base: string) => Promise<boolean>;
}

/**
 * 서버 주소 바꾸기 - 여는 단추 · 주소 창.
 *
 * 저장 전에 그 주소로 한 번 연결해 본다. 닿지 않으면 알리고, 한 번 더 누르면 그래도 저장한다 -
 * 서버를 옮기는 중이라 아직 안 떠 있을 수 있다. 저장하면 앱을 다시 띄워 새 주소로 붙는다.
 */
export const ServerAddressSetting = ({
  trigger,
  onSaved = restartApp,
  check = checkServerAddress,
}: ServerAddressSettingProps) => {
  const { baseUrl } = useApiClient();
  const builtIn = builtInServerAddress();
  const current = displayServerAddress(baseUrl, builtIn);

  const [open, setOpen] = useState(false);
  const [entry, setEntry] = useState(current);
  const [phase, setPhase] = useState<Phase>('idle');

  const start = () => {
    setEntry(current);
    setPhase('idle');
    setOpen(true);
  };

  const store = async (next: string) => {
    /* 빌드 주소로 되돌리면 저장한 것을 지운다 - 다음 빌드의 주소를 그대로 따라가게 둔다. */
    await (next === normalizeServerAddress(builtIn, builtIn)
      ? forgetServerAddress()
      : saveServerAddress(next));
    onSaved();
  };

  const save = async () => {
    const next = normalizeServerAddress(entry, builtIn);

    if (next === null) {
      setPhase('invalid');
      return;
    }

    if (phase === 'unreachable') {
      await store(next);
      return;
    }

    setPhase('checking');

    if (await check(next)) {
      await store(next);
      return;
    }

    setPhase('unreachable');
  };

  const builtInShown = displayServerAddress(builtIn, builtIn);
  const changed =
    normalizeServerAddress(entry, builtIn) !== normalizeServerAddress(builtIn, builtIn);

  return (
    <>
      {trigger(start, current)}

      <ConfirmDialog
        open={open}
        title={t.label}
        cancelLabel={t.cancel}
        proceedLabel={phase === 'unreachable' ? t.saveAnyway : t.save}
        proceedDisabled={entry.trim() === '' || phase === 'checking'}
        onCancel={() => {
          setOpen(false);
        }}
        onProceed={() => {
          void save();
        }}
      >
        <div className="server-address__body">
          {/* 창 제목이 같은 말이라 칸 위 이름은 두지 않는다. */}
          <TextField
            aria-label={t.label}
            value={entry}
            placeholder={t.placeholder}
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            fullWidth
            error={phase === 'invalid' ? t.invalid : undefined}
            onChange={(event) => {
              setEntry(event.target.value);
              setPhase('idle');
            }}
          />

          {phase === 'checking' ? <p role="status">{t.checking}</p> : null}

          {phase === 'unreachable' ? <AlertBanner variant="error" title={t.unreachable} /> : null}

          {/* 빌드 주소에서 바꾼 단말만. 처음부터 그 주소면 되돌릴 것이 없다. */}
          {changed ? (
            <Button
              variant="text"
              onClick={() => {
                setEntry(builtInShown);
                setPhase('idle');
              }}
            >
              {t.restore(builtInShown)}
            </Button>
          ) : null}
        </div>
      </ConfirmDialog>
    </>
  );
};
