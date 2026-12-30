import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DialogNote } from '../../patterns/dialog-note';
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

const restartApp = () => {
  window.location.reload();
};

type Phase = 'idle' | 'checking' | 'invalid' | 'unreachable';

export interface ServerAddressSettingProps {
  trigger: (open: () => void, current: string) => ReactNode;
  onSaved?: () => void;
  check?: (base: string) => Promise<boolean>;
}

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

          {phase === 'unreachable' ? <DialogNote tone="error" title={t.unreachable} /> : null}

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
